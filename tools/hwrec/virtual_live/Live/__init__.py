"""Minimal stand-in for Live's Python module, enough for AbletonMCP and AbletonHWRec."""


class _Enum(object):
    def __init__(self, typename, name, value):
        self.typename, self.name, self.value = typename, name, value

    def __int__(self):
        return self.value

    __index__ = __int__

    def __eq__(self, other):
        if isinstance(other, _Enum):
            return self.typename == other.typename and self.value == other.value
        if isinstance(other, int) and not isinstance(other, bool):
            return self.value == other
        return False

    def __ne__(self, other):
        return not self.__eq__(other)

    def __hash__(self):
        return hash((self.typename, self.value))

    def __str__(self):
        return self.name

    def __repr__(self):
        return "Live.%s.%s" % (self.typename, self.name)


def _enum(typename, names):
    namespace = type(typename, (object,), {})
    for value, name in enumerate(names):
        setattr(namespace, name, _Enum(typename, name, value))
    return namespace


class Clip(object):
    class MidiNoteSpecification(object):
        def __init__(self, pitch, start_time, duration, velocity=100.0, mute=False,
                     probability=1.0, velocity_deviation=0.0, release_velocity=64.0):
            self.pitch = int(pitch)
            self.start_time = float(start_time)
            self.duration = float(duration)
            self.velocity = float(velocity)
            self.mute = bool(mute)
            self.probability = float(probability)
            self.velocity_deviation = float(velocity_deviation)
            self.release_velocity = float(release_velocity)


class Song(object):
    Quantization = _enum("Quantization", [
        "q_no_q", "q_8_bars", "q_4_bars", "q_2_bars", "q_bar", "q_half", "q_half_triplet",
        "q_quarter", "q_quarter_triplet", "q_eight", "q_eight_triplet", "q_sixtenth",
        "q_sixtenth_triplet", "q_thirtytwoth"])


class Track(object):
    RoutingTypeCategory = _enum("RoutingTypeCategory", [
        "external", "rebounce", "parent_group_track", "track", "master", "none", "invalid"])
    RoutingChannelLayout = _enum("RoutingChannelLayout", ["mono", "stereo", "midi"])

    class Track(object):
        monitoring_states = _enum("monitoring_states", ["IN", "AUTO", "OFF"])
