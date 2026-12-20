"""End-to-end tests: hwrec.py (subprocess) -> installed AbletonMCP + AbletonHWRec -> simulated Live.

Run:  python -B -m unittest tests.test_e2e -v   (from the hwrec folder)
AbletonMCP is not included; set HWREC_ABLETONMCP_SCRIPT to its __init__.py if it is not in the default
User Library location.
"""
import itertools
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "virtual_live"))
sys.dont_write_bytecode = True

import fake_lom  # noqa: E402
import host  # noqa: E402

CLI = os.path.join(ROOT, "hwrec.py")
EXAMPLES = os.path.join(ROOT, "examples")
PORTS = itertools.count(19900, 2)
MIDI, AUDIO = "HWREC PRO-800 MIDI", "HWREC PRO-800 AUDIO"


def codes(entries):
    return [e["code"] for e in entries]


def raw_call(port, command_type, params=None):
    sock = socket.create_connection(("127.0.0.1", port), timeout=10)
    try:
        sock.sendall(json.dumps({"type": command_type, "params": params or {}}).encode("utf-8"))
        buffer = b""
        while True:
            buffer += sock.recv(65536)
            try:
                return json.loads(buffer.decode("utf-8"))
            except ValueError:
                continue
    finally:
        sock.close()


class HWRecCase(unittest.TestCase):
    song_kwargs = {}
    speed = 8.0
    audio_device = ("ASIO", "USB Audio Interface")
    live_writes_log = True

    def make_song(self):
        return host.template_song(speed=self.speed, **self.song_kwargs)

    def setUp(self):
        port = next(PORTS)
        self.tmp = tempfile.mkdtemp(prefix="hwrec-test-")
        self.appdata = os.path.join(self.tmp, "appdata")
        self.log_path = host.start_live_log(self.appdata, *self.audio_device)
        self.song = self.make_song()
        self.live = host.VirtualLive(song=self.song, mcp_port=port, hwrec_port=port + 1,
                                     log_file=self.log_path if self.live_writes_log else None).start()
        self.env = dict(os.environ, ABLETON_MCP_PORT=str(port), ABLETON_HWREC_PORT=str(port + 1), APPDATA=self.appdata, HWREC_AUDIO_DEVICE="USB Audio Interface",
                        PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8")

    def tearDown(self):
        self.live.stop()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def cli(self, *args, expect=0):
        done = subprocess.run([sys.executable, "-B", CLI] + [str(a) for a in args], env=self.env,
                              capture_output=True, timeout=180)
        text = done.stdout.decode("utf-8")
        try:
            out = json.loads(text)
        except ValueError:
            self.fail("not JSON (rc %s): %s\n%s" % (done.returncode, text, done.stderr.decode("utf-8", "replace")))
        if expect is not None:
            self.assertEqual(done.returncode, expect, json.dumps(out, ensure_ascii=False, indent=1))
        return out

    def spec(self, example="pro800_4bar.json", **changes):
        with open(os.path.join(EXAMPLES, example), encoding="utf-8") as handle:
            spec = json.load(handle)
        spec.update(changes)
        path = os.path.join(self.tmp, "spec-%d.json" % len(os.listdir(self.tmp)))
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(spec, handle)
        return path

    def at(self, fn):
        with self.live.lock:
            return fn(self.song)

    def track(self, name):
        matches = [t for t in self.song.tracks if t.name == name]
        self.assertEqual(len(matches), 1, name)
        return matches[0]

    def events(self, kind):
        with self.live.lock:
            return [e for e in self.song.events if e[0] == kind]

    def plan_and_setup(self, spec):
        plan = self.cli("plan", spec)
        self.assertEqual(plan["errors"], [])
        setup = self.cli("setup", spec, "--approve", plan["approve_token"])
        self.assertTrue(setup["ok"], setup)
        return setup

    def phrase(self, spec, slot):
        out = self.cli("record", spec, "--slot", slot, expect=1)
        unconfirmed = [e for e in out["errors"] if e["code"] == "input_unconfirmed"]
        self.assertEqual(len(unconfirmed), 1, out["errors"])
        self.assertNotIn("approve_token", out)
        return unconfirmed[0]["confirm_phrase"]

    def preview(self, spec, slot, expect=0):
        return self.cli("record", spec, "--slot", slot, "--input-confirmed", self.phrase(spec, slot), expect=expect)

    def record(self, spec, slot, preview, expect=0):
        phrase = preview["input_check"]["confirm_phrase"]
        return self.cli("record", spec, "--slot", slot, "--input-confirmed", phrase, "--approve", preview["approve_token"],
                        expect=expect)

    def direct_params(self, record_beats=20.0, start_time=None, phrase=True):
        """Take parameters as a client that skips hwrec.py would send them."""
        info = raw_call(self.live.hwrec_port, "hwrec_info")["result"]
        with self.live.lock:
            tracks = self.song.tracks
            midi = [i for i, t in enumerate(tracks) if t.name == MIDI][0]
            audio = [i for i, t in enumerate(tracks) if t.name == AUDIO][0]
            now, tempo = self.song.current_song_time, self.song.tempo
        params = {
            "synth": "PRO-800", "record_beats": record_beats, "start_time": now if start_time is None else start_time,
            "tempo": tempo, "signature": [4, 4],
            "midi": {"track_index": midi, "track_name": MIDI, "slot_index": 0, "output_type": "PRO-800",
                     "output_channel": "Ch. 1", "input_type": "No Input", "phrase_beats": 16.0},
            "audio": {"track_index": audio, "track_name": AUDIO, "slot_index": 0, "input_type": "Ext. In",
                      "input_channel": "1", "input_layout": "mono"},
            "audio_device": "USB Audio Interface"}
        if phrase:
            params["input_confirmation"] = info["confirm_format"].format(device="USB Audio Interface", input="1", synth="PRO-800", session=info["session"])
        return params


class HappyPath(HWRecCase):

    def test_pro800_plan_setup_record(self):
        spec = self.spec()
        before = self.at(lambda s: [(t.name, t.arm, t._output_type.display_name) for t in s.tracks])
        plan = self.cli("plan", spec)
        self.assertEqual(plan["slot"], 1)
        self.assertIn("port_check_deferred", codes(plan["warnings"]), "instrument tracks do not list MIDI ports")
        self.assertIn("audio_check_deferred", codes(plan["warnings"]))
        self.assertTrue(plan["approve_token"].startswith("setup-"))
        self.assertEqual(self.at(lambda s: len(s.tracks)), 2, "plan must not change the Set")

        setup = self.cli("setup", spec, "--approve", plan["approve_token"])
        self.assertEqual(setup["slot"], 1)
        self.assertEqual(codes(setup["record_preview"]["errors"]), ["input_unconfirmed"])
        self.assertIn("--input-confirmed", setup["next"])
        self.assertEqual(self.song.midi_log, [], "setup must not send MIDI")
        self.assertEqual(self.events("fire"), [])

        midi, audio = self.track(MIDI), self.track(AUDIO)
        with self.live.lock:
            self.assertEqual(midi.devices, [])
            self.assertEqual(midi.input_routing_type.display_name, "No Input")
            self.assertEqual((midi.output_routing_type.display_name, midi.output_routing_channel.display_name), ("PRO-800", "Ch. 1"))
            self.assertEqual((audio.input_routing_type.display_name, audio.input_routing_channel.display_name), ("Ext. In", "1"))
            self.assertEqual(audio.current_monitoring_state, 2)
            self.assertFalse(audio.arm or midi.arm)
            clip = midi.clip_slots[0].clip
            self.assertEqual((clip.length, clip.looping, clip.name, len(clip.notes)), (16.0, False, "Am-F-C-G arp", 32))
            self.assertEqual([(t.name, t.arm, t._output_type.display_name) for t in self.song.tracks[:2]], before)

        phrase = self.phrase(spec, 1)
        self.assertRegex(phrase, r"^USB Audio Interface IN 1 = PRO-800 #[0-9a-f]{8}$")
        preview = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase)
        self.assertEqual(preview["errors"], [])
        self.assertEqual(preview["input_check"]["log_evidence"]["status"], "match")
        self.assertEqual((preview["record_bars"], preview["take_seconds"]), (5, 12.0))
        again = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase)
        self.assertEqual(again["approve_token"], preview["approve_token"])
        self.assertEqual(self.events("fire"), [], "a preview must not play")
        missing = self.cli("record", spec, "--slot", 1, "--approve", preview["approve_token"], expect=2)
        self.assertEqual(missing["code"], "input_unconfirmed")

        result = self.record(spec, 1, preview)
        self.assertEqual((result["phase"], result["recorded_beats"], result["expected_beats"]), ("finished", 20.0, 20.0))
        self.assertEqual(result["audio_clip"]["name"], "Am-F-C-G arp take")
        self.assertEqual(result["cleanup"], {"transport_stopped": True, "audio_disarmed": True, "own_tracks_stopped": True})

        (record_start,) = self.events("record_start")
        (record_end,) = self.events("record_end")
        starts = self.events("clip_start")
        self.assertEqual(starts[0][1:4], (MIDI, 0, record_start[3]), "phrase and recording start together")
        self.assertEqual(record_start[3] % 4, 0, "bar aligned")
        detail = record_end[4]
        self.assertEqual(detail["input"], ("Ext. In", "1", "mono"))
        self.assertEqual(detail["monitoring"], 2)
        self.assertEqual(detail["length"], 20.0)
        self.assertEqual(len(detail["notes_heard"]), 32)
        self.assertEqual(set((p, c) for p, c, _, _ in detail["notes_heard"]), {("PRO-800", 1)})
        with self.live.lock:
            ons = [m for m in self.song.midi_log if m["kind"] == "on"]
            self.assertEqual(set((m["port"], m["channel"]) for m in ons), {("PRO-800", 1)})
            self.assertEqual(len(ons), 32)
            self.assertFalse(self.song.is_playing)
            self.assertFalse(audio.arm)
            self.assertEqual(audio.clip_slots[0].clip.name, "Am-F-C-G arp take")
            others = [e for e in self.song.events if e[0] in ("clip_start", "fire") and not e[1].startswith("HWREC ")]
            self.assertEqual(others, [], "other tracks never play")
        self.assertTrue(result["message"].startswith("録音しました"))

        reused = self.record(spec, 1, preview, expect=1)
        self.assertIn("record_slot_used", codes(reused["errors"]))

        second = self.plan_and_setup(spec)
        self.assertEqual(second["slot"], 2, "a new take goes to a new row")
        self.assertEqual(len(self.at(lambda s: s.tracks)), 4, "HWREC tracks are reused")
        take2 = self.record(spec, 2, self.preview(spec, 2))
        self.assertEqual(take2["phase"], "finished")
        with self.live.lock:
            self.assertEqual(audio.clip_slots[0].clip.length, 20.0, "first take untouched")


