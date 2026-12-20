"""AbletonHWRec - companion Remote Script used next to a separately installed AbletonMCP.

Adds only what AbletonMCP lacks for "play an external synth from a MIDI clip and
record its line output back into Live":

* a read-only state dump (transport, record modes, arm/monitoring, routing with
  category/layout, slot and arrangement occupancy),
* monitoring state and clip looping on HWREC-owned tracks,
* one take command that re-checks every safety condition on Live's main thread,
  arms the audio track, then fires fixed-length recording and the MIDI phrase
  in the same tick, and cleans up (stop, disarm) by itself when recording ends.

It listens on 127.0.0.1:9878 and never writes to a track whose name does not
start with "HWREC ". Track creation, clips, notes and routing writes stay in
AbletonMCP.
"""
from __future__ import absolute_import, print_function, unicode_literals

import hashlib
import json
import os
import socket
import threading
import time
import traceback
import types
import uuid

try:
    import queue
except ImportError:  # pragma: no cover - Python 2
    import Queue as queue

from _Framework.ControlSurface import ControlSurface

SCRIPT_NAME = "AbletonHWRec"
SCRIPT_VERSION = "0.3.0"
PROTOCOL_VERSION = 3
HOST = "127.0.0.1"
PORT = int(os.environ.get("ABLETON_HWREC_PORT", "9878"))
TRACK_PREFIX = "HWREC "
# The Live API cannot tell which audio device feeds Ext. In, so every take needs this
# phrase, confirmed by the user for the current Live session (the id changes on each load).
CONFIRM_FORMAT = "{device} IN {input} = {synth} #{session}"
MONITORING = {"in": 0, "auto": 1, "off": 2}
MONITORING_NAMES = {0: "in", 1: "auto", 2: "off"}
COUNT_IN_BARS = {0: 0, 1: 1, 2: 2, 3: 4}
MAX_REQUEST_BYTES = 1024 * 1024
COMMAND_TIMEOUT = 10.0
MAX_PENDING = 16
MAX_ARRANGEMENT_CLIPS = 1024
DEFAULT_MAX_SECONDS = 600.0
PREVIEW_TTL = 1800.0
MAX_PREVIEWS = 16
LENGTH_TOLERANCE = 0.05
CLEANUP_TICKS = 10
EPS = 1e-4
_clock = getattr(time, "monotonic", time.time)

CAPABILITIES = [
    "hwrec_info", "hwrec_state", "hwrec_routing_options", "hwrec_configure",
    "hwrec_preview_take", "hwrec_start_take", "hwrec_take_status", "hwrec_abort_take",
]
READ_ONLY = set(["hwrec_info", "hwrec_state", "hwrec_routing_options", "hwrec_preview_take", "hwrec_take_status"])
ACTIVE_PHASES = ("arming", "fired", "recording", "stopping")
PRIVATE_TAKE_KEYS = ("midi_track", "audio_track", "midi_slot", "audio_slot", "arm_deadline", "deadline",
                     "record_start_deadline", "fired_at", "stop_ticks", "outcome")


class HWRecError(ValueError):
    def __init__(self, code, message, details=None):
        ValueError.__init__(self, message)
        self.code = code
        self.details = details or {}


def _safe(fn, default=None):
    try:
        return fn()
    except Exception:
        return default


def _enum_name(value):
    if value is None:
        return None
    text = str(value)
    return text.split(".")[-1].lower() if text else None


def _display(obj):
    return _safe(lambda: str(obj.display_name))


def _routing_entry(obj, with_layout):
    if obj is None:
        return None
    entry = {"name": _display(obj), "category": _enum_name(_safe(lambda: obj.category))}
    if with_layout:
        entry["layout"] = _enum_name(_safe(lambda: obj.layout))
    return entry


def create_instance(c_instance):
    return AbletonHWRec(c_instance)


class _Request(object):
    def __init__(self, command):
        self.command = command
        self.done = threading.Event()
        self.response = None
        self.started = False
        self.cancelled = False
        self.lock = threading.Lock()

    def finish(self, response):
        with self.lock:
            if not self.cancelled:
                self.response = response
            self.done.set()


