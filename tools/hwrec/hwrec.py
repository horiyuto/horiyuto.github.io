#!/usr/bin/env python3
"""hwrec - play an AI-written MIDI phrase on an external synth from Ableton Live and
record the synth's line output back into a new Session clip.

Set edits go through a separately installed AbletonMCP Remote Script (127.0.0.1:9877, not included;
see README for the commands it must provide); state reads, monitoring/looping and the take itself
go through the AbletonHWRec companion in this folder (127.0.0.1:9878).
Nothing in the Set changes and nothing sounds without the token printed by a preview
of the same Live state:

  check-env                        read-only environment report
  make-spec --hwrec JSON --base SPEC [--page N] [--out PATH]
                                   spec from the sound editor's {synth, midi_out, midi_channel} (no Live)
  plan   SPEC                      preview of the Set changes -> setup token
  setup  SPEC --approve TOKEN      create/route HWREC tracks and write the phrase (silent)
  record SPEC --slot N [--input-confirmed PHRASE]            preview of the take -> record token
  record SPEC --slot N --input-confirmed PHRASE --approve TOKEN   play and record (makes sound)
  status | abort                   take status / stop a running take

The Live API cannot tell which audio device feeds Ext. In, so a take also needs PHRASE: the
user's confirmation of device and wiring, valid only for the running Live (see the preview).

Output is JSON (messages in Japanese). Exit codes: 0 ok, 1 refused/failed,
2 bad input, 3 Live/script not reachable.
"""
import argparse
import glob
import hashlib
import json
import math
import os
import re
import socket
import subprocess
import sys
import time

HOST = "127.0.0.1"
TOOL_VERSION = "0.4.0"
TRACK_PREFIX = "HWREC "
MIN_HW_PROTOCOL = 3
# Inputs 1 and 2 only: many two-input interfaces carry the computer's own playback on 3/4 (loopback).
PHYSICAL_INPUTS = (1, 2)
# names: accepted spellings of the synth field (lower case, spaces/-/_ removed).
# port_model: how the model appears inside a MIDI port name ("PRO 800", "PRO-800", "PRO800"), never
# as part of a longer model number. secondary: ports of this model that do not reach the sound engine
# (KORG driver: SOUND is the engine, "MIDI IN"/"MIDI OUT" are the 5-pin jacks).
SYNTHS = {
    "pro-800": {"name": "PRO-800", "voices": 8, "output": "mono", "names": ("pro800", "behringerpro800"),
                "port_model": re.compile(r"(?<![a-z0-9])pro[\s_-]?800(?![0-9])", re.I), "secondary": None},
    "minilogue xd": {"name": "minilogue xd", "voices": 4, "output": "stereo", "names": ("miniloguexd", "korgminiloguexd"),
                     "port_model": re.compile(r"(?<![a-z0-9])minilogue[\s_-]?xd(?![a-z0-9])", re.I),
                     "secondary": re.compile(r"\bmidi\s*(in|out)\b", re.I)},
}
SECONDARY_PORT = re.compile(r"^midi(out|in)\d+\s*\(", re.I)
EDITOR_FIELDS = ("synth", "midi_out", "midi_channel")
NON_PORT_OUTPUTS = ("No Output", "Master", "Sends Only")
NON_PORT_CATEGORIES = ("track", "parent_group_track", "master", "none", "rebounce", "invalid")
REQUIRED_MCP = ("get_target_identity", "get_track_routing", "set_track_routing", "create_midi_track",
                "create_audio_track", "set_track_name", "create_clip", "add_notes_to_clip", "set_clip_name",
                "get_clip_notes", "set_current_song_time")
REQUIRED_HW = ("hwrec_state", "hwrec_routing_options", "hwrec_configure", "hwrec_preview_take", "hwrec_start_take",
               "hwrec_take_status", "hwrec_abort_take")
ACTIVE_PHASES = ("arming", "fired", "recording", "stopping")
REASONS = {
    "not_started": "録音が始まりませんでした",
    "partial": "録音が途中で止まりました",
    "transport_stopped": "途中で再生が止められました",
    "phrase_not_played": "フレーズの再生を確認できませんでした",
    "clip_removed": "録音中のクリップが消えました",
    "unexpected_clip": "録音先に別のクリップが現れました",
    "not_audio": "録音されたクリップがオーディオではありません",
    "timeout": "録音が時間内に終わりませんでした",
    "fire_failed": "クリップの発射に失敗しました",
    "arm_failed": "アームできませんでした",
    "arm_timeout": "アームが完了しませんでした",
    "preflight_after_arm": "アーム後の確認で問題が見つかりました",
    "renamed": "録音中にトラック名が変わりました",
    "abort_requested": "中止しました",
    "disconnected": "Live との接続が切れました",
    "cleanup_failed": "停止・アーム解除を確認できませんでした",
}
SPEC_FIELDS = ("synth", "midi_out", "midi_channel", "midi_out_via_interface", "audio_input", "audio_channels",
               "bars", "tail_bars", "time_signature", "notes", "name")
NOTE_FIELDS = ("pitch", "start", "start_time", "duration", "velocity")
MAX_TAKE_SECONDS = 600.0
EPS = 1e-6


class Refused(Exception):
    def __init__(self, code, message, exit_code=1, **details):
        Exception.__init__(self, message)
        self.code, self.message, self.exit_code, self.details = code, message, exit_code, details


# ------------------------------------------------------------------- transport
def _port(name, default):
    return int(os.environ.get(name, default))


def rpc(port, command_type, params=None, timeout=20.0):
    try:
        sock = socket.create_connection((HOST, port), timeout=3.0)
    except OSError as error:
        raise Refused("unreachable", "127.0.0.1:%d に接続できません（Live 未起動か、コントロールサーフェス未設定）" % port,
                      exit_code=3, port=port, error=str(error))
    reply = None
    try:
        sock.settimeout(timeout)
        sock.sendall(json.dumps({"type": command_type, "params": params or {}}).encode("utf-8"))
        buffer = b""
        while reply is None:
            chunk = sock.recv(65536)
            if not chunk:
                break
            buffer += chunk
            try:
                reply = json.loads(buffer.decode("utf-8"))
            except ValueError:
                continue
    except socket.timeout:
        raise Refused("no_reply", "%s の応答がありません。実行されたかは不明です（status で確認）" % command_type, command=command_type)
    except OSError as error:
        raise Refused("connection_lost", "%s の途中で接続が切れました（実行されたかは不明）" % command_type,
                      command=command_type, error=str(error))
    finally:
        sock.close()
    if not isinstance(reply, dict):
        raise Refused("no_reply", "%s の応答が読めません" % command_type, command=command_type)
    if reply.get("status") != "success":
        remote = reply.get("error") or {}
        raise Refused("remote_" + str(remote.get("code") or "error"),
                      "%s が拒否されました: %s" % (command_type, reply.get("message")), command=command_type, remote=remote)
    return reply.get("result")


class Live(object):
    def __init__(self):
        self.mcp_port = _port("ABLETON_MCP_PORT", "9877")
        self.hw_port = _port("ABLETON_HWREC_PORT", "9878")

    def mcp(self, command_type, **params):
        return rpc(self.mcp_port, command_type, params)

    def hw(self, command_type, **params):
        return rpc(self.hw_port, command_type, params)


# ------------------------------------------------------------------------ spec
def _is_int(value, lo, hi):
    return isinstance(value, int) and not isinstance(value, bool) and lo <= value <= hi