class MinilogueStereo(HWRecCase):
    song_kwargs = {"wiring": {"minilogue xd SOUND": ["1", "2", "1/2"]}}

    def test_stereo_take(self):
        spec = self.spec("minilogue_xd_4bar.json")
        setup = self.plan_and_setup(spec)
        preview = self.preview(spec, setup["slot"])
        self.assertIn("IN 1/2 = minilogue xd #", preview["input_check"]["confirm_phrase"])
        result = self.record(spec, setup["slot"], preview)
        self.assertEqual(result["phase"], "finished")
        (record_end,) = self.events("record_end")
        self.assertEqual(record_end[4]["input"], ("Ext. In", "1/2", "stereo"))
        self.assertEqual(len(record_end[4]["notes_heard"]), 12)
        self.assertEqual(set(n[0] for n in record_end[4]["notes_heard"]), {"minilogue xd SOUND"})


# Port names as Windows may list them: the editor's Web MIDI stub calls the PRO-800 "PRO 800".
REAL_PORTS = {
    "midi_out_ports": ("PRO 800", "MIDIOUT2 (PRO 800)", "minilogue xd SOUND", "minilogue xd MIDI OUT",
                       "USB Audio Interface MIDI Out", "Microsoft GS Wavetable Synth"),
    "midi_in_ports": ("PRO 800", "MIDIIN2 (PRO 800)", "minilogue xd KBD/KNOB", "minilogue xd MIDI IN", "USB Audio Interface MIDI In"),
    "receive_channels": {"PRO 800": 2, "minilogue xd SOUND": 4},
}


