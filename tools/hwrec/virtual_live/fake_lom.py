"""A small simulated Live Object Model for end-to-end tests (no audio, no MIDI hardware).

It models what AbletonMCP and AbletonHWRec touch: tracks, clip slots, clips,
routing types/channels with category/layout, arm/monitoring, transport, bar-quantized
launches, fixed-length Session recording (which, like Live, switches to looped
playback when the length is reached), and notes sent to MIDI output ports.
"""
import math

import Live

CAT = Live.Track.RoutingTypeCategory
LAYOUT = Live.Track.RoutingChannelLayout
MIDI_CHANNELS = ["Ch. %d" % i for i in range(1, 17)]


class RoutingChannel(object):
    def __init__(self, display_name, layout, identifier):
        self.display_name, self.layout, self.identifier = display_name, layout, identifier

    def __eq__(self, other):
        return isinstance(other, RoutingChannel) and other.identifier == self.identifier

    def __ne__(self, other):
        return not self.__eq__(other)

    def __hash__(self):
        return hash(self.identifier)


class RoutingType(object):
    def __init__(self, display_name, category, identifier, channels):
        self.display_name, self.category, self.identifier = display_name, category, identifier
        self.channels = list(channels)

    def __eq__(self, other):
        return isinstance(other, RoutingType) and other.identifier == self.identifier

    def __ne__(self, other):
        return not self.__eq__(other)

    def __hash__(self):
        return hash(self.identifier)


NO_CHANNEL = RoutingChannel("", None, "none")


class Param(object):
    def __init__(self, value=0.85, lo=0.0, hi=1.0):
        self.value, self.min, self.max = value, lo, hi

    def str_for_value(self, value):
        return "%.1f dB" % (40.0 * math.log10(max(value, 1e-6)))


class Mixer(object):
    def __init__(self):
        self.volume = Param()
        self.panning = Param(0.0, -1.0, 1.0)
        self.sends = []


class Device(object):
    def __init__(self, name, class_name="InstrumentGroupDevice"):
        self.name, self.class_name = name, class_name
        self.type = 1
        self.can_have_chains = False
        self.can_have_drum_pads = False
        self.parameters = []


class Scene(object):
    def __init__(self, index):
        self.name = ""
        self.index = index


class Note(object):
    def __init__(self, data):
        self.__dict__.update(data)


class FakeClip(object):
    def __init__(self, slot, kind, length, name):
        self._slot = slot
        self.is_midi_clip = kind == "midi"
        self.is_audio_clip = kind == "audio"
        self.length = float(length)
        self.name = name
        self.looping = True
        self.launch_quantization = 0
        self.color = 0
        self.start_time = 0.0
        self.end_time = float(length)
        self.is_recording = False
        self.muted = False
        self.file_path = None
        self.notes = []

    @property
    def is_playing(self):
        track = self._slot.track
        return track._playing is self._slot

    @property
    def is_triggered(self):
        pending = self._slot.track._pending
        return pending is not None and pending["slot"] is self._slot

    def add_new_notes(self, specs):
        for spec in specs:
            self.notes.append({"pitch": spec.pitch, "start_time": spec.start_time, "duration": spec.duration,
                               "velocity": spec.velocity, "mute": spec.mute})

    def get_notes_extended(self, from_pitch, pitch_span, from_time, time_span):
        return [Note(n) for n in self.notes
                if from_pitch <= n["pitch"] < from_pitch + pitch_span and from_time <= n["start_time"] < from_time + time_span]


class ArrangementClip(object):
    def __init__(self, name, start, end):
        self.name, self.start_time, self.end_time = name, float(start), float(end)
        self.length = self.end_time - self.start_time
        self.color = 0
        self.is_midi_clip = True
        self.is_audio_clip = False
        self.is_playing = False