class AbletonHWRec(ControlSurface):

    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._song = self.song()
        self._main_thread = threading.current_thread().ident
        self._session = uuid.uuid4().hex[:8]
        self._previews = {}
        self._queue = queue.Queue(maxsize=MAX_PENDING)
        self._op = None
        self._take = None
        self._running = True
        self._server = None
        self._clients = set()
        self._clients_lock = threading.Lock()
        self._start_server()
        # The CLI looks for this line in Live's Log.txt to read the audio device of this Live session.
        self.log_message("%s %s session %s listening on %s:%d" % (SCRIPT_NAME, SCRIPT_VERSION, self._session, HOST, PORT))
        self.show_message("%s: listening on port %d" % (SCRIPT_NAME, PORT))

    # ----------------------------------------------------------------- server
    def _start_server(self):
        try:
            self._server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self._server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            self._server.bind((HOST, PORT))
            self._server.listen(4)
            self._server.settimeout(1.0)
            thread = threading.Thread(target=self._accept_loop)
            thread.daemon = True
            thread.start()
        except Exception as error:
            self.log_message("%s: server start failed: %s" % (SCRIPT_NAME, error))
            self.show_message("%s: server start failed - %s" % (SCRIPT_NAME, error))

    def _accept_loop(self):
        while self._running:
            try:
                client, _ = self._server.accept()
            except socket.timeout:
                continue
            except Exception:
                if self._running:
                    time.sleep(0.5)
                continue
            with self._clients_lock:
                self._clients.add(client)
            thread = threading.Thread(target=self._client_loop, args=(client,))
            thread.daemon = True
            thread.start()

    def _client_loop(self, client):
        buffer = b""
        try:
            while self._running:
                data = client.recv(65536)
                if not data:
                    break
                buffer += data
                if len(buffer) > MAX_REQUEST_BYTES:
                    raise ValueError("request too large")
                try:
                    command = json.loads(buffer.decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    continue
                buffer = b""
                client.sendall(json.dumps(self._submit(command)).encode("utf-8"))
        except Exception as error:
            try:
                client.sendall(json.dumps({"status": "error", "message": str(error)}).encode("utf-8"))
            except Exception:
                pass
        finally:
            with self._clients_lock:
                self._clients.discard(client)
            try:
                client.close()
            except Exception:
                pass

    def _submit(self, command):
        if not isinstance(command, dict) or not isinstance(command.get("type"), str):
            return {"status": "error", "message": "command must be an object with a string type"}
        request = _Request(command)
        try:
            self._queue.put_nowait(request)
        except queue.Full:
            return {"status": "error", "message": "queue full; command not executed"}
        if request.done.wait(COMMAND_TIMEOUT):
            return request.response
        with request.lock:
            request.cancelled = True
            started = request.started
        if started:
            return {"status": "error", "message": "timeout; command started, outcome unknown - read hwrec_take_status before retrying",
                    "error": {"code": "outcome_unknown", "details": {}}}
        return {"status": "error", "message": "timeout; command not executed", "error": {"code": "timeout", "details": {}}}

    def disconnect(self):
        self._running = False
        if self._take_active():
            if self._take["phase"] != "stopping":
                _safe(lambda: self._finish_take("aborted", "disconnected", "control surface disconnected"))
            _safe(lambda: self._complete_take(self._cleanup_problems(self._take)))
        if self._server is not None:
            _safe(self._server.close)
        with self._clients_lock:
            for client in list(self._clients):
                _safe(lambda: client.shutdown(socket.SHUT_RDWR))
                _safe(client.close)
        ControlSurface.disconnect(self)

    # --------------------------------------------------------- main-thread loop
    def update_display(self):
        ControlSurface.update_display(self)
        try:
            self._tick()
        except Exception as error:
            self.log_message("%s tick error: %s\n%s" % (SCRIPT_NAME, error, traceback.format_exc()))

    def _tick(self):
        if threading.current_thread().ident != self._main_thread:
            raise RuntimeError("must run on Live's main thread")
        self._advance_take()
        if self._op is not None:
            request, generator = self._op
            self._step(request, generator)
        for _ in range(8):
            try:
                request = self._queue.get_nowait()
            except queue.Empty:
                break
            with request.lock:
                if request.cancelled:
                    continue
                request.started = True
            self._execute(request)

    def _step(self, request, generator):
        try:
            next(generator)
        except StopIteration as stop:
            self._op = None
            request.finish({"status": "success", "result": stop.value})
        except Exception as error:
            self._op = None
            request.finish(self._error_response(request.command.get("type"), error))

    def _execute(self, request):
        command_type = request.command.get("type")
        params = request.command.get("params") or {}
        try:
            if command_type not in CAPABILITIES or not isinstance(params, dict):
                raise HWRecError("unknown_command", "unknown command or invalid params: %s" % command_type)
            if command_type not in READ_ONLY and not (command_type == "hwrec_abort_take" and self._take_active()):
                if self._op is not None:
                    raise HWRecError("busy", "another write is in progress")
                if self._take_active():
                    raise HWRecError("take_running", "a take is running; abort it or wait for it to finish")
            result = getattr(self, "_cmd_" + command_type[len("hwrec_"):])(params)
        except Exception as error:
            request.finish(self._error_response(command_type, error))
            return
        if isinstance(result, types.GeneratorType):
            self._op = (request, result)
            self._step(request, result)
        else:
            request.finish({"status": "success", "result": result})

    def _error_response(self, command_type, error):
        if not isinstance(error, HWRecError):
            self.log_message("%s %s failed: %s\n%s" % (SCRIPT_NAME, command_type, error, traceback.format_exc()))
        return {"status": "error", "message": str(error), "error": {
            "code": getattr(error, "code", "execution_failed"), "command": command_type,
            "details": getattr(error, "details", {})}}

    # ------------------------------------------------------------------ reads
    def _kind(self, track):
        if _safe(lambda: track.is_foldable, False):
            return "group"
        if _safe(lambda: track.has_midi_input, False):
            return "midi"
        if _safe(lambda: track.has_audio_input, False):
            return "audio"
        return "other"

    def _arm(self, track):
        if not _safe(lambda: track.can_be_armed, False):
            return False
        return bool(_safe(lambda: track.arm, False))

    def _monitoring(self, track):
        value = _safe(lambda: int(track.current_monitoring_state))
        return MONITORING_NAMES.get(value)

    def _bar_beats(self):
        return float(self._song.signature_numerator) * 4.0 / float(self._song.signature_denominator)

    def _clip_record(self, clip):
        return {
            "name": _safe(lambda: str(clip.name), ""),
            "length": _safe(lambda: float(clip.length)),
            "looping": _safe(lambda: bool(clip.looping)),
            "is_midi": bool(_safe(lambda: clip.is_midi_clip, False)),
            "is_audio": bool(_safe(lambda: clip.is_audio_clip, False)),
            "is_playing": bool(_safe(lambda: clip.is_playing, False)),
            "is_recording": bool(_safe(lambda: clip.is_recording, False)),
            "launch_quantization": _safe(lambda: int(clip.launch_quantization)),
            "file_path": _safe(lambda: str(clip.file_path)) if _safe(lambda: clip.is_audio_clip, False) else None,
        }

    def _track_record(self, index, track):
        kind = self._kind(track)
        record = {
            "index": index,
            "name": _safe(lambda: str(track.name), ""),
            "kind": kind,
            "can_be_armed": bool(_safe(lambda: track.can_be_armed, False)),
            "has_midi_output": _safe(lambda: bool(track.has_midi_output)),
            "has_audio_output": _safe(lambda: bool(track.has_audio_output)),
            "arm": self._arm(track),
            "monitoring": self._monitoring(track),
            "playing_slot_index": _safe(lambda: int(track.playing_slot_index), -1),
            "fired_slot_index": _safe(lambda: int(track.fired_slot_index), -1),
            "is_frozen": bool(_safe(lambda: track.is_frozen, False)),
            "device_count": _safe(lambda: len(list(track.devices)), 0),
            "input_type": _routing_entry(_safe(lambda: track.input_routing_type), False),
            "input_channel": _routing_entry(_safe(lambda: track.input_routing_channel), True),
            "output_type": _routing_entry(_safe(lambda: track.output_routing_type), False),
            "output_channel": _routing_entry(_safe(lambda: track.output_routing_channel), True),
        }
        slots = _safe(lambda: list(track.clip_slots), [])
        record["slot_count"] = len(slots)
        occupied = []
        for slot_index, slot in enumerate(slots):
            has_clip = bool(_safe(lambda: slot.has_clip, False))
            triggered = bool(_safe(lambda: slot.is_triggered, False))
            if not has_clip and not triggered:
                continue
            entry = {"index": slot_index, "has_clip": has_clip, "is_triggered": triggered}
            if has_clip:
                entry["clip"] = self._clip_record(slot.clip)
            occupied.append(entry)
        record["slots"] = occupied
        arrangement = []
        clips = _safe(lambda: list(track.arrangement_clips), [])
        for clip in clips[:MAX_ARRANGEMENT_CLIPS]:
            start = _safe(lambda: float(clip.start_time))
            end = _safe(lambda: float(clip.end_time))
            if start is not None and end is not None:
                arrangement.append([start, end])
        record["arrangement"] = arrangement
        record["arrangement_truncated"] = len(clips) > MAX_ARRANGEMENT_CLIPS
        return record

    def _song_record(self):
        song = self._song
        record = {}
        for key in ("is_playing", "is_counting_in", "record_mode", "session_record", "metronome", "loop", "exclusive_arm", "overdub"):
            record[key] = _safe(lambda: bool(getattr(song, key)))
        for key in ("tempo", "current_song_time", "song_length", "loop_start", "loop_length"):
            record[key] = _safe(lambda: float(getattr(song, key)))
        for key in ("signature_numerator", "signature_denominator", "clip_trigger_quantization", "count_in_duration"):
            record[key] = _safe(lambda: int(getattr(song, key)))
        record["scene_count"] = _safe(lambda: len(list(song.scenes)))
        return record

    def _cmd_info(self, params):
        return {"name": SCRIPT_NAME, "version": SCRIPT_VERSION, "protocol_version": PROTOCOL_VERSION,
                "port": PORT, "track_prefix": TRACK_PREFIX, "capabilities": list(CAPABILITIES),
                "session": self._session, "confirm_format": CONFIRM_FORMAT}

    def _cmd_state(self, params):
        tracks = list(self._song.tracks)
        return {
            "script": {"name": SCRIPT_NAME, "version": SCRIPT_VERSION, "session": self._session},
            "song": self._song_record(),
            "tracks": [self._track_record(i, t) for i, t in enumerate(tracks)],
            "return_track_count": _safe(lambda: len(list(self._song.return_tracks)), 0),
            "take": self._take_public(),
        }

    def _cmd_routing_options(self, params):
        track, index = self._track_at(params.get("track_index"))
        expected = params.get("expected_name")
        if expected is not None and _safe(lambda: str(track.name)) != expected:
            raise HWRecError("stale_target", "track name changed")
        result = {"track_index": index, "name": _safe(lambda: str(track.name), ""), "kind": self._kind(track)}
        for direction in ("input", "output"):
            type_attr = direction + "_routing_type"
            channel_attr = direction + "_routing_channel"
            result[direction + "_type"] = _routing_entry(_safe(lambda: getattr(track, type_attr)), False)
            result[direction + "_channel"] = _routing_entry(_safe(lambda: getattr(track, channel_attr)), True)
            result["available_" + direction + "_types"] = [
                _routing_entry(o, False) for o in _safe(lambda: list(getattr(track, "available_" + type_attr + "s")), [])]
            result["available_" + direction + "_channels"] = [
                _routing_entry(o, True) for o in _safe(lambda: list(getattr(track, "available_" + channel_attr + "s")), [])]
        return result

    def _track_at(self, index):
        tracks = list(self._song.tracks)
        if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(tracks):
            raise HWRecError("bad_index", "track_index out of range")
        return tracks[index], index

    def _own_track(self, index, expected_name, kind):
        track, index = self._track_at(index)
        name = _safe(lambda: str(track.name), "")
        if not isinstance(expected_name, str) or name != expected_name:
            raise HWRecError("stale_target", "track %d is '%s', expected '%s'" % (index, name, expected_name))
        if not name.startswith(TRACK_PREFIX):
            raise HWRecError("not_owned", "refusing to modify a track whose name does not start with '%s'" % TRACK_PREFIX)
        if kind is not None and self._kind(track) != kind:
            raise HWRecError("wrong_kind", "track '%s' is not a %s track" % (name, kind))
        return track

    # ----------------------------------------------------------------- writes
    def _cmd_configure(self, params):
        allowed = set(["track_index", "expected_name", "monitoring", "clip_slot_index", "clip_looping"])
        if set(params) - allowed:
            raise HWRecError("bad_params", "unknown fields: %s" % sorted(set(params) - allowed))
        track = self._own_track(params.get("track_index"), params.get("expected_name"), None)
        changes = []
        if "monitoring" in params:
            if params["monitoring"] not in MONITORING:
                raise HWRecError("bad_params", "monitoring must be in, auto or off")
            if not _safe(lambda: track.can_be_armed, False):
                raise HWRecError("bad_params", "track has no monitoring state")
            changes.append((track, "current_monitoring_state", MONITORING[params["monitoring"]]))
        if "clip_looping" in params:
            if type(params["clip_looping"]) is not bool:
                raise HWRecError("bad_params", "clip_looping must be boolean")
            slots = list(track.clip_slots)
            slot_index = params.get("clip_slot_index")
            if isinstance(slot_index, bool) or not isinstance(slot_index, int) or not 0 <= slot_index < len(slots):
                raise HWRecError("bad_index", "clip_slot_index out of range")
            if not slots[slot_index].has_clip:
                raise HWRecError("no_clip", "slot %d has no clip" % slot_index)
            changes.append((slots[slot_index].clip, "looping", params["clip_looping"]))
        if not changes:
            raise HWRecError("bad_params", "nothing to change")
        return self._apply_verified(changes, lambda: self._track_record(params["track_index"], track))

    def _apply_verified(self, changes, report):
        for owner, attr, value in changes:
            setattr(owner, attr, value)
        yield
        for owner, attr, value in changes:
            current = getattr(owner, attr)
            if (bool(current) if isinstance(value, bool) else int(current)) != value:
                raise HWRecError("readback_mismatch", "%s did not change" % attr)
        return report()

    # ------------------------------------------------------------------- takes
    def _take_active(self):
        return self._take is not None and self._take.get("phase") in ACTIVE_PHASES

    def _windows(self, start, length):
        windows = [(start, start + length)]
        song = self._song
        if _safe(lambda: bool(song.loop), False):
            loop_start = _safe(lambda: float(song.loop_start), 0.0)
            loop_end = loop_start + _safe(lambda: float(song.loop_length), 0.0)
            if loop_start - EPS <= start < loop_end:
                windows.append((loop_start, loop_end))
        return windows

    def _confirm_phrase(self, p):
        return CONFIRM_FORMAT.format(device=p.get("audio_device"), input=(p.get("audio") or {}).get("input_channel"),
                                     synth=p.get("synth"), session=self._session)

    def _take_problems(self, p, armed, check_playhead=True):
        problems = []

        def add(code, message, **extra):
            entry = {"code": code, "message": message}
            entry.update(extra)
            problems.append(entry)

        song = self._song
        if not armed and self._take_active():
            add("take_running", "another take is running")
        if not isinstance(p.get("synth"), str) or not p.get("synth"):
            add("bad_params", "synth name is required")
        elif not isinstance(p.get("audio_device"), str) or not p.get("audio_device").strip():
            add("audio_device_unset", "the audio interface (HWREC_AUDIO_DEVICE) is not set")
        elif p.get("input_confirmation") != self._confirm_phrase(p):
            add("input_unconfirmed", "the user has not confirmed the audio device and wiring for this Live session",
                expected=self._confirm_phrase(p))
        if _safe(lambda: bool(song.is_playing), True):
            add("transport_playing", "transport is running")
        if _safe(lambda: bool(song.is_counting_in), False):
            add("counting_in", "Live is counting in")
        if _safe(lambda: int(song.count_in_duration), 1) != 0:
            add("count_in_on", "count-in must be None")
        if _safe(lambda: bool(song.record_mode), True):
            add("arrangement_record_on", "Arrangement Record is on")
        if _safe(lambda: bool(song.session_record), True):
            add("session_record_on", "Session Record is on")
        tempo = _safe(lambda: float(song.tempo))
        if tempo is None or abs(tempo - float(p.get("tempo", -1))) > 1e-3:
            add("tempo_changed", "tempo is %s, approved %s" % (tempo, p.get("tempo")))
        signature = [_safe(lambda: int(song.signature_numerator)), _safe(lambda: int(song.signature_denominator))]
        if signature != list(p.get("signature") or []):
            add("signature_changed", "time signature is %s, approved %s" % (signature, p.get("signature")))
        start = float(p.get("start_time", -1))
        if check_playhead and abs(_safe(lambda: float(song.current_song_time), -1.0) - start) > 1e-3:
            add("playhead_moved", "playhead is not at the approved start %s" % start)

        midi_p, audio_p = p.get("midi") or {}, p.get("audio") or {}
        try:
            midi_track = self._own_track(midi_p.get("track_index"), midi_p.get("track_name"), "midi")
            audio_track = self._own_track(audio_p.get("track_index"), audio_p.get("track_name"), "audio")
        except HWRecError as error:
            add(error.code, str(error))
            return problems, None
        midi_slots, audio_slots = list(midi_track.clip_slots), list(audio_track.clip_slots)
        midi_index, audio_index = midi_p.get("slot_index"), audio_p.get("slot_index")
        if not (isinstance(midi_index, int) and 0 <= midi_index < len(midi_slots)
                and isinstance(audio_index, int) and 0 <= audio_index < len(audio_slots)):
            add("bad_index", "slot index out of range")
            return problems, None
        midi_slot, audio_slot = midi_slots[midi_index], audio_slots[audio_index]

        midi_rec = self._track_record(midi_p["track_index"], midi_track)
        audio_rec = self._track_record(audio_p["track_index"], audio_track)
        if midi_rec["device_count"]:
            add("midi_track_has_devices", "the HWREC MIDI track must have no devices so notes go to the port")
        if midi_rec["arm"]:
            add("midi_track_armed", "the HWREC MIDI track must not be armed")
        if (midi_rec["output_type"] or {}).get("name") != midi_p.get("output_type"):
            add("midi_port_changed", "MIDI output is %s, approved %s" % ((midi_rec["output_type"] or {}).get("name"), midi_p.get("output_type")))
        if (midi_rec["output_channel"] or {}).get("name") != midi_p.get("output_channel"):
            add("midi_channel_changed", "MIDI channel is %s, approved %s" % ((midi_rec["output_channel"] or {}).get("name"), midi_p.get("output_channel")))
        if (midi_rec["input_type"] or {}).get("name") != midi_p.get("input_type"):
            add("midi_input_not_none", "the HWREC MIDI track input must be '%s'" % midi_p.get("input_type"))
        for rec in (midi_rec, audio_rec):
            if rec["is_frozen"]:
                add("track_frozen", "track '%s' is frozen" % rec["name"])
            if rec["playing_slot_index"] >= 0 or rec["fired_slot_index"] >= 0:
                add("own_track_busy", "track '%s' is playing or has a launched slot" % rec["name"])
        if not _safe(lambda: midi_slot.has_clip, False):
            add("phrase_missing", "no MIDI clip in the approved slot")
        else:
            clip = midi_slot.clip
            if not _safe(lambda: clip.is_midi_clip, False):
                add("phrase_not_midi", "approved slot does not hold a MIDI clip")
            if _safe(lambda: bool(clip.looping), True):
                add("phrase_looping", "the phrase clip must not loop")
            if abs(_safe(lambda: float(clip.length), -1.0) - float(midi_p.get("phrase_beats", -2))) > EPS:
                add("phrase_length_changed", "phrase clip length changed")
        if (audio_rec["input_type"] or {}).get("name") != audio_p.get("input_type"):
            add("audio_input_changed", "audio input type is %s, approved %s" % ((audio_rec["input_type"] or {}).get("name"), audio_p.get("input_type")))
        channel = audio_rec["input_channel"] or {}
        if channel.get("name") != audio_p.get("input_channel"):
            add("audio_channel_changed", "audio input channel is %s, approved %s" % (channel.get("name"), audio_p.get("input_channel")))
        if channel.get("layout") is not None and channel.get("layout") != audio_p.get("input_layout"):
            add("audio_layout_mismatch", "input channel is %s, approved %s" % (channel.get("layout"), audio_p.get("input_layout")))
        if audio_rec["monitoring"] != "off":
            add("monitoring_not_off", "audio track monitoring must be Off to prevent feedback")
        if audio_rec["arm"] != armed:
            add("audio_arm_state", "audio track arm is %s, expected %s" % (audio_rec["arm"], armed))
        if _safe(lambda: audio_slot.has_clip, True) or _safe(lambda: audio_slot.is_triggered, True):
            add("record_slot_not_empty", "the record slot is not empty")

        port = midi_p.get("output_type")
        bar = self._bar_beats()
        windows = self._windows(start, float(p.get("record_beats", 0)) + bar)
        for index, track in enumerate(list(song.tracks)):
            if track == midi_track or track == audio_track:
                continue
            rec = self._track_record(index, track)
            if rec["arm"]:
                add("other_track_armed", "track '%s' is armed" % rec["name"], track_index=index)
            if rec["playing_slot_index"] >= 0 or rec["fired_slot_index"] >= 0:
                add("other_track_playing", "track '%s' is playing or launched" % rec["name"], track_index=index)
            if (rec["output_type"] or {}).get("name") == port and rec["monitoring"] == "in":
                add("other_track_feeds_port", "track '%s' monitors its input into %s" % (rec["name"], port), track_index=index)
            for clip_start, clip_end in rec["arrangement"]:
                if any(clip_start < w_end and clip_end > w_start for w_start, w_end in windows):
                    add("arrangement_overlap", "track '%s' has Arrangement clips in the take window" % rec["name"], track_index=index)
                    break
        context = {"midi_track": midi_track, "audio_track": audio_track, "midi_slot": midi_slot,
                   "audio_slot": audio_slot, "tempo": tempo, "start": start}
        return problems, context

    def _take_body(self, params):
        body = dict((k, v) for k, v in params.items() if k != "preview_id")
        return json.dumps(body, sort_keys=True, separators=(",", ":"))

    def _take_seconds(self, params, tempo):
        record_beats = params.get("record_beats")
        if isinstance(record_beats, bool) or not isinstance(record_beats, (int, float)) or not 0 < record_beats <= 512:
            raise HWRecError("bad_params", "record_beats must be in (0, 512]")
        max_seconds = params.get("max_seconds", DEFAULT_MAX_SECONDS)
        if isinstance(max_seconds, bool) or not isinstance(max_seconds, (int, float)) or not 0 < max_seconds <= 3600:
            raise HWRecError("bad_params", "max_seconds must be in (0, 3600]")
        seconds = float(record_beats) * 60.0 / tempo
        if seconds + 10.0 > max_seconds:
            raise HWRecError("too_long", "take would last %.1f s, over max_seconds" % seconds)
        return seconds

    def _phrase_notes(self, slot):
        clip = slot.clip
        raw = clip.get_notes_extended(0, 128, 0.0, float(clip.length) + 1.0)
        return sorted([int(n.pitch), round(float(n.start_time), 6), round(float(n.duration), 6),
                       round(float(n.velocity), 3), bool(_safe(lambda: n.mute, False))] for n in raw)

    def _preview_id(self, params, ctx):
        """Digest of the take and of every Live state it depends on (the playhead excepted)."""
        song = self._song
        state = {}
        for key in ("is_playing", "is_counting_in", "record_mode", "session_record", "loop", "exclusive_arm"):
            state[key] = _safe(lambda: bool(getattr(song, key)))
        for key in ("tempo", "loop_start", "loop_length"):
            state[key] = _safe(lambda: round(float(getattr(song, key)), 6))
        for key in ("signature_numerator", "signature_denominator", "count_in_duration", "clip_trigger_quantization"):
            state[key] = _safe(lambda: int(getattr(song, key)))
        tracks = [self._track_record(i, t) for i, t in enumerate(list(song.tracks))]
        notes = _safe(lambda: self._phrase_notes(ctx["midi_slot"]))
        blob = json.dumps({"take": self._take_body(params), "song": state, "tracks": tracks, "notes": notes,
                           "session": self._session}, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:16]

    def _cmd_preview_take(self, params):
        """Read-only: validate a take and remember it. Only a remembered take can start."""
        problems, ctx = self._take_problems(params, armed=False, check_playhead=False)
        if problems:
            raise HWRecError("preflight_failed", "take refused: %d problem(s)" % len(problems), {"problems": problems})
        seconds = self._take_seconds(params, ctx["tempo"])
        preview_id = self._preview_id(params, ctx)
        now = _clock()
        for key in [k for k, v in self._previews.items() if now - v["time"] > PREVIEW_TTL]:
            del self._previews[key]
        self._previews[preview_id] = {"body": self._take_body(params), "time": now}
        while len(self._previews) > MAX_PREVIEWS:
            del self._previews[min(self._previews, key=lambda k: self._previews[k]["time"])]
        return {"preview_id": preview_id, "expected_seconds": seconds, "session": self._session}

    def _cmd_start_take(self, params):
        preview_id = params.get("preview_id")
        entry = self._previews.pop(preview_id, None) if isinstance(preview_id, str) else None
        if entry is None:
            raise HWRecError("preview_required", "no matching preview; call hwrec_preview_take for this exact take first")
        if _clock() - entry["time"] > PREVIEW_TTL:
            raise HWRecError("preview_expired", "the preview is too old; preview again")
        if self._take_body(params) != entry["body"]:
            raise HWRecError("preview_mismatch", "the take differs from the previewed take")
        problems, ctx = self._take_problems(params, armed=False)
        if problems:
            raise HWRecError("preflight_failed", "take refused: %d problem(s)" % len(problems), {"problems": problems})
        if self._preview_id(params, ctx) != preview_id:
            raise HWRecError("state_changed", "Live changed since the preview; preview again")
        seconds = self._take_seconds(params, ctx["tempo"])
        record_beats = float(params["record_beats"])
        self._take = dict(ctx)
        self._take.update({
            "phase": "arming", "outcome": None, "reason_code": None, "reason": None, "result": None,
            "synth": params["synth"], "preview_id": preview_id,
            "midi_track_name": params["midi"]["track_name"], "audio_track_name": params["audio"]["track_name"],
            "midi_slot_index": params["midi"]["slot_index"], "audio_slot_index": params["audio"]["slot_index"],
            "record_beats": record_beats, "expected_seconds": seconds,
            "arm_deadline": _clock() + 2.0, "deadline": None, "record_start_deadline": None, "fired_at": None,
            "seen_playing": False, "seen_recording": False, "midi_seen_playing": False, "recorded_length": None,
            "started_transport": False, "record_start_song_time": None, "cleanup_ok": None, "cleanup_problems": [],
        })
        try:
            ctx["audio_track"].arm = True
        except Exception as error:
            self._finish_take("failed", "arm_failed", "could not arm the audio track: %s" % error)
            raise HWRecError("arm_failed", "could not arm the audio track: %s" % error)
        yield
        problems, ctx2 = self._take_problems(params, armed=True)
        if problems:
            self._finish_take("aborted", "preflight_after_arm", "a check failed after arming")
            raise HWRecError("preflight_failed", "take refused after arming", {"problems": problems})
        # The transport was stopped (checked above), so anything playing from here on was started by us.
        self._take["started_transport"] = True
        self._take["fired_at"] = _clock()
        try:
            ctx2["audio_slot"].fire(record_length=record_beats)
            ctx2["midi_slot"].fire()
        except Exception as error:
            self._finish_take("failed", "fire_failed", "launch failed: %s" % error)
            raise HWRecError("fire_failed", "launch failed (%s); stopping and disarming" % error)
        bar_seconds = self._bar_beats() * 60.0 / ctx["tempo"]
        self._take.update({"phase": "fired", "record_start_deadline": _clock() + bar_seconds + 2.0,
                           "deadline": _clock() + seconds + 10.0})
        return self._take_public()

    def _advance_take(self):
        take = self._take
        if take is None or take.get("phase") not in ACTIVE_PHASES:
            return
        phase = take["phase"]
        if phase == "arming":
            if self._op is None and _clock() > take["arm_deadline"]:
                self._finish_take("aborted", "arm_timeout", "arming did not complete")
            return
        if phase == "stopping":
            self._verify_cleanup()
            return
        song = self._song
        names_ok = (_safe(lambda: str(take["midi_track"].name)) == take["midi_track_name"]
                    and _safe(lambda: str(take["audio_track"].name)) == take["audio_track_name"])
        if not names_ok:
            self._finish_take("aborted", "renamed", "take tracks were renamed or removed")
            return
        slot = take["audio_slot"]
        has_clip = bool(_safe(lambda: slot.has_clip, False))
        recording = has_clip and bool(_safe(lambda: slot.is_recording, False) or _safe(lambda: slot.clip.is_recording, False))
        playing = bool(_safe(lambda: song.is_playing, False))
        if playing:
            take["seen_playing"] = True
        if _safe(lambda: int(take["midi_track"].playing_slot_index), -1) == take["midi_slot_index"]:
            take["midi_seen_playing"] = True
        if phase == "fired":
            if recording:
                take.update({"phase": "recording", "seen_recording": True,
                             "record_start_song_time": _safe(lambda: float(song.current_song_time))})
            elif has_clip:
                self._finish_take("failed", "unexpected_clip", "a clip appeared in the record slot without recording")
            elif take["seen_playing"] and not playing:
                self._finish_take("aborted", "transport_stopped", "transport stopped before recording started")
            elif _clock() > take["record_start_deadline"]:
                self._finish_take("failed", "not_started", "recording did not start")
            return
        if not has_clip:
            self._finish_take("failed", "clip_removed", "the clip being recorded disappeared")
            return
        if recording:
            if take["seen_playing"] and not playing:
                self._finish_take("aborted", "transport_stopped", "transport stopped during recording")
            elif _clock() > take["deadline"]:
                self._finish_take("failed", "timeout", "recording did not end in time")
            return
        clip = slot.clip
        length = _safe(lambda: float(clip.length))
        take["recorded_length"] = length
        if not _safe(lambda: clip.is_audio_clip, False):
            self._finish_take("failed", "not_audio", "the recorded clip is not an audio clip")
        elif length is None or abs(length - take["record_beats"]) > LENGTH_TOLERANCE:
            self._finish_take("failed", "partial", "recording ended early: %s of %s beats" % (length, take["record_beats"]))
        elif not take["midi_seen_playing"]:
            self._finish_take("failed", "phrase_not_played", "the phrase clip was never seen playing")
        else:
            self._finish_take("finished", None, None)

    def _stop_and_disarm(self, take):
        song = self._song
        for track in (take["midi_track"], take["audio_track"]):
            try:
                track.stop_all_clips(False)
            except TypeError:
                _safe(track.stop_all_clips)
            except Exception:
                pass
        try:
            take["audio_track"].arm = False
        except Exception as error:
            self.log_message("%s: disarm failed: %s" % (SCRIPT_NAME, error))
        if take.get("started_transport") and not self._others_playing(take) and _safe(lambda: bool(song.is_playing), False):
            _safe(song.stop_playing)

    def _others_playing(self, take):
        for track in _safe(lambda: list(self._song.tracks), []):
            if track == take["midi_track"] or track == take["audio_track"]:
                continue
            if _safe(lambda: int(track.playing_slot_index), -1) >= 0:
                return True
        return False

    def _finish_take(self, outcome, reason_code, reason):
        """Stop, disarm and stop our transport now; _verify_cleanup confirms it on later ticks."""
        take = self._take
        self._stop_and_disarm(take)
        take.update({"phase": "stopping", "outcome": outcome, "reason_code": reason_code, "reason": reason, "stop_ticks": 0})

    def _cleanup_problems(self, take):
        problems = []
        for key in ("midi_track", "audio_track"):
            track = take[key]
            if _safe(lambda: int(track.playing_slot_index), -1) >= 0 or _safe(lambda: int(track.fired_slot_index), -1) >= 0:
                problems.append("%s is still playing" % _safe(lambda: str(track.name)))
        if self._arm(take["audio_track"]):
            problems.append("audio track is still armed")
        if take.get("started_transport") and not self._others_playing(take) and _safe(lambda: bool(self._song.is_playing), False):
            problems.append("transport is still running")
        return problems

    def _verify_cleanup(self):
        take = self._take
        problems = self._cleanup_problems(take)
        if not problems:
            self._complete_take(problems)
            return
        take["stop_ticks"] += 1
        if take["stop_ticks"] in (3, 6):
            self._stop_and_disarm(take)
        if take["stop_ticks"] >= CLEANUP_TICKS:
            self._complete_take(problems)

    def _complete_take(self, problems):
        take = self._take
        slot = take["audio_slot"]
        outcome = take["outcome"]
        if problems and outcome == "finished":
            outcome = "failed"
            take.update({"reason_code": "cleanup_failed", "reason": "cleanup did not complete"})
        take.update({"phase": outcome, "cleanup_ok": not problems, "cleanup_problems": problems,
                     "result": self._clip_record(slot.clip) if _safe(lambda: slot.has_clip, False) else None,
                     "disarmed": not self._arm(take["audio_track"])})

    def _take_public(self):
        take = self._take
        if take is None:
            return {"phase": "idle", "session": self._session}
        public = dict((k, v) for k, v in take.items() if k not in PRIVATE_TAKE_KEYS)
        public["session"] = self._session
        public["is_playing"] = _safe(lambda: bool(self._song.is_playing))
        public["current_song_time"] = _safe(lambda: float(self._song.current_song_time))
        slot = take["audio_slot"]
        if _safe(lambda: slot.has_clip, False):
            public["audio_clip"] = self._clip_record(slot.clip)
        public["audio_armed"] = self._arm(take["audio_track"])
        return public

    def _cmd_take_status(self, params):
        return self._take_public()

    def _cmd_abort_take(self, params):
        if not self._take_active():
            return self._take_public()
        if self._op is not None:
            # Only the start of this take can be pending here: other writes are refused while a take is active.
            request, _ = self._op
            self._op = None
            request.finish({"status": "error", "message": "aborted", "error": {"code": "aborted", "details": {}}})
        if self._take["phase"] != "stopping":
            self._finish_take("aborted", "abort_requested", "abort requested")
        return self._wait_take_final()

    def _wait_take_final(self):
        for _ in range(CLEANUP_TICKS + 5):
            if not self._take_active():
                break
            yield
        return self._take_public()