class EditorHandoff(HWRecCase):
    """The sound editor publishes pages[i].hwrec = {synth, midi_out, midi_channel} only after sending and releasing."""
    wiring = None

    def make_song(self):
        return host.template_song(speed=self.speed, wiring=self.wiring, **REAL_PORTS)

    def write(self, name, data):
        path = os.path.join(self.tmp, name)
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(data, handle, ensure_ascii=False)
        return path

    def make_spec(self, hwrec_json, base, *extra, expect=0):
        return self.cli("make-spec", "--hwrec", hwrec_json, "--base", os.path.join(EXAMPLES, base), *extra, expect=expect)

    def take(self, spec, synth, port, channel, audio_input, layout, note_count):
        setup = self.plan_and_setup(spec)
        midi = self.track("HWREC %s MIDI" % synth)
        with self.live.lock:
            self.assertEqual((midi.output_routing_type.display_name, midi.output_routing_channel.display_name),
                             (port, "Ch. %d" % channel))
        preview = self.preview(spec, setup["slot"])
        self.assertIn("IN %s = %s #" % (audio_input, synth), preview["input_check"]["confirm_phrase"])
        result = self.record(spec, setup["slot"], preview)
        self.assertEqual((result["phase"], result["recorded_beats"]), ("finished", 20.0))
        self.assertEqual(result["cleanup"], {"transport_stopped": True, "audio_disarmed": True, "own_tracks_stopped": True})
        (record_end,) = self.events("record_end")
        self.assertEqual(record_end[4]["input"], ("Ext. In", audio_input, layout))
        heard = record_end[4]["notes_heard"]
        self.assertEqual(len(heard), note_count, "the synth listening on ch %d heard every note" % channel)
        self.assertEqual(set((p, c) for p, c, _, _ in heard), {(port, channel)})
        with self.live.lock:
            self.assertEqual(set((m["port"], m["channel"]) for m in self.song.midi_log if m["kind"] == "on"), {(port, channel)})
            self.assertFalse(self.song.is_playing or self.track("HWREC %s AUDIO" % synth).arm)
        return result


class EditorPro800(EditorHandoff):
    wiring = {"PRO 800": ["1"]}

    def test_status_page_to_recorded_take(self):
        status = self.write("status.json", {"pages": [{}, {"hwrec": {"synth": "PRO 800", "midi_out": "PRO 800", "midi_channel": 2}}]})
        not_ready = self.make_spec(status, "pro800_4bar.json", "--page", 0, expect=1)
        self.assertEqual(not_ready["code"], "hwrec_not_ready", "no hwrec until the editor sent and released")
        spec = os.path.join(self.tmp, "spec.json")
        made = self.make_spec(status, "pro800_4bar.json", "--page", 1, "--out", spec)
        self.assertEqual((made["synth"], made["warnings"]), ("PRO-800", []))
        self.assertEqual([made["spec"][k] for k in ("synth", "midi_out", "midi_channel", "audio_input", "audio_channels")],
                         ["PRO 800", "PRO 800", 2, "1", "mono"])
        self.assertEqual(len(made["spec"]["notes"]), 32)
        self.assertEqual(self.events("create_track"), [], "make-spec does not touch Live")
        result = self.take(spec, "PRO-800", "PRO 800", 2, "1", "mono", 32)
        self.assertEqual(result["audio_clip"]["name"], "Am-F-C-G arp take")

    def test_editor_name_must_match_live_exactly(self):
        spec = os.path.join(self.tmp, "spec.json")
        self.make_spec(self.write("hwrec.json", {"synth": "PRO-800", "midi_out": "PRO-800", "midi_channel": 2}),
                       "pro800_4bar.json", "--out", spec)
        plan = self.cli("plan", spec)
        self.assertIn("port_check_deferred", codes(plan["warnings"]))
        out = self.cli("setup", spec, "--approve", plan["approve_token"], expect=1)
        self.assertEqual(out["code"], "midi_port_check_failed")
        self.assertEqual(out["errors"][0]["code"], "midi_port_missing")
        self.assertEqual(out["errors"][0]["same_model"], ["PRO 800"], "names the port Live has, without choosing it")
        with self.live.lock:
            self.assertEqual(self.track("HWREC PRO-800 MIDI").output_routing_type.display_name, "No Output")
        self.assertEqual(self.song.midi_log, [])


class EditorMinilogue(EditorHandoff):
    wiring = {"minilogue xd SOUND": ["1", "2", "1/2"]}

    def test_hwrec_object_to_recorded_take(self):
        spec = os.path.join(self.tmp, "spec.json")
        made = self.make_spec(self.write("hwrec.json", {"synth": "minilogue xd", "midi_out": "minilogue xd SOUND", "midi_channel": 4}),
                              "minilogue_xd_4bar.json", "--out", spec)
        self.assertEqual([made["spec"][k] for k in ("midi_out", "midi_channel", "audio_input", "audio_channels")],
                         ["minilogue xd SOUND", 4, "1/2", "stereo"])
        self.take(spec, "minilogue xd", "minilogue xd SOUND", 4, "1/2", "stereo", 12)