class FakeSlot(object):
    def __init__(self, track, index):
        self.track, self.index = track, index
        self.clip = None
        self.has_stop_button = True

    @property
    def has_clip(self):
        return self.clip is not None

    @property
    def is_triggered(self):
        pending = self.track._pending
        return pending is not None and pending["slot"] is self

    @property
    def is_playing(self):
        return self.track._playing is self

    @property
    def is_recording(self):
        return self.track._playing is self and self.track._rec is not None

    def create_clip(self, length):
        if self.track.kind != "midi":
            raise RuntimeError("create_clip only works on MIDI tracks")
        if self.clip is not None:
            raise RuntimeError("slot not empty")
        if length <= 0:
            raise RuntimeError("length must be > 0")
        self.clip = FakeClip(self, "midi", length, "")

    def delete_clip(self):
        self.clip = None

    def fire(self, record_length=None, launch_quantization=None):
        self.track.song._launch(self, record_length)

    def stop(self):
        self.track.stop_all_clips(True)


class FakeTrack(object):
    def __init__(self, song, kind, name, devices=()):
        self.song, self.kind = song, kind
        self._name = name
        self.devices = list(devices)
        self.mute = False
        self.solo = False
        self.is_frozen = False
        self._arm = False
        self.current_monitoring_state = 1
        self.clip_slots = [FakeSlot(self, i) for i in range(len(song.scenes))] if kind in ("midi", "audio", "group") else []
        self.arrangement_clips = []
        self.mixer_device = Mixer()
        self.output_meter_left = self.output_meter_right = self.output_meter_level = 0.0
        self.input_meter_level = 0.0
        self._playing = None
        self._clip_start = None
        self._pending = None
        self._rec = None
        if kind == "midi":
            self._input_type = song.rt_all_ins
            self._output_type = song.rt_master if self.devices else song.rt_no_output
        elif kind == "audio":
            self._input_type = song.rt_ext_in
            self._output_type = song.rt_master
        else:
            self._input_type = None
            self._output_type = song.rt_master
        self._input_channel = self._first_channel(self._input_type)
        self._output_channel = self._first_channel(self._output_type)

    @staticmethod
    def _first_channel(routing_type):
        return routing_type.channels[0] if routing_type is not None and routing_type.channels else NO_CHANNEL

    name = property(lambda self: self._name)

    @name.setter
    def name(self, value):
        self._name = str(value)

    has_midi_input = property(lambda self: self.kind == "midi")
    has_audio_input = property(lambda self: self.kind == "audio")
    # As in Live: a MIDI track with an instrument outputs audio; without one it outputs MIDI.
    has_audio_output = property(lambda self: self.kind != "midi" or bool(self.devices))
    has_midi_output = property(lambda self: self.kind == "midi" and not self.devices)
    is_foldable = property(lambda self: self.kind == "group")
    can_be_armed = property(lambda self: self.kind in ("midi", "audio"))

    @property
    def arm(self):
        if not self.can_be_armed:
            raise RuntimeError("Master and Return Tracks have no 'Arm' state!")
        return self._arm

    @arm.setter
    def arm(self, value):
        if not self.can_be_armed:
            raise RuntimeError("Master and Return Tracks have no 'Arm' state!")
        self._arm = bool(value)
        self.song.events.append(("arm", self.name, bool(value), self.song.current_song_time))

    @property
    def playing_slot_index(self):
        return self._playing.index if self._playing is not None else -1

    @property
    def fired_slot_index(self):
        if self._pending is None:
            return -1
        return self._pending["slot"].index if self._pending["slot"] is not None else -2

    @property
    def available_input_routing_types(self):
        if self.kind == "midi":
            return list(self.song.rt_midi_in)
        if self.kind == "audio":
            return list(self.song.rt_audio_in)
        raise RuntimeError("track has no input routing")

    @property
    def available_output_routing_types(self):
        song = self.song
        if self.kind == "midi" and not self.devices:
            targets = [RoutingType(t.name, CAT.track, "track:%d" % id(t), [RoutingChannel("Track In", LAYOUT.midi, "track_in:%d" % id(t))])
                       for t in song.tracks if t is not self and t.kind == "midi" and t.devices]
            return [song.rt_no_output] + list(song.rt_midi_out) + targets
        return [song.rt_master, song.rt_sends_only, song.rt_ext_out]

    @property
    def available_input_routing_channels(self):
        if self._input_type is None:
            raise RuntimeError("track has no input routing")
        return list(self._input_type.channels)

    @property
    def available_output_routing_channels(self):
        return list(self._output_type.channels)

    @property
    def input_routing_type(self):
        if self._input_type is None:
            raise RuntimeError("track has no input routing")
        return self._input_type

    @input_routing_type.setter
    def input_routing_type(self, value):
        if value not in self.available_input_routing_types:
            raise RuntimeError("invalid input routing type")
        self._input_type = value
        self._input_channel = self._first_channel(value)

    @property
    def input_routing_channel(self):
        if self._input_type is None:
            raise RuntimeError("track has no input routing")
        return self._input_channel

    @input_routing_channel.setter
    def input_routing_channel(self, value):
        if value not in self.available_input_routing_channels:
            raise RuntimeError("invalid input routing channel")
        self._input_channel = value

    @property
    def output_routing_type(self):
        return self._output_type

    @output_routing_type.setter
    def output_routing_type(self, value):
        if value not in self.available_output_routing_types:
            raise RuntimeError("invalid output routing type")
        self._output_type = value
        self._output_channel = self._first_channel(value)

    @property
    def output_routing_channel(self):
        return self._output_channel

    @output_routing_channel.setter
    def output_routing_channel(self, value):
        if value not in self.available_output_routing_channels:
            raise RuntimeError("invalid output routing channel")
        self._output_channel = value

    def stop_all_clips(self, quantized=True):
        song = self.song
        if quantized and song.is_playing:
            self._pending = {"slot": None, "time": song._next_bar(), "record": None}
        else:
            song._stop_track(self, song.current_song_time)