def _is_num(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def load_spec(path):
    try:
        if path == "-":
            raw = json.loads(sys.stdin.read())
        else:
            with open(path, "r", encoding="utf-8-sig") as handle:
                raw = json.load(handle)
    except (OSError, ValueError) as error:
        raise Refused("bad_spec", "spec を読めません: %s" % error, exit_code=2)
    return normalize_spec(raw)


def _read_json(path, what):
    try:
        if path == "-":
            return json.loads(sys.stdin.read())
        with open(path, "r", encoding="utf-8-sig") as handle:
            return json.load(handle)
    except (OSError, ValueError) as error:
        raise Refused("bad_input", "%s を読めません: %s" % (what, error), exit_code=2)


def editor_target(data, page=None):
    """The editor's {synth, midi_out, midi_channel}: the object itself, or pages[page].hwrec of its status.

    The editor publishes hwrec only after the sound was sent and its MIDI port released.
    """
    if isinstance(data, dict) and "pages" in data:
        pages = data["pages"]
        if page is None:
            raise Refused("page_required", "status には pages があります。--page（0 始まり）で対象を指定", exit_code=2)
        if not isinstance(pages, list) or not 0 <= page < len(pages) or not isinstance(pages[page], dict):
            raise Refused("bad_page", "pages[%d] がありません" % page, exit_code=2)
        data = pages[page].get("hwrec")
        if data is None:
            raise Refused("hwrec_not_ready", "pages[%d] に hwrec がありません（エディターで音色を送信し MIDI を解放した後に出ます）" % page)
    elif page is not None:
        raise Refused("bad_page", "--page は pages を含む status にだけ使えます", exit_code=2)
    if not isinstance(data, dict):
        raise Refused("bad_hwrec", "hwrec は JSON オブジェクト（synth / midi_out / midi_channel）", exit_code=2)
    extra = sorted(set(data) - set(EDITOR_FIELDS))
    missing = [f for f in EDITOR_FIELDS if f not in data]
    if extra or missing:
        raise Refused("bad_hwrec", "hwrec は synth / midi_out / midi_channel の 3 項目だけにしてください（音色は渡しません）",
                      exit_code=2, extra=extra, missing=missing)
    return dict((f, data[f]) for f in EDITOR_FIELDS)


def make_spec(hwrec_path, base_path, page=None, audio_input=None, audio_channels=None, out_path=None):
    """Spec = base (notes, bars, audio input) + the editor's synth / midi_out / midi_channel. Touches no Live."""
    target = editor_target(_read_json(hwrec_path, "hwrec"), page)
    base = _read_json(base_path, "base")
    if not isinstance(base, dict):
        raise Refused("bad_spec", "base は spec の JSON オブジェクト", exit_code=2)
    merged = dict(base)
    merged.update(target)
    if audio_input is not None:
        merged["audio_input"] = audio_input
    if audio_channels is not None:
        merged["audio_channels"] = audio_channels
    spec = normalize_spec(merged)
    warnings = list(spec["warnings"])
    base_key = synth_key_of(base.get("synth"))
    if base_key and base_key != spec["synth_key"] and audio_input is None:
        warnings.append({"code": "base_other_synth", "message": "base は %s 用の例です。audio_input / audio_channels（%s / %s）が配線と合うか確認" % (
            SYNTHS[base_key]["name"], spec["audio_input"], spec["audio_channels"])})
    if out_path:
        with open(out_path, "w", encoding="utf-8") as handle:
            json.dump(merged, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
    return {"ok": True, "path": out_path, "spec": merged, "synth": spec["synth"], "warnings": warnings,
            "message": "spec を作りました（Live には触れていません）。次: plan %s" % (out_path or "SPEC")}


def normalize_spec(raw):
    errors = []
    if not isinstance(raw, dict):
        raise Refused("bad_spec", "spec は JSON オブジェクトにしてください", exit_code=2)
    unknown = sorted(set(raw) - set(SPEC_FIELDS))
    if unknown:
        errors.append("不明な項目: %s（音色・CC・プログラムチェンジは扱いません）" % ", ".join(unknown))
    synth_key = synth_key_of(raw.get("synth"))
    profile = SYNTHS.get(synth_key)
    if profile is None:
        errors.append("synth は \"PRO-800\"（\"PRO 800\" も可）か \"minilogue xd\"")
    midi_out = raw.get("midi_out")
    if not isinstance(midi_out, str) or not midi_out.strip():
        errors.append("midi_out に Live の MIDI 出力ポート名をそのまま指定してください")
    channel = raw.get("midi_channel")
    if not _is_int(channel, 1, 16):
        errors.append("midi_channel は 1〜16 の整数")
    via = raw.get("midi_out_via_interface", False)
    if type(via) is not bool:
        errors.append("midi_out_via_interface は true / false")
    layout = raw.get("audio_channels")
    if layout not in ("mono", "stereo"):
        errors.append("audio_channels は \"mono\" か \"stereo\"")
    audio_input = raw.get("audio_input")
    match = re.fullmatch(r"(\d+)(?:/(\d+))?", audio_input) if isinstance(audio_input, str) else None
    if isinstance(audio_input, str) and "loop" in audio_input.lower():
        errors.append("ループバック入力は録音しません（PC の再生音が入りフィードバックの恐れ）")
    elif match is None:
        errors.append("audio_input は Live の Ext. In の表示名（\"1\"、\"2\"、\"1/2\"）")
    else:
        first, second = int(match.group(1)), match.group(2)
        channels = [first] + ([int(second)] if second else [])
        if any(c not in PHYSICAL_INPUTS for c in channels):
            errors.append("audio_input は 1・2・1/2 だけです（3 以降は機器によって PC の再生音のループバックなので使いません）")
        if layout == "mono" and second:
            errors.append("mono なのに audio_input がステレオペア（%s）" % audio_input)
        if layout == "stereo" and (not second or int(second) != first + 1 or first % 2 != 1):
            errors.append("stereo の audio_input は \"1/2\" の形")
    signature = raw.get("time_signature", "4/4")
    sig_match = re.fullmatch(r"\s*(\d+)\s*/\s*(\d+)\s*", str(signature))
    if not sig_match or not 1 <= int(sig_match.group(1)) <= 32 or int(sig_match.group(2)) not in (1, 2, 4, 8, 16):
        errors.append("time_signature は \"4/4\" の形")
        numerator, denominator = 4, 4
    else:
        numerator, denominator = int(sig_match.group(1)), int(sig_match.group(2))
    bars = raw.get("bars")
    if not _is_int(bars, 1, 64):
        errors.append("bars は 1〜64 の整数")
        bars = 1
    tail = raw.get("tail_bars", 1)
    if not _is_int(tail, 0, 8):
        errors.append("tail_bars は 0〜8 の整数（余韻を録る小節数）")
        tail = 1
    name = raw.get("name")
    if name is not None and (not isinstance(name, str) or not 0 < len(name) <= 64):
        errors.append("name は 1〜64 文字")
    bar_beats = numerator * 4.0 / denominator
    phrase_beats = bars * bar_beats
    notes = _normalize_notes(raw.get("notes"), phrase_beats, errors)
    if errors:
        raise Refused("bad_spec", "spec に誤りがあります", exit_code=2, errors=errors)
    synth = profile["name"]
    spec = {
        "synth": synth, "synth_key": synth_key, "midi_out": midi_out, "midi_channel": channel,
        "midi_out_via_interface": via, "audio_input": audio_input, "audio_channels": layout,
        "time_signature": [numerator, denominator], "bars": bars, "tail_bars": tail, "notes": notes,
        "name": name or "%s phrase" % synth, "bar_beats": bar_beats, "phrase_beats": phrase_beats,
        "record_beats": (bars + tail) * bar_beats,
        "midi_track": "%s%s MIDI" % (TRACK_PREFIX, synth), "audio_track": "%s%s AUDIO" % (TRACK_PREFIX, synth),
    }
    warnings = []
    poly = max_polyphony(notes)
    if poly > profile["voices"]:
        warnings.append({"code": "polyphony", "message": "同時発音 %d 音が %s の %d ボイスを超えます（音が切れます）"
                         % (poly, synth, profile["voices"])})
    if layout != profile["output"]:
        warnings.append({"code": "layout_vs_synth", "message": "%s の出力は %s ですが、%s で録音します" % (
            synth, "モノラル" if profile["output"] == "mono" else "ステレオ", "モノラル" if layout == "mono" else "ステレオ")})
    spec["warnings"] = warnings
    return spec


def _normalize_notes(notes, phrase_beats, errors):
    if not isinstance(notes, list) or not 1 <= len(notes) <= 1024:
        errors.append("notes は 1〜1024 個のノートの配列")
        return []
    out = []
    for i, note in enumerate(notes):
        if not isinstance(note, dict):
            errors.append("notes[%d] がオブジェクトではありません" % i)
            continue
        extra = sorted(set(note) - set(NOTE_FIELDS))
        if extra:
            errors.append("notes[%d] の不明な項目: %s" % (i, ", ".join(extra)))
        start = note.get("start", note.get("start_time"))
        pitch, duration, velocity = note.get("pitch"), note.get("duration"), note.get("velocity", 100)
        if not _is_int(pitch, 0, 127):
            errors.append("notes[%d].pitch は 0〜127" % i)
        elif not _is_num(start) or start < 0:
            errors.append("notes[%d].start は 0 以上の拍数" % i)
        elif not _is_num(duration) or duration <= 0:
            errors.append("notes[%d].duration は正の拍数" % i)
        elif not _is_int(velocity, 1, 127):
            errors.append("notes[%d].velocity は 1〜127" % i)
        elif start + duration > phrase_beats + EPS:
            errors.append("notes[%d] がフレーズ（%g 拍）の外にはみ出ます" % (i, phrase_beats))
        else:
            out.append({"pitch": pitch, "start": float(start), "duration": float(duration), "velocity": velocity})
    out.sort(key=lambda n: (n["start"], n["pitch"]))
    by_pitch = {}
    for note in out:
        previous = by_pitch.get(note["pitch"])
        if previous is not None and note["start"] < previous["start"] + previous["duration"] - EPS:
            errors.append("同じ音程 %d のノートが重なっています（%g 拍目）" % (note["pitch"], note["start"]))
        by_pitch[note["pitch"]] = note
    return out


def max_polyphony(notes):
    events = sorted([(n["start"], 1) for n in notes] + [(n["start"] + n["duration"], -1) for n in notes])
    running = peak = 0
    for _, step in events:
        running += step
        peak = max(peak, running)
    return peak


def public_spec(spec):
    return dict((k, v) for k, v in spec.items() if k not in ("warnings", "synth_key"))


def synth_key_of(value):
    """Key of SYNTHS for a synth name in any accepted spelling, else None."""
    if not isinstance(value, str):
        return None
    compact = re.sub(r"[\s_-]+", "", value.lower())
    return next((k for k, p in SYNTHS.items() if compact in p["names"]), None)


def port_models(name):
    """Keys of the synth models whose name appears in a MIDI port name."""
    return [k for k, p in SYNTHS.items() if p["port_model"].search(name)]


def port_problem(name, synth_key, via_interface=False):
    """Why a port is not the synth's own sound port: (code, message) or None. Only the name is judged;
    the caller still requires an exact, unique match with Live's list."""
    profile = SYNTHS[synth_key]
    others = [SYNTHS[k]["name"] for k in port_models(name) if k != synth_key]
    if others:
        return "midi_port_other_synth", "ポート「%s」は %s 用に見えます（指定は %s）" % (name, others[0], profile["name"])
    if via_interface:
        return None
    if SECONDARY_PORT.match(name) or (synth_key in port_models(name) and profile["secondary"]
                                      and profile["secondary"].search(name)):
        return "midi_port_secondary", "「%s」は %s の音源ではなく MIDI 端子行きなどの別ポートの可能性があります" % (name, profile["name"])
    if synth_key not in port_models(name):
        return "midi_port_not_synth", "ポート名に %s が含まれません。MIDI インターフェイス経由なら midi_out_via_interface: true" % profile["name"]
    return None


def norm_port(name):
    """Identity of a port for spotting duplicates: Windows' "2- " / "(2)" numbering, case, spacing and
    the model's spelling ("PRO 800" = "PRO-800") are ignored."""
    text = name.strip().lower()
    text = re.sub(r"^\d+\s*-\s*", "", text)
    text = re.sub(r"\s*[\[(]\d+[\])]\s*$", "", text)
    text = re.sub(r"\s+", " ", text)
    for key, profile in SYNTHS.items():
        text = profile["port_model"].sub(key, text)
    return text


# -------------------------------------------------------------------- analysis
class Report(object):
    def __init__(self, stage):
        self.stage = stage
        self.errors, self.warnings, self.actions = [], [], []
        self.info, self.facts, self.ctx = {}, {}, {}

    def error(self, code, message, **extra):
        entry = {"code": code, "message": message}
        entry.update(extra)
        self.errors.append(entry)

    def warn(self, code, message, **extra):
        entry = {"code": code, "message": message}
        entry.update(extra)
        self.warnings.append(entry)

    def token(self):
        blob = json.dumps(self.facts, sort_keys=True, separators=(",", ":"))
        return "%s-%s" % (self.stage, hashlib.sha256(blob.encode("utf-8")).hexdigest()[:16])

    def public(self):
        out = {"stage": self.stage, "errors": self.errors, "warnings": self.warnings, "actions": self.actions}
        out.update(self.info)
        if not self.errors:
            out["approve_token"] = self.token()
        return out


def _name(entry):
    return (entry or {}).get("name")


def _stable_track(track):
    keys = ("index", "name", "kind", "arm", "monitoring", "device_count", "is_frozen", "slot_count",
            "input_type", "input_channel", "output_type", "output_channel")
    out = dict((k, track.get(k)) for k in keys)
    out["slots"] = [[s["index"], s["has_clip"], (s.get("clip") or {}).get("length"), (s.get("clip") or {}).get("looping"),
                     (s.get("clip") or {}).get("is_midi")] for s in track.get("slots", [])]
    return out


def _unique_track(tracks, name, kind, rep):
    matches = [t for t in tracks if t["name"] == name]
    if len(matches) > 1:
        rep.error("duplicate_track", "「%s」が %d 本あります。1 本にしてください" % (name, len(matches)))
        return None
    if matches and matches[0]["kind"] != kind:
        rep.error("wrong_track_kind", "「%s」が %s トラックではありません" % (name, kind.upper()))
        return None
    return matches[0] if matches else None


def gather(live, spec, rep):
    for warning in spec["warnings"]:
        rep.warn(**warning)
    mcp_info = live.mcp("get_script_info")
    missing = [c for c in REQUIRED_MCP if c not in (mcp_info.get("capabilities") or [])]
    if missing:
        rep.error("abletonmcp_too_old", "AbletonMCP に必要な命令がありません: %s" % ", ".join(missing))
    hw_info = live.hw("hwrec_info")
    missing = [c for c in REQUIRED_HW if c not in (hw_info.get("capabilities") or [])]
    if missing or (hw_info.get("protocol_version") or 0) < MIN_HW_PROTOCOL:
        rep.error("hwrec_too_old", "AbletonHWRec が古いです（0.3.0 以上を入れ直してください）")
    rep.ctx["hw_info"] = hw_info
    rep.facts["scripts"] = [mcp_info.get("script_version"), hw_info.get("version"), hw_info.get("session")]
    state = live.hw("hwrec_state")
    song, tracks = state["song"], state["tracks"]
    if (state.get("take") or {}).get("phase") in ACTIVE_PHASES:
        rep.error("take_running", "録音テイクが実行中です（status で確認、止めるなら abort）")
    signature = [song.get("signature_numerator"), song.get("signature_denominator")]
    if signature != spec["time_signature"]:
        rep.error("signature_mismatch", "Set の拍子 %s/%s と spec の %d/%d が違います" % (
            signature[0], signature[1], spec["time_signature"][0], spec["time_signature"][1]))
    midi_t = _unique_track(tracks, spec["midi_track"], "midi", rep)
    audio_t = _unique_track(tracks, spec["audio_track"], "audio", rep)
    ports = read_ports(live, tracks, midi_t)
    check_port(spec, ports, rep)
    channels = read_audio_channels(live, tracks, audio_t, rep)
    check_audio(spec, channels, rep)
    rep.ctx.update({"song": song, "tracks": tracks, "midi_t": midi_t, "audio_t": audio_t})
    rep.facts.update({"spec": public_spec(spec), "signature": signature, "ports": ports, "channels": channels,
                      "track_list": [[t["index"], t["name"], t["kind"]] for t in tracks]})
    return rep


def port_source(tracks, midi_t):
    """A track whose output list holds the MIDI ports: the HWREC MIDI track, else a MIDI track without an instrument.

    A MIDI track with an instrument (e.g. a piano) outputs audio and never lists MIDI ports.
    """
    if midi_t is not None:
        return midi_t if midi_t.get("has_midi_output") is not False else None
    return next((t for t in tracks if t["kind"] == "midi" and t.get("has_midi_output") is True), None)


def read_ports(live, tracks, midi_t):
    source = port_source(tracks, midi_t)
    if source is None:
        return None
    options = live.hw("hwrec_routing_options", track_index=source["index"], expected_name=source["name"])
    return [{"name": o["name"], "category": o.get("category")} for o in options["available_output_types"]
            if o["name"] not in NON_PORT_OUTPUTS and o.get("category") not in NON_PORT_CATEGORIES]


def check_port(spec, ports, rep):
    if ports is None:
        rep.warn("port_check_deferred", "MIDI 出力のトラックがないため、ポートは setup で HWREC MIDI トラックを作った直後に確認します")
        return
    wanted = spec["midi_out"]
    names = [p["name"] for p in ports]
    exact = names.count(wanted)
    if exact == 0:
        same_model = [n for n in names if port_problem(n, spec["synth_key"]) is None]
        rep.error("midi_port_missing", "MIDI 出力ポート「%s」が Live にありません（接続、電源、Live の MIDI 設定で Track を On）%s" % (
            wanted, "。Live での %s の名前は %s（そのまま指定）" % (spec["synth"], " / ".join(same_model)) if same_model else ""),
                  available=names, same_model=same_model)
        return
    if exact > 1:
        rep.error("midi_port_ambiguous", "「%s」という MIDI 出力が複数あります" % wanted, available=names)
        return
    twins = [n for n in names if n != wanted and norm_port(n) == norm_port(wanted)]
    if twins:
        rep.error("midi_port_twins", "同じ名前の別ポートがあります（%s）。同じ機種が 2 台つながっていないか確認" % ", ".join(twins),
                  available=names)
    problem = port_problem(wanted, spec["synth_key"], spec["midi_out_via_interface"])
    if problem:
        rep.error(problem[0], problem[1])
    elif spec["midi_out_via_interface"]:
        rep.warn("midi_port_unverified", "「%s」の先が %s かは確認できません（ケーブルを確認）" % (wanted, spec["synth"]))


def read_audio_channels(live, tracks, audio_t, rep):
    candidates = ([audio_t] if audio_t else []) + [t for t in tracks if t["kind"] == "audio" and t is not audio_t]
    for track in candidates:
        options = live.hw("hwrec_routing_options", track_index=track["index"], expected_name=track["name"])
        if "Ext. In" not in [o["name"] for o in options["available_input_types"]]:
            rep.error("no_audio_input", "Ext. In がありません。Live の Audio 設定で入力デバイス（オーディオインターフェース）を選んでください")
            return None
        if _name(options["input_type"]) == "Ext. In":
            return [{"name": c["name"], "layout": c.get("layout")} for c in options["available_input_channels"]]
    return None


def check_audio(spec, channels, rep):
    if channels is None:
        if not any(e["code"] == "no_audio_input" for e in rep.errors):
            rep.warn("audio_check_deferred", "Ext. In の一覧は setup でオーディオトラックを作った直後に確認します")
        return
    match = [c for c in channels if c["name"] == spec["audio_input"]]
    if not match:
        rep.error("audio_input_missing", "Ext. In に「%s」がありません（Live の Input Config で入力を有効に）" % spec["audio_input"],
                  available=[c["name"] for c in channels])
    elif match[0].get("layout") not in (None, spec["audio_channels"]):
        rep.error("audio_layout_mismatch", "入力「%s」は %s です（指定 %s）" % (spec["audio_input"], match[0]["layout"], spec["audio_channels"]))


def free_row(rep):
    own = [t for t in (rep.ctx["midi_t"], rep.ctx["audio_t"]) if t]
    count = min([t["slot_count"] for t in own] or [rep.ctx["song"].get("scene_count") or 0])
    used = set(s["index"] for t in own for s in t["slots"])
    return next((i for i in range(count) if i not in used), None)


def analyze_setup(live, spec):
    rep = gather(live, spec, Report("setup"))
    midi_t, audio_t, song = rep.ctx["midi_t"], rep.ctx["audio_t"], rep.ctx["song"]
    for track in (midi_t, audio_t):
        if track is None:
            continue
        if track["arm"]:
            rep.error("own_track_armed", "「%s」がアーム中なので設定を変えません（アームを解除してから）" % track["name"])
        if track["playing_slot_index"] >= 0 or track["fired_slot_index"] >= 0:
            rep.error("own_track_playing", "「%s」が再生中なので設定を変えません（止めてから）" % track["name"])
        if track["is_frozen"]:
            rep.error("track_frozen", "「%s」がフリーズされています" % track["name"])
    if midi_t is not None and midi_t["device_count"]:
        rep.error("midi_track_has_devices", "「%s」にデバイスがあり、MIDI を外へ出せません（デバイスを外す）" % midi_t["name"])
    row = free_row(rep)
    if row is None:
        rep.error("no_free_slot", "HWREC トラックに空いた行がありません（シーンを足すか、不要なテイクを整理）")
    port_text = "%s / Ch. %d" % (spec["midi_out"], spec["midi_channel"])
    rep.actions.append(("既存の" if midi_t else "新規 ") + "MIDI トラック「%s」: 入力 No Input、出力 %s、デバイスなし" % (spec["midi_track"], port_text))
    rep.actions.append(("既存の" if audio_t else "新規 ") + "オーディオトラック「%s」: 入力 Ext. In %s（%s）、モニター Off" % (
        spec["audio_track"], spec["audio_input"], spec["audio_channels"]))
    if row is not None:
        rep.actions.append("スロット %d に %d 小節の MIDI クリップ「%s」（ノート %d 個、ループ Off）" % (
            row + 1, spec["bars"], spec["name"], len(spec["notes"])))
    rep.actions.append("ほかのトラック、テンポ、再生状態は変えません。音は出しません")
    tempo = song.get("tempo") or 0
    rep.info.update({"slot": None if row is None else row + 1, "tempo": tempo,
                     "take_seconds": round(spec["record_beats"] * 60.0 / tempo, 2) if tempo else None})
    rep.facts.update({"row": row, "midi_t": midi_t and _stable_track(midi_t), "audio_t": audio_t and _stable_track(audio_t)})
    return rep


def audio_device_setting():
    """The user's audio interface: part of the "Input Device" name in Live's Audio preferences (HWREC_AUDIO_DEVICE)."""
    return os.environ.get("HWREC_AUDIO_DEVICE", "").strip()


def confirm_phrase(hw_info, spec):
    return hw_info["confirm_format"].format(device=audio_device_setting() or "?", input=spec["audio_input"],
                                            synth=spec["synth"], session=hw_info["session"])


def audio_evidence(session):
    """Audio device of the running Live, read from Log.txt after the line this Live's AbletonHWRec wrote.

    Older log entries (an earlier Live run) are never used; without this session's line the result is unknown.
    """
    path = latest_live_log()
    if not path or not session:
        return {"status": "unknown", "detail": "Live のログが見つかりません"}
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        lines = handle.readlines()
    found = None
    for index, line in enumerate(lines):
        if re.search(r"AbletonHWRec \S+ session %s " % re.escape(session), line):
            found = index
    if found is None:
        return {"status": "unknown", "detail": "このLiveの記録がログにまだありません", "log": path}
    start = next((i for i in range(found, -1, -1) if "info: Started: Live" in lines[i]), None)
    if start is None:
        return {"status": "unknown", "detail": "このLiveの起動記録がログにありません", "log": path}
    block, current = {}, None
    for line in lines[start:]:
        if "Audio In Out: Begin of UpdateAudioStateStatic" in line:
            block = {}
        elif "Audio In Out: End of UpdateAudioStateStatic" in line:
            current = dict(block)
        elif "Audio In Out: " in line:
            key, _, value = line.split("Audio In Out: ", 1)[1].partition(": ")
            block[key] = value.strip()
    current = current or block or None
    if not current:
        return {"status": "unknown", "detail": "このLiveのオーディオ設定がログにありません", "log": path}
    driver, device = current.get("Driver Type"), current.get("Input Device")
    wanted = audio_device_setting()
    status = "unset" if not wanted else "match" if wanted.lower() in (device or "").lower() else "other"
    return {"status": status, "driver": driver, "input_device": device, "log": path}


def check_input(spec, rep, confirmed):
    hw_info = rep.ctx["hw_info"]
    phrase = confirm_phrase(hw_info, spec)
    evidence = audio_evidence(hw_info.get("session"))
    wanted = audio_device_setting()
    rep.info["input_check"] = {"confirm_phrase": phrase, "confirmed": confirmed == phrase, "audio_device": wanted or None,
                               "log_evidence": evidence}
    if not wanted:
        rep.error("audio_device_unset", "使うオーディオインターフェースを環境変数 HWREC_AUDIO_DEVICE に設定してください"
                  "（Live の Audio 設定の入力デバイス名の一部。check-env の this_live_audio に出ます）")
    elif evidence["status"] == "other":
        rep.error("audio_device_mismatch", "このLiveの入力デバイスは %s / %s です（HWREC_AUDIO_DEVICE は「%s」）。Live の Audio 設定を確かめてください" % (
            evidence.get("driver"), evidence.get("input_device"), wanted))
    elif evidence["status"] == "unknown":
        rep.warn("audio_device_unverified", "ログではこのLiveの入力デバイスを確認できません（%s）。明示確認だけが根拠です" % evidence["detail"])
    question = "Live の Audio 設定の入力デバイスが「%s」で、%s の出力がその IN %s につながっていますか" % (
        wanted or "?", spec["synth"], spec["audio_input"])
    if confirmed is None:
        rep.error("input_unconfirmed", "録音の前にユーザーへ確認してください:「%s」。はいなら --input-confirmed \"%s\"" % (question, phrase),
                  confirm_phrase=phrase, question=question)
    elif confirmed != phrase:
        rep.error("input_confirmation_mismatch", "確認文が今回のものと違います（Live の再起動・入力・シンセで変わります）。今回: %s" % phrase,
                  confirm_phrase=phrase, question=question)
    rep.facts["input"] = [phrase, confirmed, evidence["status"]]
    return phrase


def take_params(spec, rep, row, start, phrase):
    midi_t, audio_t = rep.ctx["midi_t"], rep.ctx["audio_t"]
    return {
        "synth": spec["synth"], "input_confirmation": phrase, "audio_device": audio_device_setting(),
        "record_beats": spec["record_beats"], "start_time": start,
        "tempo": rep.ctx["song"]["tempo"], "signature": spec["time_signature"], "max_seconds": MAX_TAKE_SECONDS,
        "midi": {"track_index": midi_t["index"], "track_name": midi_t["name"], "slot_index": row,
                 "output_type": spec["midi_out"], "output_channel": "Ch. %d" % spec["midi_channel"],
                 "input_type": "No Input", "phrase_beats": spec["phrase_beats"]},
        "audio": {"track_index": audio_t["index"], "track_name": audio_t["name"], "slot_index": row,
                  "input_type": "Ext. In", "input_channel": spec["audio_input"], "input_layout": spec["audio_channels"]},
    }


def analyze_record(live, spec, row, confirmed=None):
    rep = gather(live, spec, Report("rec"))
    song, tracks = rep.ctx["song"], rep.ctx["tracks"]
    midi_t, audio_t = rep.ctx["midi_t"], rep.ctx["audio_t"]
    confirm = check_input(spec, rep, confirmed)
    if midi_t is None or audio_t is None:
        rep.error("not_set_up", "HWREC トラックがありません。先に plan / setup")
        return rep
    if not 0 <= row < min(midi_t["slot_count"], audio_t["slot_count"]):
        rep.error("bad_slot", "スロット %d はありません" % (row + 1))
        return rep
    port, channel = spec["midi_out"], "Ch. %d" % spec["midi_channel"]
    if midi_t["device_count"]:
        rep.error("midi_track_has_devices", "「%s」にデバイスがあります（ノートがポートに届かない）" % midi_t["name"])
    if _name(midi_t["input_type"]) != "No Input":
        rep.error("midi_input_not_none", "「%s」の入力が No Input ではありません（MIDI のループ防止）" % midi_t["name"])
    if _name(midi_t["output_type"]) != port or _name(midi_t["output_channel"]) != channel:
        rep.error("midi_route_changed", "「%s」の出力が %s / %s です（spec は %s / %s）" % (
            midi_t["name"], _name(midi_t["output_type"]), _name(midi_t["output_channel"]), port, channel))
    phrase = next((s for s in midi_t["slots"] if s["index"] == row and s["has_clip"]), None)
    notes_digest = None
    if phrase is None:
        rep.error("phrase_missing", "スロット %d にフレーズがありません（setup の出力の slot を使う）" % (row + 1))
    else:
        clip = phrase["clip"]
        if not clip["is_midi"] or clip["looping"] or abs((clip["length"] or 0) - spec["phrase_beats"]) > EPS:
            rep.error("phrase_changed", "スロット %d のクリップが setup 時と違います（MIDI・ループ Off・%g 拍）" % (row + 1, spec["phrase_beats"]))
        else:
            got = live.mcp("get_clip_notes", track_index=midi_t["index"], clip_index=row)["notes"]
            got = sorted(got, key=lambda n: (n["start_time"], n["pitch"]))
            same = len(got) == len(spec["notes"]) and all(
                g["pitch"] == w["pitch"] and abs(g["start_time"] - w["start"]) < EPS and abs(g["duration"] - w["duration"]) < EPS
                and abs(g["velocity"] - w["velocity"]) < EPS and not g.get("mute") for g, w in zip(got, spec["notes"]))
            if not same:
                rep.error("phrase_notes_changed", "スロット %d のノートが spec と違います（setup をやり直す）" % (row + 1))
            notes_digest = [[g["pitch"], g["start_time"], g["duration"], g["velocity"]] for g in got]
    if _name(audio_t["input_type"]) != "Ext. In" or _name(audio_t["input_channel"]) != spec["audio_input"]:
        rep.error("audio_route_changed", "「%s」の入力が %s %s です（spec は Ext. In %s）" % (
            audio_t["name"], _name(audio_t["input_type"]), _name(audio_t["input_channel"]), spec["audio_input"]))
    layout = (audio_t["input_channel"] or {}).get("layout")
    if layout not in (None, spec["audio_channels"]):
        rep.error("audio_layout_mismatch", "入力の形式が %s です（spec は %s）" % (layout, spec["audio_channels"]))
    if audio_t["monitoring"] != "off":
        rep.error("monitoring_not_off", "「%s」のモニターが Off ではありません（ハウリング防止）" % audio_t["name"])
    if any(s["index"] == row for s in audio_t["slots"]):
        rep.error("record_slot_used", "録音先のスロット %d は使用中です（上書きしません。setup で次の行へ）" % (row + 1))
    for track in (midi_t, audio_t):
        if track["arm"]:
            rep.error("own_track_armed", "「%s」がアーム中です（録音時だけ自動でアームします）" % track["name"])
        if track["playing_slot_index"] >= 0 or track["fired_slot_index"] >= 0:
            rep.error("own_track_playing", "「%s」が再生中です" % track["name"])
        if track["is_frozen"]:
            rep.error("track_frozen", "「%s」がフリーズされています" % track["name"])
    if song.get("is_playing"):
        rep.error("transport_playing", "再生中です。停止してから")
    if song.get("is_counting_in"):
        rep.error("counting_in", "カウントイン中です")
    if song.get("record_mode"):
        rep.error("arrangement_record_on", "Arrangement の録音ボタンが On です")
    if song.get("session_record"):
        rep.error("session_record_on", "Session の録音ボタンが On です")
    if song.get("count_in_duration"):
        rep.error("count_in_on", "カウントインを None にしてください（MIDI と録音がずれるため）")
    if song.get("metronome"):
        rep.warn("metronome_on", "メトロノームが On です（録音には入りませんが鳴ります）")
    others = [t for t in tracks if t is not midi_t and t is not audio_t]
    ends = [0.0]
    for track in others:
        if track["arm"]:
            rep.error("other_track_armed", "「%s」がアーム中です（別トラックに録音されるのを防ぐ）" % track["name"])
        if track["playing_slot_index"] >= 0 or track["fired_slot_index"] >= 0:
            rep.error("other_track_playing", "「%s」が再生中または発射待ちです" % track["name"])
        if _name(track["output_type"]) == port:
            if track["monitoring"] == "in":
                rep.error("other_track_feeds_port", "「%s」がモニター In で %s に出力しています" % (track["name"], port))
            else:
                rep.warn("other_track_same_port", "「%s」も %s に出力する設定です" % (track["name"], port))
        if track.get("arrangement_truncated"):
            rep.error("arrangement_unknown", "「%s」の Arrangement クリップが多すぎて確認できません" % track["name"])
        ends.extend(end for _, end in track["arrangement"])
    bar = spec["bar_beats"]
    earliest = max(ends)
    if song.get("loop"):
        earliest = max(earliest, (song.get("loop_start") or 0.0) + (song.get("loop_length") or 0.0))
    start = math.ceil(earliest / bar - 1e-9) * bar
    tempo = song.get("tempo") or 0.0
    seconds = spec["record_beats"] * 60.0 / tempo if tempo else 0.0
    if seconds > MAX_TAKE_SECONDS - 20:
        rep.error("take_too_long", "テイクが長すぎます（%.0f 秒）" % seconds)
    rec_bars = spec["bars"] + spec["tail_bars"]
    rep.actions.extend([
        "再生位置を %d 小節目へ（ほかのトラックの Arrangement クリップより後ろ）" % (int(round(start / bar)) + 1),
        "「%s」をアームし、録音の直後に解除" % audio_t["name"],
        "スロット %d のフレーズ（%d 小節）を %s / %s へ送り、Ext. In %s（%s）をスロット %d に %d 小節録音" % (
            row + 1, spec["bars"], port, channel, spec["audio_input"], spec["audio_channels"], row + 1, rec_bars),
        "終わったら停止し、クリップ名を「%s」にする" % take_clip_name(spec),
    ])
    rep.info.update({"slot": row + 1, "tempo": tempo, "start_time": start, "start_bar": int(round(start / bar)) + 1,
                     "record_bars": rec_bars, "take_seconds": round(seconds, 2),
                     "midi_track_index": midi_t["index"], "audio_track_index": audio_t["index"],
                     "sound_warning": "実行すると %s から音が出て、約 %.0f 秒録音します" % (spec["synth"], seconds)})
    rep.facts.update({
        "row": row, "start": start, "tempo": tempo, "notes": notes_digest,
        "song": dict((k, song.get(k)) for k in ("is_playing", "is_counting_in", "record_mode", "session_record", "loop",
                                                 "loop_start", "loop_length", "count_in_duration", "metronome")),
        "tracks": [dict((k, v) for k, v in t.items() if k not in ("slots",)) for t in tracks],
        "own": [_stable_track(midi_t), _stable_track(audio_t)],
    })
    rep.ctx["song_time"] = song.get("current_song_time")
    if not rep.errors:
        params = take_params(spec, rep, row, start, confirm)
        try:
            preview = live.hw("hwrec_preview_take", **params)
        except Refused as error:
            problems = ((error.details.get("remote") or {}).get("details") or {}).get("problems")
            for problem in problems or [{"code": error.code, "message": error.message}]:
                rep.error("live_" + problem["code"].replace("remote_", ""), "Live 側の確認で拒否: %s" % problem["message"])
            return rep
        rep.ctx.update({"take_params": params, "preview_id": preview["preview_id"]})
        rep.facts["preview_id"] = preview["preview_id"]
    return rep


def take_clip_name(spec):
    return ("%s take" % spec["name"])[:64]


# ------------------------------------------------------------------- execution
def _expect_track(live, index, name):
    identity = live.mcp("get_target_identity", track_index=index)
    if identity.get("name") != name:
        raise Refused("stale_target", "トラック %d が「%s」ではなくなりました（途中で Set が変わった）" % (index, name))
    return identity


def _guard_idle(live, index, name):
    """Refuse to touch a track that is armed, playing or launched (checked right before each write)."""
    tracks = live.hw("hwrec_state")["tracks"]
    track = tracks[index] if 0 <= index < len(tracks) else None
    if track is None or track["name"] != name:
        raise Refused("stale_target", "トラック %d が「%s」ではなくなりました（途中で Set が変わった）" % (index + 1, name))
    if track["arm"] or track["playing_slot_index"] >= 0 or track["fired_slot_index"] >= 0:
        raise Refused("track_busy", "「%s」がアーム中か再生中なので変更しません（解除・停止してからやり直し）" % name)
    return track


def _route(live, index, name, **fields):
    _guard_idle(live, index, name)
    identity = _expect_track(live, index, name)
    return live.mcp("set_track_routing", track_index=index, target_id=identity["target_id"],
                    expected_track_name=name, **fields)


def _ensure_track(live, kind, name, existing, done):
    if existing is not None:
        return existing["index"]
    created = live.mcp("create_%s_track" % kind, index=-1)
    index = created["index"]
    _expect_track(live, index, created["name"])
    renamed = live.mcp("set_track_name", track_index=index, name=name)
    if renamed.get("name") != name:
        raise Refused("rename_failed", "トラック名を「%s」にできませんでした" % name)
    done.append("「%s」を作成（トラック %d）" % (name, index + 1))
    return index


def execute_setup(live, spec, token):
    rep = analyze_setup(live, spec)
    if rep.errors:
        raise Refused("preflight_failed", "準備できません", **rep.public())
    if token != rep.token():
        raise Refused("token_mismatch", "プレビュー後に Set が変わったか、トークンが違います。plan からやり直してください")
    done = []
    try:
        midi_index = _ensure_track(live, "midi", spec["midi_track"], rep.ctx["midi_t"], done)
        audio_index = _ensure_track(live, "audio", spec["audio_track"], rep.ctx["audio_t"], done)
        check = Report("setup")
        tracks = live.hw("hwrec_state")["tracks"]
        ports = read_ports(live, tracks, tracks[midi_index])
        if ports is None:
            raise Refused("midi_port_check_failed", "「%s」から MIDI ポートの一覧を読めません" % spec["midi_track"])
        check_port(spec, ports, check)
        if check.errors:
            raise Refused("midi_port_check_failed", check.errors[0]["message"], errors=check.errors)

        routing = live.mcp("get_track_routing", track_index=midi_index)
        if routing.get("input_type") != "No Input":
            _route(live, midi_index, spec["midi_track"], input_type="No Input")
        if routing.get("output_type") != spec["midi_out"]:
            _route(live, midi_index, spec["midi_track"], output_type=spec["midi_out"])
        channel = "Ch. %d" % spec["midi_channel"]
        if live.mcp("get_track_routing", track_index=midi_index).get("output_channel") != channel:
            _route(live, midi_index, spec["midi_track"], output_channel=channel)
        done.append("MIDI 出力を %s / %s に" % (spec["midi_out"], channel))

        routing = live.mcp("get_track_routing", track_index=audio_index)
        if routing.get("input_type") != "Ext. In":
            _route(live, audio_index, spec["audio_track"], input_type="Ext. In")
        tracks = live.hw("hwrec_state")["tracks"]
        check = Report("setup")
        check_audio(spec, read_audio_channels(live, tracks, tracks[audio_index], check), check)
        if check.errors:
            raise Refused("audio_input_check_failed", check.errors[0]["message"], errors=check.errors)
        if live.mcp("get_track_routing", track_index=audio_index).get("input_channel") != spec["audio_input"]:
            _route(live, audio_index, spec["audio_track"], input_channel=spec["audio_input"])
        if _guard_idle(live, audio_index, spec["audio_track"])["monitoring"] != "off":
            live.hw("hwrec_configure", track_index=audio_index, expected_name=spec["audio_track"], monitoring="off")
        done.append("オーディオ入力を Ext. In %s、モニター Off に" % spec["audio_input"])

        state = live.hw("hwrec_state")
        ctx_rep = Report("setup")
        ctx_rep.ctx = {"song": state["song"], "midi_t": state["tracks"][midi_index], "audio_t": state["tracks"][audio_index]}
        row = free_row(ctx_rep)
        if row is None:
            raise Refused("no_free_slot", "空いた行がありません")
        _guard_idle(live, midi_index, spec["midi_track"])
        _expect_track(live, midi_index, spec["midi_track"])
        live.mcp("create_clip", track_index=midi_index, clip_index=row, length=spec["phrase_beats"])
        done.append("スロット %d に %d 小節のクリップを作成" % (row + 1, spec["bars"]))
        _expect_track(live, midi_index, spec["midi_track"])
        live.mcp("add_notes_to_clip", track_index=midi_index, clip_index=row, notes=[
            {"pitch": n["pitch"], "start_time": n["start"], "duration": n["duration"], "velocity": n["velocity"]}
            for n in spec["notes"]])
        live.mcp("set_clip_name", track_index=midi_index, clip_index=row, name=spec["name"])
        live.hw("hwrec_configure", track_index=midi_index, expected_name=spec["midi_track"],
                clip_slot_index=row, clip_looping=False)
        done.append("ノート %d 個を書き込み、ループ Off" % len(spec["notes"]))
    except Refused as error:
        error.details["done"] = done
        error.message += "（途中までの変更: %s）" % ("、".join(done) or "なし")
        raise
    preview = analyze_record(live, spec, row)
    phrase = preview.info["input_check"]["confirm_phrase"]
    return {"ok": True, "slot": row + 1, "done": done,
            "message": "準備できました（音は出していません）。録音の前に入力と配線をユーザーに確認してください",
            "next": "record SPEC --slot %d --input-confirmed \"%s\"" % (row + 1, phrase),
            "record_preview": preview.public()}


def _poll_take(live, preview_id, seconds):
    """Read the take until it reaches a final phase (cleanup verified by AbletonHWRec)."""
    deadline = time.time() + seconds
    status = live.hw("hwrec_take_status")
    while status.get("preview_id") == preview_id and status.get("phase") in ACTIVE_PHASES and time.time() < deadline:
        time.sleep(0.2)
        status = live.hw("hwrec_take_status")
    return status


def _own_cleanup(live, midi_name, audio_name):
    state = live.hw("hwrec_state")
    own = [t for t in state["tracks"] if t["name"] in (midi_name, audio_name)]
    return {
        "transport_stopped": not state["song"].get("is_playing"),
        "audio_disarmed": not any(t["arm"] for t in own if t["name"] == audio_name),
        "own_tracks_stopped": all(t["playing_slot_index"] < 0 and t["fired_slot_index"] < 0 for t in own),
    }


def execute_record(live, spec, row, token, confirmed):
    rep = analyze_record(live, spec, row, confirmed)
    if rep.errors:
        raise Refused("preflight_failed", "録音できません", **rep.public())
    if token != rep.token():
        raise Refused("token_mismatch", "プレビュー後に Set が変わったか、トークンが違います。record のプレビューからやり直してください")
    start = rep.info["start_time"]
    if abs((rep.ctx.get("song_time") or 0.0) - start) > EPS:
        live.mcp("set_current_song_time", time=start)
    midi_t, audio_t = rep.ctx["midi_t"], rep.ctx["audio_t"]
    preview_id = rep.ctx["preview_id"]
    params = dict(rep.ctx["take_params"], preview_id=preview_id)
    stopped_by = None
    try:
        status = live.hw("hwrec_start_take", **params)
    except Refused as error:
        if error.code in ("unreachable", "no_reply", "connection_lost"):
            raise
        status = _poll_take(live, preview_id, 10.0)
        if status.get("preview_id") != preview_id:
            raise Refused(error.code, "録音を始めませんでした（何も再生・録音していません）: %s" % error.message,
                          remote=error.details.get("remote"))
        stopped_by = "start_failed"
    else:
        try:
            status = _poll_take(live, preview_id, rep.info["take_seconds"] + 30.0)
            if status.get("phase") in ACTIVE_PHASES:
                stopped_by = "timeout"
                live.hw("hwrec_abort_take")
                status = _poll_take(live, preview_id, 10.0)
        except KeyboardInterrupt:
            stopped_by = "user"
            live.hw("hwrec_abort_take")
            status = _poll_take(live, preview_id, 10.0)
        except Refused as error:
            raise Refused("take_status_unknown", "録音中に状態が読めなくなりました。Live で停止と「%s」のアーム解除を確認してください"
                          % audio_t["name"], cause=error.message)
    cleanup = _own_cleanup(live, midi_t["name"], audio_t["name"])
    clip = status.get("result")
    finished = status.get("phase") == "finished" and status.get("cleanup_ok") is True and clip is not None
    result = {"ok": finished and all(cleanup.values()), "slot": row + 1, "phase": status.get("phase"),
              "reason_code": status.get("reason_code"), "reason": REASONS.get(status.get("reason_code"), status.get("reason")),
              "detail": status.get("reason"), "recorded_beats": status.get("recorded_length"),
              "expected_beats": spec["record_beats"], "audio_clip": clip, "cleanup": cleanup,
              "cleanup_problems": status.get("cleanup_problems")}
    if stopped_by:
        result["stopped_by"] = stopped_by
    if result["ok"]:
        _expect_track(live, audio_t["index"], audio_t["name"])
        live.mcp("set_clip_name", track_index=audio_t["index"], clip_index=row, name=take_clip_name(spec))
        clip["name"] = take_clip_name(spec)
        result["message"] = "録音しました: 「%s」スロット %d（%g 拍）" % (audio_t["name"], row + 1, clip["length"] or 0)
        return result
    parts = ["録音は失敗しました: %s" % (result["reason"] or status.get("phase"))]
    if clip is not None:
        parts.append("スロット %d に %g / %g 拍の未完成クリップが残っています（名前は変えていません。不要なら Live で削除）"
                     % (row + 1, clip.get("length") or 0, spec["record_beats"]))
    bad = [k for k, v in cleanup.items() if not v]
    if bad:
        parts.append("後始末が確認できません（%s）。Live で停止とアーム解除を確認してください" % "、".join(bad))
    result["message"] = "。".join(parts)
    return result


# ---------------------------------------------------------------- environment
def latest_live_log():
    base = os.environ.get("APPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Roaming")
    logs = glob.glob(os.path.join(base, "Ableton", "Live *", "Preferences", "Log.txt"))
    return max(logs, key=os.path.getmtime) if logs else None


def parse_live_log(path):
    audio, surfaces, midi_in, midi_out, started = {}, {}, [], [], None
    audio_keys = ("Driver Type", "Input Device", "Output Device", "Input Channels", "Sample Rate",
                  "Overall Latency", "Driver Error Compensation (ms)")
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if "info: Started: Live" in line:
                started = line.split("Started:", 1)[1].strip()
            if "Audio In Out: Begin of UpdateAudioStateStatic" in line:
                audio = {}
            if "Audio In Out: " in line:
                key, _, value = line.split("Audio In Out: ", 1)[1].partition(": ")
                if key in audio_keys:
                    audio[key] = value.strip()
            surface = re.match(r'\s*MidiRemoteScript (\d+) \[Control Surface="([^"]*)" Input="([^"]*)" Output="([^"]*)"\]', line)
            if surface:
                if surface.group(1) == "1":
                    surfaces, midi_in, midi_out = {}, [], []
                surfaces[int(surface.group(1))] = {"surface": surface.group(2), "input": surface.group(3), "output": surface.group(4)}
            device = re.match(r'\s*Midi(In|Out)Device \[Name="([^"]*)", Track=(\w+), Sync=(\w+), Remote=(\w+)', line)
            if device:
                entry = {"name": device.group(2), "track": device.group(3) == "true", "remote": device.group(5) == "true"}
                (midi_in if device.group(1) == "In" else midi_out).append(entry)
    return {"path": path, "last_start": started, "audio": audio, "control_surfaces": surfaces,
            "midi_in": midi_in, "midi_out": midi_out}


def read_pnp():
    script = ("[Console]::OutputEncoding=[Text.Encoding]::UTF8;"
              "$d=@(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match "
              "'PRO.?800|minilogue|KORG|Behringer' } | Select-Object FriendlyName,Class,Status);"
              "$p=@(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'Ableton Live*' } | "
              "Select-Object -ExpandProperty ProcessName);"
              "[pscustomobject]@{devices=$d;live=$p} | ConvertTo-Json -Depth 3 -Compress")
    done = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
                          capture_output=True, timeout=60)
    data = json.loads(done.stdout.decode("utf-8", "replace") or "{}")
    devices = data.get("devices") or []
    devices = [devices] if isinstance(devices, dict) else devices
    live = data.get("live") or []
    live = [live] if isinstance(live, str) else live
    return {"devices": [{"name": d.get("FriendlyName"), "class": d.get("Class"), "status": d.get("Status")} for d in devices],
            "live_processes": live}


def pnp_findings(pnp):
    present = [d["name"] or "" for d in pnp["devices"] if d["status"] == "OK"]
    findings = []
    for key, profile in SYNTHS.items():
        if not any(key in port_models(n) for n in present):
            findings.append("%s が Windows に接続されていません" % profile["name"])
    if not pnp["live_processes"]:
        findings.append("Live は起動していません")
    return findings


def check_env(no_pnp=False):
    findings, out = [], {"tool_version": TOOL_VERSION}
    live = Live()
    remote = os.path.join(os.path.expanduser("~"), "Documents", "Ableton", "User Library", "Remote Scripts")
    mcp_file = os.path.join(remote, "AbletonMCP", "__init__.py")
    version = None
    if os.path.isfile(mcp_file):
        with open(mcp_file, "r", encoding="utf-8", errors="replace") as handle:
            found = re.search(r'^SCRIPT_VERSION = "([^"]+)"', handle.read(), re.M)
            version = found and found.group(1)
    hw_installed = os.path.isfile(os.path.join(remote, "AbletonHWRec", "__init__.py"))
    out["installed"] = {"AbletonMCP": version, "AbletonHWRec": hw_installed}
    if not hw_installed:
        findings.append("AbletonHWRec は未導入です（README の手順で任意に導入）")
    for key, port, command in (("abletonmcp", live.mcp_port, "get_script_info"), ("hwrec", live.hw_port, "hwrec_info")):
        try:
            info = rpc(port, command, timeout=5.0)
            out[key] = {"reachable": True, "port": port,
                        "version": info.get("script_version") or info.get("version")}
            if key == "hwrec":
                out[key]["session"] = info.get("session")
        except Refused as error:
            out[key] = {"reachable": False, "port": port, "reason": error.message}
    if not out["abletonmcp"]["reachable"]:
        findings.append("AbletonMCP（%d）に接続できません。Live 起動とコントロールサーフェスを確認" % live.mcp_port)
    if not out["hwrec"]["reachable"]:
        findings.append("AbletonHWRec（%d）に接続できません（導入とコントロールサーフェス設定が必要）" % live.hw_port)
    current = None
    wanted = audio_device_setting()
    out["audio_device_setting"] = wanted or None
    if not wanted:
        findings.append("HWREC_AUDIO_DEVICE が未設定です（録音に必要。Live の Audio 設定の入力デバイス名の一部を設定）")
    if out["hwrec"].get("session"):
        current = audio_evidence(out["hwrec"]["session"])
        out["this_live_audio"] = current
        if current["status"] == "other":
            findings.append("起動中の Live の入力デバイスは %s / %s で、HWREC_AUDIO_DEVICE（%s）と合いません" % (
                current.get("driver"), current.get("input_device"), wanted))
        elif current["status"] == "unknown":
            findings.append("起動中の Live の入力デバイスはログで確認できません（%s）。録音時は明示確認だけが根拠です" % current["detail"])
    log_path = latest_live_log()
    if log_path:
        log = parse_live_log(log_path)
        out["live_log"] = log
        audio = log["audio"]
        if (current is None or current["status"] == "unknown") and wanted and wanted.lower() not in audio.get("Input Device", "").lower():
            findings.append("ログ上の最後のオーディオ設定（現在の証明ではありません）: %s / 入力 %s。HWREC_AUDIO_DEVICE（%s）と合いません" % (
                audio.get("Driver Type"), audio.get("Input Device"), wanted))
        names = [s["surface"] for s in log["control_surfaces"].values()]
        if "AbletonHWRec" not in names:
            findings.append("コントロールサーフェスに AbletonHWRec がありません（空き欄で選択、入出力 None）")
        outputs = log["midi_out"]
        synth_ports = {}
        for key, profile in SYNTHS.items():
            entries = [{"name": p["name"], "track": p["track"],
                        "problem": (port_problem(p["name"], key) or (None,))[0]}
                       for p in outputs if key in port_models(p["name"])]
            synth_ports[profile["name"]] = entries
            usable = [e for e in entries if e["problem"] is None]
            if not usable:
                findings.append("前回の Live に %s の MIDI 出力がありません（接続・電源を確認）%s" % (
                    profile["name"], "。別ポートのみ: %s" % ", ".join(e["name"] for e in entries) if entries else ""))
            elif not any(e["track"] for e in usable):
                findings.append("%s の MIDI 出力の Track が Off です（Live の設定 > Link, Tempo & MIDI）" % profile["name"])
        out["synth_ports"] = synth_ports
        out["synth_ports_note"] = ("前回の Live のログにあった MIDI 出力（problem が null のものが音源用）。"
                                   "midi_out は起動中の Live の表示名と完全一致が必要です")
        seen = {}
        for port in outputs:
            seen.setdefault(norm_port(port["name"]), []).append(port["name"])
        twins = [v for v in seen.values() if len(v) > 1]
        if twins:
            findings.append("同じ名前の MIDI 出力が複数あります: %s" % twins)
    else:
        findings.append("Live のログが見つかりません")
    if not no_pnp:
        try:
            pnp = read_pnp()
            out["pnp"] = pnp
            findings.extend(pnp_findings(pnp))
        except Exception as error:
            out["pnp"] = {"error": str(error)}
    out["findings"] = findings
    out["ok"] = True
    out["message"] = "読み取りのみで確認しました（%d 件の指摘）" % len(findings)
    return out


# ------------------------------------------------------------------------- cli
def emit(payload, code=0):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    sys.stdout.flush()
    return code


def _configure_stdout():
    """Write JSON in the encoding the calling shell decodes pipes with (its console output code page)."""
    encoding = None
    if not os.environ.get("PYTHONIOENCODING") and os.name == "nt" and not sys.stdout.isatty():
        try:
            import ctypes
            code_page = ctypes.windll.kernel32.GetConsoleOutputCP()
            encoding = "utf-8" if code_page in (0, 65001) else "cp%d" % code_page
        except Exception:
            encoding = "utf-8"
    try:
        if encoding:
            sys.stdout.reconfigure(encoding=encoding, errors="replace")
        else:
            sys.stdout.reconfigure(errors="replace")
    except Exception:
        pass


def main(argv=None):
    _configure_stdout()
    parser = argparse.ArgumentParser(prog="hwrec", description="外部シンセ録音（AbletonMCP + AbletonHWRec）")
    sub = parser.add_subparsers(dest="command", required=True)
    env = sub.add_parser("check-env", help="読み取りのみの環境確認")
    env.add_argument("--no-pnp", action="store_true", help="Windows のデバイス一覧を読まない")
    plan = sub.add_parser("plan", help="setup のプレビュー（変更なし）")
    plan.add_argument("spec")
    setup = sub.add_parser("setup", help="HWREC トラックとフレーズを用意（音は出さない）")
    setup.add_argument("spec")
    setup.add_argument("--approve", required=True, metavar="TOKEN")
    record = sub.add_parser("record", help="録音のプレビュー、--approve で実行（音が出る）")
    record.add_argument("spec")
    record.add_argument("--slot", type=int, required=True, help="setup が返した slot（Live の行番号、1 始まり）")
    record.add_argument("--approve", metavar="TOKEN")
    record.add_argument("--input-confirmed", metavar="PHRASE",
                        help="ユーザーが入力デバイスと配線を確認した印。プレビューが示す確認文をそのまま（Live 起動ごとに変わる）")
    sub.add_parser("status", help="テイクの状態")
    sub.add_parser("abort", help="実行中のテイクを止める")
    make = sub.add_parser("make-spec", help="エディターの hwrec（synth / midi_out / midi_channel）と例から spec を作る（Live に触れない）")
    make.add_argument("--hwrec", required=True, metavar="JSON",
                      help="hwrec オブジェクト、またはエディターの status（pages を含む）。- で標準入力")
    make.add_argument("--page", type=int, help="status の pages の番号（0 始まり）")
    make.add_argument("--base", required=True, metavar="SPEC", help="音符・小節数・入力設定を取る spec（examples の例など）")
    make.add_argument("--audio-input", help="入力を変えるとき（\"1\"、\"2\"、\"1/2\"）")
    make.add_argument("--audio-channels", choices=("mono", "stereo"))
    make.add_argument("--out", metavar="PATH", help="作った spec の保存先")
    args = parser.parse_args(argv)
    live = Live()
    try:
        if args.command == "make-spec":
            return emit(make_spec(args.hwrec, args.base, args.page, args.audio_input, args.audio_channels, args.out))
        if args.command == "check-env":
            return emit(check_env(args.no_pnp))
        if args.command == "status":
            return emit({"ok": True, "take": live.hw("hwrec_take_status")})
        if args.command == "abort":
            return emit({"ok": True, "message": "止めました（テイクがなければ何もしません）", "take": live.hw("hwrec_abort_take")})
        spec = load_spec(args.spec)
        if args.command == "plan":
            rep = analyze_setup(live, spec)
            payload = rep.public()
            payload.update({"ok": not rep.errors, "spec": public_spec(spec),
                            "message": "この内容で準備します。実行: setup SPEC --approve %s" % payload["approve_token"]
                            if not rep.errors else "準備できません（errors を確認）"})
            return emit(payload, 0 if not rep.errors else 1)
        if args.command == "setup":
            return emit(execute_setup(live, spec, args.approve))
        if args.slot < 1:
            raise Refused("bad_slot", "--slot は 1 以上", exit_code=2)
        if not args.approve:
            rep = analyze_record(live, spec, args.slot - 1, args.input_confirmed)
            payload = rep.public()
            codes = [e["code"] for e in rep.errors]
            if not rep.errors:
                message = "%s。実行: record SPEC --slot %d --input-confirmed \"%s\" --approve %s" % (
                    rep.info.get("sound_warning"), args.slot, args.input_confirmed, payload["approve_token"])
            elif codes == ["input_unconfirmed"]:
                message = "ほかの確認は通りました。入力と配線をユーザーに確認してから --input-confirmed を付けてもう一度プレビュー"
            else:
                message = "録音できません（errors を確認）"
            payload.update({"ok": not rep.errors, "message": message})
            return emit(payload, 0 if not rep.errors else 1)
        if not args.input_confirmed:
            raise Refused("input_unconfirmed", "--input-confirmed がありません（プレビューで示した確認文をユーザーに確認して付ける）", exit_code=2)
        result = execute_record(live, spec, args.slot - 1, args.approve, args.input_confirmed)
        return emit(result, 0 if result["ok"] else 1)
    except Refused as error:
        payload = {"ok": False, "code": error.code, "message": error.message}
        payload.update(error.details)
        return emit(payload, error.exit_code)


if __name__ == "__main__":
    sys.exit(main())