class MakeSpec(EditorHandoff):

    def test_refusals_and_warnings(self):
        good = {"synth": "PRO 800", "midi_out": "PRO 800", "midi_channel": 2}
        cases = {
            "sound params": (dict(good, cutoff=80), "bad_hwrec", 2),
            "missing channel": ({"synth": "PRO 800", "midi_out": "PRO 800"}, "bad_hwrec", 2),
            "channel 0": (dict(good, midi_channel=0), "bad_spec", 2),
            "other model": (dict(good, synth="PRO-1"), "bad_spec", 2),
            "status without page": ({"pages": [{"hwrec": good}]}, "page_required", 2),
        }
        for label, (data, code, rc) in cases.items():
            with self.subTest(label):
                out = self.make_spec(self.write("in.json", data), "pro800_4bar.json", expect=rc)
                self.assertEqual(out["code"], code)
        out = self.make_spec(self.write("in.json", good), "pro800_4bar.json", "--page", 0, expect=2)
        self.assertEqual(out["code"], "bad_page")
        mixed = self.make_spec(self.write("in.json", {"synth": "minilogue xd", "midi_out": "minilogue xd SOUND", "midi_channel": 4}),
                               "pro800_4bar.json")
        self.assertEqual(set(codes(mixed["warnings"])), {"base_other_synth", "layout_vs_synth"})
        moved = self.make_spec(self.write("in.json", good), "pro800_4bar.json", "--audio-input", "2")
        self.assertEqual((moved["spec"]["audio_input"], moved["warnings"]), ("2", []))
        self.assertEqual(self.events("create_track"), [])