class FakeSong(object):
    def __init__(self, tempo=100.0, scene_count=8, speed=8.0,
                 midi_out_ports=("PRO-800", "minilogue xd SOUND", "USB Audio Interface MIDI Out", "Microsoft GS Wavetable Synth"),
                 midi_in_ports=("PRO-800", "minilogue xd KBD/KNOB", "USB Audio Interface MIDI In"),
                 audio_inputs=(("1", "mono"), ("2", "mono"), ("1/2", "stereo"), ("3", "mono"), ("4", "mono"), ("3/4", "stereo")),
                 wiring=None, receive_channels=None):
        self.speed = speed
        # Fault injection for tests: fire(record_length=...) raises, or an armed empty slot never records.
        self.fail_record_fire = False
        self.ignore_record = False
        # Which MIDI output port's synth is patched into which Ext. In channel names.
        self.wiring = dict(wiring or {"PRO-800": ["1"]})
        # MIDI channel each synth listens on (port -> 1..16); unlisted ports hear every channel.
        self.receive_channels = dict(receive_channels or {})
        self.tempo = float(tempo)
        self.signature_numerator = 4
        self.signature_denominator = 4
        self.is_playing = False
        self.is_counting_in = False
        self.current_song_time = 0.0
        self.loop = False
        self.loop_start = 0.0
        self.loop_length = 16.0
        self.record_mode = False
        self.session_record = False
        self.count_in_duration = 0
        self.clip_trigger_quantization = 4
        self.metronome = False
        self.exclusive_arm = True
        self.overdub = False
        self.arrangement_overdub = False
        self.file_path = ""
        self.root_note = 0
        self.scale_name = "Major"
        self.name = ""
        self.groove_amount = 1.0
        self.swing_amount = 0.0
        self.scale_mode = False
        self.cue_points = []
        self.scenes = [Scene(i) for i in range(scene_count)]
        self.events = []
        self.midi_log = []
        self._build_routing(midi_out_ports, midi_in_ports, audio_inputs)
        self.tracks = []
        self.return_tracks = [FakeTrack(self, "return", "A-Reverb"), FakeTrack(self, "return", "B-Delay")]
        self.master_track = FakeTrack(self, "master", "Master")

    def _build_routing(self, outs, ins, audio_inputs):
        def midi_channels(prefix, with_all):
            names = (["All Channels"] if with_all else []) + MIDI_CHANNELS
            return [RoutingChannel(n, LAYOUT.midi, prefix + ":" + n) for n in names]

        self.rt_no_input = RoutingType("No Input", CAT.none, "no_input", [])
        self.rt_all_ins = RoutingType("All Ins", CAT.external, "all_ins", midi_channels("all_ins", True))
        self.rt_midi_in = [self.rt_all_ins] + [RoutingType(p, CAT.external, "in:" + p, midi_channels("in:" + p, True)) for p in ins] + [
            RoutingType("Computer Keyboard", CAT.external, "keyboard", midi_channels("keyboard", True)), self.rt_no_input]
        self.rt_no_output = RoutingType("No Output", CAT.none, "no_output", [])
        self.rt_master = RoutingType("Master", CAT.master, "master", [RoutingChannel("Track In", LAYOUT.stereo, "master:track_in")])
        self.rt_midi_out = [RoutingType(p, CAT.external, "out:" + p, midi_channels("out:" + p, False)) for p in outs]
        self.rt_ext_in = RoutingType("Ext. In", CAT.external, "ext_in",
                                     [RoutingChannel(n, getattr(LAYOUT, layout), "ext_in:" + n) for n, layout in audio_inputs])
        self.rt_resampling = RoutingType("Resampling", CAT.rebounce, "resampling", [RoutingChannel("Post Mixer", LAYOUT.stereo, "resampling:post")])
        self.rt_audio_in = [self.rt_ext_in, self.rt_resampling, self.rt_no_input]
        self.rt_ext_out = RoutingType("Ext. Out", CAT.external, "ext_out", [RoutingChannel("1/2", LAYOUT.stereo, "ext_out:1/2")])
        self.rt_sends_only = RoutingType("Sends Only", CAT.none, "sends_only", [])

    # ------------------------------------------------------------- Live API
    @property
    def song_length(self):
        ends = [c.end_time for t in self.tracks for c in t.arrangement_clips]
        return max(ends + [0.0]) + 16.0

    def begin_undo_step(self):
        pass

    def end_undo_step(self):
        pass

    def add_track(self, kind, name, devices=(), index=-1):
        track = FakeTrack(self, kind, name, devices)
        if index == -1:
            self.tracks.append(track)
        else:
            self.tracks.insert(index, track)
        return track

    def create_midi_track(self, index=-1):
        self.add_track("midi", "%d-MIDI" % (len(self.tracks) + 1), index=index)
        self.events.append(("create_track", "midi"))

    def create_audio_track(self, index=-1):
        self.add_track("audio", "%d-Audio" % (len(self.tracks) + 1), index=index)
        self.events.append(("create_track", "audio"))

    def start_playing(self):
        if not self.is_playing:
            self.is_playing = True
            self.events.append(("transport_start", self.current_song_time))

    def stop_playing(self):
        for track in self.tracks:
            self._stop_track(track, self.current_song_time)
        if self.is_playing:
            self.is_playing = False
            self.events.append(("transport_stop", self.current_song_time))

    def stop_all_clips(self, quantized=True):
        for track in self.tracks:
            track.stop_all_clips(quantized)

    # --------------------------------------------------------------- engine
    def _bar(self):
        return self.signature_numerator * 4.0 / self.signature_denominator

    def _next_bar(self):
        bar = self._bar()
        return math.ceil(self.current_song_time / bar - 1e-9) * bar

    def _launch(self, slot, record_length):
        track = slot.track
        if record_length is not None and self.fail_record_fire:
            raise TypeError("fire() got an unexpected keyword argument 'record_length'")
        if not self.is_playing:
            self.start_playing()
            when = self.current_song_time
        else:
            when = self._next_bar()
        if slot.clip is None:
            if track.can_be_armed and track._arm and not self.ignore_record:
                track._pending = {"slot": slot, "time": when, "record": float(record_length) if record_length else 1e9}
            else:
                track._pending = {"slot": None, "time": when, "record": None}
        else:
            track._pending = {"slot": slot, "time": when, "record": None}
        self.events.append(("fire", track.name, slot.index, when, record_length))

    def tick(self, seconds):
        if not self.is_playing:
            return
        start = self.current_song_time
        end = start + seconds * self.tempo / 60.0 * self.speed
        for track in list(self.tracks):
            pending = track._pending
            if pending is not None and pending["time"] <= end:
                when = pending["time"]
                self._advance(track, start, when)
                track._pending = None
                self._stop_track(track, when)
                slot = pending["slot"]
                if slot is not None and pending["record"] is not None:
                    slot.clip = FakeClip(slot, "audio", 0.0, "%d %s" % (slot.index + 1, track.name))
                    slot.clip.is_recording = True
                    slot.clip.file_path = "C:/virtual/Samples/Recorded/take-%d.wav" % len(self.events)
                    track._playing, track._clip_start = slot, when
                    track._rec = {"start": when, "end": when + pending["record"],
                                  "input": (track._input_type.display_name, track._input_channel.display_name,
                                            str(track._input_channel.layout)),
                                  "monitoring": track.current_monitoring_state}
                    self.events.append(("record_start", track.name, slot.index, when))
                elif slot is not None:
                    track._playing, track._clip_start = slot, when
                    self.events.append(("clip_start", track.name, slot.index, when))
                self._advance(track, when, end)
            else:
                self._advance(track, start, end)
        self.current_song_time = end

    def _advance(self, track, a, b):
        slot = track._playing
        if slot is None or b <= a:
            return
        clip = slot.clip
        if track._rec is not None:
            rec = track._rec
            if b >= rec["end"]:
                self._finish_recording(track, rec["end"], complete=True)
                track._playing, track._clip_start = slot, rec["end"]
                slot.clip.looping = True
                self.events.append(("clip_start", track.name, slot.index, rec["end"]))
            else:
                clip.length = b - rec["start"]
            return
        if not clip.is_midi_clip:
            return
        length = clip.length
        first = int(math.floor((a - track._clip_start) / length)) if clip.looping else 0
        last = int(math.floor((b - track._clip_start) / length)) if clip.looping else 0
        for k in range(max(first, 0), last + 1):
            base = track._clip_start + k * length
            for note in clip.notes:
                on = base + note["start_time"]
                off = min(on + note["duration"], base + length)
                if a <= on < b:
                    self._send(track, "on", note, on)
                if a < off <= b:
                    self._send(track, "off", note, off)
        if not clip.looping and b >= track._clip_start + length:
            track._playing = None
            self.events.append(("clip_end", track.name, slot.index, track._clip_start + length))

    def _send(self, track, kind, note, when):
        out = track._output_type
        if out is None or out.category != CAT.external:
            return
        channel = track._output_channel.display_name
        number = int(channel.split()[-1]) if channel.startswith("Ch.") else None
        self.midi_log.append({"port": out.display_name, "channel": number, "kind": kind, "pitch": note["pitch"],
                              "velocity": note["velocity"], "time": when, "track": track.name})

    def _finish_recording(self, track, when, complete):
        rec = track._rec
        clip = track._playing.clip
        clip.length = when - rec["start"]
        clip.end_time = clip.length
        clip.is_recording = False
        channel = rec["input"][1] if rec["input"][0] == "Ext. In" else None
        heard = [m for m in self.midi_log if m["kind"] == "on" and rec["start"] <= m["time"] < when
                 and channel in self.wiring.get(m["port"], ())
                 and self.receive_channels.get(m["port"], m["channel"]) == m["channel"]]
        self.events.append(("record_end" if complete else "record_cut", track.name, track._playing.index, when,
                            {"input": rec["input"], "monitoring": rec["monitoring"], "length": clip.length,
                             "notes_heard": [(m["port"], m["channel"], m["pitch"], m["time"]) for m in heard]}))
        track._rec = None

    def _stop_track(self, track, when):
        if track._playing is not None:
            slot = track._playing
            if track._rec is not None:
                self._finish_recording(track, when, complete=False)
            elif slot.clip is not None and slot.clip.is_midi_clip:
                out = track._output_type
                if out is not None and out.category == CAT.external:
                    self.midi_log.append({"port": out.display_name, "channel": None, "kind": "all_notes_off",
                                          "pitch": None, "velocity": 0, "time": when, "track": track.name})
            self.events.append(("clip_stop", track.name, slot.index, when))
            track._playing = None
        if track._pending is not None and track._pending["slot"] is None:
            track._pending = None