class NameRules(unittest.TestCase):
    """Model recognition only; the port itself must still match Live's list exactly (see PortSpelling)."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, ROOT)
        import hwrec
        cls.hw = hwrec

    def test_synth_spellings(self):
        accepted = {"PRO-800": "pro-800", "PRO 800": "pro-800", "pro800": "pro-800", "Behringer PRO-800": "pro-800",
                    "minilogue xd": "minilogue xd", "minilogue-xd": "minilogue xd", "KORG minilogue xd": "minilogue xd"}
        for name, key in accepted.items():
            self.assertEqual(self.hw.synth_key_of(name), key, name)
        for name in ("PRO-8", "PRO 8000", "PRO-1", "minilogue", "minilogue xd SOUND", "KORG PRO-800", "Prophet-5", "", None, 800):
            self.assertIsNone(self.hw.synth_key_of(name), name)

    def test_port_judgement(self):
        expected = {
            ("PRO 800", "pro-800"): None,
            ("PRO-800", "pro-800"): None,
            ("PRO800", "pro-800"): None,
            ("Behringer PRO-800 MIDI 1", "pro-800"): None,
            ("MIDIOUT2 (PRO 800)", "pro-800"): "midi_port_secondary",
            ("PRO-8000", "pro-800"): "midi_port_not_synth",
            ("PRO-1", "pro-800"): "midi_port_not_synth",
            ("XPRO 800", "pro-800"): "midi_port_not_synth",
            ("minilogue xd SOUND", "pro-800"): "midi_port_other_synth",
            ("USB Audio Interface MIDI Out", "pro-800"): "midi_port_not_synth",
            ("minilogue xd SOUND", "minilogue xd"): None,
            ("minilogue xd", "minilogue xd"): None,
            ("minilogue xd MIDI OUT", "minilogue xd"): "midi_port_secondary",
            ("MIDIOUT2 (minilogue xd)", "minilogue xd"): "midi_port_secondary",
            ("minilogue SOUND", "minilogue xd"): "midi_port_not_synth",
            ("minilogue xdx", "minilogue xd"): "midi_port_not_synth",
            ("PRO 800", "minilogue xd"): "midi_port_other_synth",
        }
        for (port, key), code in expected.items():
            problem = self.hw.port_problem(port, key)
            self.assertEqual(problem and problem[0], code, (port, key))
        self.assertIsNone(self.hw.port_problem("USB Audio Interface MIDI Out", "pro-800", via_interface=True))
        self.assertEqual(self.hw.port_problem("minilogue xd SOUND", "pro-800", via_interface=True)[0], "midi_port_other_synth")

    def test_duplicates_ignore_numbering_and_spelling(self):
        same = [("PRO 800", "PRO-800"), ("PRO 800", "2- PRO 800"), ("PRO 800", "pro 800 (2)"), ("PRO-800", "3 - PRO800"),
                ("minilogue xd SOUND", "2- minilogue-xd SOUND")]
        for a, b in same:
            self.assertEqual(self.hw.norm_port(a), self.hw.norm_port(b), (a, b))
        for a, b in (("PRO 800", "MIDIOUT2 (PRO 800)"), ("minilogue xd SOUND", "minilogue xd MIDI OUT"), ("PRO 800", "PRO-8000")):
            self.assertNotEqual(self.hw.norm_port(a), self.hw.norm_port(b), (a, b))

    def test_pnp_names(self):
        devices = [{"name": n, "status": "OK"} for n in ("PRO 800", "USB Audio Interface", "minilogue xd")]
        self.assertEqual(self.hw.pnp_findings({"devices": devices, "live_processes": ["Ableton Live 12"]}), [])
        devices = [{"name": n, "status": "OK"} for n in ("PRO-1", "USB Audio Interface", "minilogue")]
        found = self.hw.pnp_findings({"devices": devices, "live_processes": ["Ableton Live 12"]})
        self.assertEqual(found, ["PRO-800 が Windows に接続されていません", "minilogue xd が Windows に接続されていません"])


class PortSpelling(HWRecCase):
    song_kwargs = {"midi_out_ports": REAL_PORTS["midi_out_ports"] + ("PRO-8000",)}

    def make_song(self):
        song = HWRecCase.make_song(self)
        song.add_track("midi", "3-MIDI")
        return song

    def test_plan_judges_live_port_names(self):
        cases = {
            ("pro800_4bar.json", "PRO 800"): None,
            ("pro800_4bar.json", "PRO-800"): "midi_port_missing",
            ("pro800_4bar.json", "MIDIOUT2 (PRO 800)"): "midi_port_secondary",
            ("pro800_4bar.json", "PRO-8000"): "midi_port_not_synth",
            ("minilogue_xd_4bar.json", "minilogue xd SOUND"): None,
            ("minilogue_xd_4bar.json", "minilogue xd MIDI OUT"): "midi_port_secondary",
            ("minilogue_xd_4bar.json", "PRO 800"): "midi_port_other_synth",
        }
        for (example, port), code in cases.items():
            with self.subTest(port):
                out = self.cli("plan", self.spec(example, midi_out=port, synth="PRO 800" if "pro" in example else "minilogue xd"),
                               expect=1 if code else 0)
                self.assertEqual(codes(out["errors"]), [code] if code else [])
                if code == "midi_port_missing":
                    self.assertEqual(out["errors"][0]["same_model"], ["PRO 800"])
        self.assertEqual(self.at(lambda s: len(s.tracks)), 3)


class TwinSpellings(HWRecCase):
    song_kwargs = {"midi_out_ports": ("PRO 800", "PRO-800", "minilogue xd SOUND", "2- minilogue xd SOUND", "USB Audio Interface MIDI Out")}

    def make_song(self):
        song = HWRecCase.make_song(self)
        song.add_track("midi", "3-MIDI")
        return song

    def test_same_model_spelled_or_numbered_twice(self):
        for example, port in (("pro800_4bar.json", "PRO 800"), ("pro800_4bar.json", "PRO-800"),
                              ("minilogue_xd_4bar.json", "minilogue xd SOUND"), ("minilogue_xd_4bar.json", "2- minilogue xd SOUND")):
            with self.subTest(port):
                out = self.cli("plan", self.spec(example, midi_out=port), expect=1)
                self.assertIn("midi_port_twins", codes(out["errors"]))


class PortDiscovery(HWRecCase):
    """Fix 1: MIDI ports are listed only by MIDI tracks without an instrument."""

    def test_wrong_port_is_caught_after_creating_the_midi_track(self):
        spec = self.spec(midi_out="PRO-800 MkII")
        plan = self.cli("plan", spec)
        self.assertIn("port_check_deferred", codes(plan["warnings"]))
        out = self.cli("setup", spec, "--approve", plan["approve_token"], expect=1)
        self.assertEqual(out["code"], "midi_port_check_failed")
        self.assertIn("PRO-800", out["errors"][0]["available"])
        with self.live.lock:
            midi = self.track(MIDI)
            self.assertEqual(midi.output_routing_type.display_name, "No Output", "nothing routed")
            self.assertFalse(any(s.has_clip for s in midi.clip_slots))

    def test_ports_read_from_an_empty_midi_track(self):
        self.at(lambda s: s.add_track("midi", "3-MIDI"))
        plan = self.cli("plan", self.spec())
        self.assertNotIn("port_check_deferred", codes(plan["warnings"]))
        out = self.cli("plan", self.spec(midi_out="PRO-800 MkII"), expect=1)
        self.assertIn("midi_port_missing", codes(out["errors"]))
        self.assertNotIn("Virtual Keys", out["errors"][0]["available"], "other tracks are not ports")

    def test_hwrec_midi_track_with_instrument(self):
        self.at(lambda s: s.add_track("midi", MIDI, [fake_lom.Device("Analog")]))
        out = self.cli("plan", self.spec(), expect=1)
        self.assertIn("midi_track_has_devices", codes(out["errors"]))


class InputDevice(HWRecCase):
    """Fix 2: the configured audio interface is checked for the running Live and confirmed by the user."""

    def test_device_changed_during_this_live_session(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        phrase = self.phrase(spec, 1)
        host.write_log(self.log_path, host.audio_block("MME/DirectX", "Microphone (Realtek(R) Audio)"))
        out = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase, expect=1)
        self.assertIn("audio_device_mismatch", codes(out["errors"]))
        self.assertNotIn("approve_token", out)

    def test_stale_confirmation_is_rejected(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        phrase = self.phrase(spec, 1)
        old = phrase[:-8] + "00000000"
        out = self.cli("record", spec, "--slot", 1, "--input-confirmed", old, expect=1)
        self.assertIn("input_confirmation_mismatch", codes(out["errors"]))
        other_input = phrase.replace("IN 1 =", "IN 2 =")
        out = self.cli("record", spec, "--slot", 1, "--input-confirmed", other_input, expect=1)
        self.assertIn("input_confirmation_mismatch", codes(out["errors"]))

    def test_companion_requires_confirmation(self):
        self.plan_and_setup(self.spec())
        out = raw_call(self.live.hwrec_port, "hwrec_preview_take", self.direct_params(phrase=False))
        self.assertIn("input_unconfirmed", codes(out["error"]["details"]["problems"]))

    def test_unset_audio_device_is_refused(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        del self.env["HWREC_AUDIO_DEVICE"]
        phrase = self.phrase(spec, 1)
        out = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase, expect=1)
        self.assertIn("audio_device_unset", codes(out["errors"]))
        self.assertNotIn("approve_token", out)
        out = raw_call(self.live.hwrec_port, "hwrec_preview_take", dict(self.direct_params(), audio_device=""))
        self.assertIn("audio_device_unset", codes(out["error"]["details"]["problems"]))
        self.assertEqual(self.events("fire"), [])


class InputDeviceOldLogOnly(HWRecCase):
    """Fix 2: an audio entry from an earlier Live run is not proof for the running Live."""
    live_writes_log = False

    def test_past_log_is_not_proof(self):
        host.write_log(self.log_path, ["RemoteScriptMessage: AbletonHWRec 0.2.0 session deadbeef listening on 127.0.0.1:9878"])
        spec = self.spec()
        self.plan_and_setup(spec)
        preview = self.preview(spec, 1)
        self.assertEqual(preview["input_check"]["log_evidence"]["status"], "unknown")
        self.assertIn("audio_device_unverified", codes(preview["warnings"]))
        self.assertTrue(preview["approve_token"], "allowed only because the user confirmed this session's phrase")


class WrongDeviceAtStart(HWRecCase):
    audio_device = ("MME/DirectX", "No Device")

    def test_refused_even_when_confirmed(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        out = self.cli("record", spec, "--slot", 1, "--input-confirmed", self.phrase(spec, 1), expect=1)
        self.assertIn("audio_device_mismatch", codes(out["errors"]))
        self.assertEqual(self.events("fire"), [])


class Tokens(HWRecCase):

    def test_setup_token_is_bound_to_state(self):
        spec = self.spec()
        plan = self.cli("plan", spec)
        wrong = self.cli("setup", spec, "--approve", "setup-0000000000000000", expect=1)
        self.assertEqual(wrong["code"], "token_mismatch")
        self.at(lambda s: s.add_track("midi", "New Idea", [fake_lom.Device("Drift")]))
        stale = self.cli("setup", spec, "--approve", plan["approve_token"], expect=1)
        self.assertEqual(stale["code"], "token_mismatch")
        self.assertEqual([t.name for t in self.song.tracks], ["Virtual Keys", "Virtual Drums", "New Idea"])
        other = self.spec(midi_channel=2)
        mismatch = self.cli("setup", other, "--approve", self.cli("plan", spec)["approve_token"], expect=1)
        self.assertEqual(mismatch["code"], "token_mismatch", "a token only approves the spec it was made for")

    def test_record_token_is_bound_to_state(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        preview = self.preview(spec, 1)

        def set_tempo(song, value):
            song.tempo = value
        self.at(lambda s: set_tempo(s, 120.0))
        stale = self.record(spec, 1, preview, expect=1)
        self.assertEqual(stale["code"], "token_mismatch")
        fresh = self.preview(spec, 1)
        self.assertNotEqual(fresh["approve_token"], preview["approve_token"])
        self.assertEqual(fresh["take_seconds"], 10.0, "tempo follows the Set")
        self.assertEqual(self.events("fire"), [])


class SetupGuards(HWRecCase):
    """Fix 3: setup never re-routes an armed or playing track."""

    def test_armed_or_playing_hwrec_tracks_are_left_alone(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        audio = self.track(AUDIO)
        with self.live.lock:
            audio.arm = True
        out = self.cli("plan", self.spec(audio_input="2"), expect=1)
        self.assertIn("own_track_armed", codes(out["errors"]))
        with self.live.lock:
            audio.arm = False
        plan = self.cli("plan", self.spec(audio_input="2"))
        with self.live.lock:
            audio.arm = True
        out = self.cli("setup", self.spec(audio_input="2"), "--approve", plan["approve_token"], expect=1)
        self.assertEqual(out["code"], "preflight_failed")
        self.assertIn("own_track_armed", codes(out["errors"]))
        with self.live.lock:
            self.assertEqual(audio.input_routing_channel.display_name, "1")
            audio.arm = False
            self.song._launch(self.track(MIDI).clip_slots[0], None)
        out = self.cli("plan", self.spec(), expect=1)
        self.assertIn("own_track_playing", codes(out["errors"]))
        with self.live.lock:
            self.song.stop_playing()


class Refusals(HWRecCase):

    def test_record_preflight(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        phrase = self.phrase(spec, 1)
        piano = self.track("Virtual Keys")
        audio = self.track(AUDIO)
        midi = self.track(MIDI)

        def change(owner, attr, value):
            def apply(song):
                old = getattr(owner(song), attr)
                setattr(owner(song), attr, value)
                return old
            return apply

        cases = [
            ("other_track_armed", lambda s: piano, "arm", True),
            ("transport_playing", lambda s: s, "is_playing", True),
            ("monitoring_not_off", lambda s: audio, "current_monitoring_state", 0),
            ("count_in_on", lambda s: s, "count_in_duration", 1),
            ("arrangement_record_on", lambda s: s, "record_mode", True),
            ("session_record_on", lambda s: s, "session_record", True),
            ("signature_mismatch", lambda s: s, "signature_numerator", 3),
            ("own_track_armed", lambda s: audio, "arm", True),
        ]
        for code, owner, attr, value in cases:
            with self.subTest(code=code):
                old = self.at(change(owner, attr, value))
                out = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase, expect=1)
                self.assertIn(code, codes(out["errors"]))
                self.assertNotIn("approve_token", out)
                self.at(change(owner, attr, old))

        with self.subTest(code="other_track_feeds_port"):
            with self.live.lock:
                feeder = self.song.add_track("midi", "Keys thru")
                feeder.output_routing_type = [rt for rt in self.song.rt_midi_out if rt.display_name == "PRO-800"][0]
                feeder.current_monitoring_state = 0
            out = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase, expect=1)
            self.assertIn("other_track_feeds_port", codes(out["errors"]))
            with self.live.lock:
                feeder.current_monitoring_state = 1
            out = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase)
            self.assertIn("other_track_same_port", codes(out["warnings"]))

        with self.subTest(code="phrase_notes_changed"):
            with self.live.lock:
                midi.clip_slots[0].clip.notes[0]["pitch"] = 58
            out = self.cli("record", spec, "--slot", 1, "--input-confirmed", phrase, expect=1)
            self.assertIn("phrase_notes_changed", codes(out["errors"]))

        with self.subTest(code="phrase_missing"):
            out = self.cli("record", spec, "--slot", 3, "--input-confirmed", phrase, expect=1)
            self.assertIn("phrase_missing", codes(out["errors"]))
        self.assertEqual(self.events("fire"), [])
        self.assertEqual(self.song.midi_log, [])

    def test_companion_binds_start_to_its_preview(self):
        """Fix 3: a client that skips hwrec.py can only start exactly what the companion previewed, unchanged."""
        self.plan_and_setup(self.spec())
        port = self.live.hwrec_port
        params = self.direct_params()
        out = raw_call(port, "hwrec_start_take", params)
        self.assertEqual(out["error"]["code"], "preview_required")

        preview_id = raw_call(port, "hwrec_preview_take", params)["result"]["preview_id"]
        changed = dict(params, record_beats=16.0, preview_id=preview_id)
        self.assertEqual(raw_call(port, "hwrec_start_take", changed)["error"]["code"], "preview_mismatch")

        preview_id = raw_call(port, "hwrec_preview_take", params)["result"]["preview_id"]
        with self.live.lock:
            self.track(MIDI).clip_slots[0].clip.notes[0]["velocity"] = 30
        out = raw_call(port, "hwrec_start_take", dict(params, preview_id=preview_id))
        self.assertEqual(out["error"]["code"], "state_changed")

        with self.live.lock:
            self.track("Virtual Keys").arm = True
        out = raw_call(port, "hwrec_preview_take", params)
        self.assertIn("other_track_armed", codes(out["error"]["details"]["problems"]))
        self.assertEqual(self.events("fire"), [])
        self.assertFalse(self.track(AUDIO).arm)

    def test_spec_errors(self):
        bad = {
            "loopback pair": {"audio_input": "3/4", "audio_channels": "stereo"},
            "loopback name": {"audio_input": "Loopback"},
            "mono pair": {"audio_input": "1/2"},
            "stereo single": {"audio_channels": "stereo"},
            "cc field": {"cc": [{"number": 74, "value": 10}]},
            "channel": {"midi_channel": 17},
            "outside phrase": {"notes": [{"pitch": 60, "start": 15.5, "duration": 1.0}]},
            "same pitch overlap": {"notes": [{"pitch": 60, "start": 0, "duration": 2}, {"pitch": 60, "start": 1, "duration": 1}]},
            "synth": {"synth": "Prophet-5"},
        }
        for label, change in bad.items():
            with self.subTest(label):
                out = self.cli("plan", self.spec(**change), expect=2)
                self.assertEqual(out["code"], "bad_spec")
                self.assertTrue(out["errors"])

    def test_port_checks(self):
        self.at(lambda s: s.add_track("midi", "3-MIDI"))
        cases = {
            "PRO-800 MkII": "midi_port_missing",
            "minilogue xd SOUND": "midi_port_other_synth",
            "USB Audio Interface MIDI Out": "midi_port_not_synth",
        }
        for port, code in cases.items():
            with self.subTest(port):
                out = self.cli("plan", self.spec(midi_out=port), expect=1)
                self.assertIn(code, codes(out["errors"]))
        out = self.cli("plan", self.spec(midi_out="USB Audio Interface MIDI Out", midi_out_via_interface=True))
        self.assertIn("midi_port_unverified", codes(out["warnings"]))
        poly = self.cli("plan", self.spec("minilogue_xd_4bar.json", notes=[
            {"pitch": p, "start": 0, "duration": 4} for p in (48, 52, 55, 60, 64)]))
        self.assertIn("polyphony", codes(poly["warnings"]))
        self.assertEqual(self.at(lambda s: len(s.tracks)), 3)


class TwinPorts(HWRecCase):
    song_kwargs = {"midi_out_ports": ("PRO-800", "2- PRO-800", "USB Audio Interface MIDI Out")}

    def test_same_name_devices_refused(self):
        spec = self.spec()
        plan = self.cli("plan", spec)
        out = self.cli("setup", spec, "--approve", plan["approve_token"], expect=1)
        self.assertEqual(out["code"], "midi_port_check_failed")
        self.assertIn("midi_port_twins", codes(out["errors"]))


class MonoOnlyInputs(HWRecCase):
    song_kwargs = {"audio_inputs": (("1", "mono"), ("2", "mono"))}

    def test_missing_stereo_pair_is_caught_before_any_clip(self):
        spec = self.spec("minilogue_xd_4bar.json")
        plan = self.cli("plan", spec)
        self.assertIn("audio_check_deferred", codes(plan["warnings"]))
        out = self.cli("setup", spec, "--approve", plan["approve_token"], expect=1)
        self.assertEqual(out["code"], "audio_input_check_failed")
        self.assertTrue(out["done"], "reports what was already created")
        audio = self.track("HWREC minilogue xd AUDIO")
        midi = self.track("HWREC minilogue xd MIDI")
        with self.live.lock:
            self.assertFalse(any(s.has_clip for s in midi.clip_slots))
            self.assertFalse(audio.arm)


class ArrangementContent(HWRecCase):

    def make_song(self):
        song = HWRecCase.make_song(self)
        song.tracks[0].arrangement_clips.append(fake_lom.ArrangementClip("verse", 0.0, 30.0))
        song.loop = True
        song.current_song_time = 6.0
        return song

    def test_take_starts_after_other_content(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        preview = self.preview(spec, 1)
        self.assertEqual((preview["start_time"], preview["start_bar"]), (32.0, 9))
        result = self.record(spec, 1, preview)
        self.assertEqual(result["phase"], "finished")
        (record_start,) = self.events("record_start")
        self.assertEqual(record_start[3], 32.0)

    def test_companion_refuses_overlap(self):
        self.plan_and_setup(self.spec())
        out = raw_call(self.live.hwrec_port, "hwrec_preview_take", self.direct_params(start_time=6.0))
        self.assertIn("arrangement_overlap", codes(out["error"]["details"]["problems"]))


class TakeFailures(HWRecCase):
    """Fix 3: failed or incomplete takes are reported as failures, with cleanup verified."""

    def prepared(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        return spec, self.preview(spec, 1)

    def assert_cleaned_up(self, result):
        self.assertFalse(result["ok"])
        self.assertEqual(result["cleanup"], {"transport_stopped": True, "audio_disarmed": True, "own_tracks_stopped": True})
        with self.live.lock:
            self.assertFalse(self.song.is_playing)
            self.assertFalse(self.track(AUDIO).arm)

    def test_launch_error_stops_and_disarms_at_once(self):
        spec, preview = self.prepared()
        self.song.fail_record_fire = True
        result = self.record(spec, 1, preview, expect=1)
        self.assertEqual((result["phase"], result["reason_code"], result["stopped_by"]), ("failed", "fire_failed", "start_failed"))
        self.assertIsNone(result["audio_clip"])
        self.assert_cleaned_up(result)
        arms = [e for e in self.song.events if e[0] == "arm" and e[1] == AUDIO]
        self.assertEqual([e[2] for e in arms], [True, False])
        self.assertEqual(self.song.midi_log, [], "nothing was played")

    def test_recording_that_never_starts_is_a_failure(self):
        spec, preview = self.prepared()
        self.song.ignore_record = True
        result = self.record(spec, 1, preview, expect=1)
        self.assertEqual((result["phase"], result["reason_code"]), ("failed", "not_started"))
        self.assertIsNone(result["audio_clip"])
        self.assertIn("録音が始まりませんでした", result["message"])
        self.assert_cleaned_up(result)


class Interrupts(HWRecCase):
    speed = 1.0

    def start_take(self):
        spec = self.spec()
        self.plan_and_setup(spec)
        preview = self.preview(spec, 1)
        phrase = preview["input_check"]["confirm_phrase"]
        proc = subprocess.Popen([sys.executable, "-B", CLI, "record", spec, "--slot", "1", "--input-confirmed", phrase,
                                 "--approve", preview["approve_token"]],
                                env=self.env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        deadline = time.time() + 10
        while not self.events("record_start"):
            self.assertLess(time.time(), deadline, "take did not start")
            time.sleep(0.05)
        return proc

    def finish(self, proc):
        stdout, _ = proc.communicate(timeout=30)
        self.assertEqual(proc.returncode, 1)
        return json.loads(stdout.decode("utf-8"))

    def test_abort_mid_take(self):
        proc = self.start_take()
        time.sleep(0.5)
        out = self.cli("abort")
        self.assertEqual(out["take"]["phase"], "aborted")
        self.assertTrue(out["take"]["cleanup_ok"])
        result = self.finish(proc)
        self.assertEqual((result["phase"], result["reason_code"]), ("aborted", "abort_requested"))
        self.assertLess(result["audio_clip"]["length"], 20.0)
        self.assertIn("未完成クリップ", result["message"])
        self.assertEqual(len(self.events("record_cut")), 1)
        with self.live.lock:
            self.assertFalse(self.song.is_playing)
            self.assertFalse(self.track(AUDIO).arm)
            self.assertIn("all_notes_off", [m["kind"] for m in self.song.midi_log])

    def test_stop_in_live_mid_take_is_not_a_finished_take(self):
        proc = self.start_take()
        time.sleep(0.5)
        with self.live.lock:
            self.song.stop_playing()
        result = self.finish(proc)
        self.assertEqual((result["phase"], result["reason_code"]), ("failed", "partial"))
        self.assertLess(result["recorded_beats"], 20.0)
        with self.live.lock:
            clip = self.track(AUDIO).clip_slots[0].clip
            self.assertNotEqual(clip.name, "Am-F-C-G arp take", "an incomplete take is not named as a take")
            self.assertFalse(self.track(AUDIO).arm)

    def test_live_disconnect_mid_take(self):
        proc = self.start_take()
        time.sleep(0.3)
        self.live.stop()
        result = self.finish(proc)
        self.assertEqual(result["code"], "take_status_unknown")
        self.assertFalse(self.song.is_playing)
        self.assertFalse(self.track(AUDIO).arm)


class CheckEnv(HWRecCase):

    def test_reads_log_and_ports(self):
        host.write_log(self.log_path, [])
        with open(self.log_path, "a", encoding="utf-8") as log:
            log.write(
                '  MidiRemoteScript 1 [Control Surface="None" Input="None" Output="None"]\n'
                '  MidiRemoteScript 2 [Control Surface="AbletonMCP" Input="None" Output="None"]\n'
                '  MidiRemoteScript 3 [Control Surface="AbletonHWRec" Input="None" Output="None"]\n'
                '  MidiOutDevice [Name="PRO 800", Track=true, Sync=false, Remote=false, MIDI Clock Sync Delay=0]\n'
                '  MidiOutDevice [Name="MIDIOUT2 (PRO 800)", Track=true, Sync=false, Remote=false, MIDI Clock Sync Delay=0]\n'
                '  MidiOutDevice [Name="minilogue xd SOUND", Track=false, Sync=false, Remote=false, MIDI Clock Sync Delay=0]\n'
                '  MidiOutDevice [Name="minilogue xd MIDI OUT", Track=true, Sync=false, Remote=false, MIDI Clock Sync Delay=0]\n')
        out = self.cli("check-env", "--no-pnp")
        self.assertTrue(out["abletonmcp"]["reachable"] and out["hwrec"]["reachable"])
        self.assertTrue(out["abletonmcp"]["version"])
        self.assertEqual(out["this_live_audio"]["status"], "match")
        self.assertEqual(out["live_log"]["control_surfaces"]["3"]["surface"], "AbletonHWRec")
        text = " ".join(out["findings"])
        self.assertNotIn("入力デバイス", text)
        self.assertNotIn("PRO-800 の MIDI 出力がありません", text, "\"PRO 800\" is the PRO-800")
        self.assertIn("minilogue xd の MIDI 出力の Track が Off", text, "the MIDI OUT jack port does not count")
        self.assertNotIn("同じ名前", text)
        self.assertEqual(out["synth_ports"]["PRO-800"], [
            {"name": "PRO 800", "track": True, "problem": None},
            {"name": "MIDIOUT2 (PRO 800)", "track": True, "problem": "midi_port_secondary"}])
        self.assertEqual([e["problem"] for e in out["synth_ports"]["minilogue xd"]], [None, "midi_port_secondary"])
        self.env["ABLETON_MCP_PORT"] = "1"
        out = self.cli("check-env", "--no-pnp")
        self.assertFalse(out["abletonmcp"]["reachable"])


if __name__ == "__main__":
    unittest.main()
