"""Stand-in for Live's _Framework.ControlSurface used by the virtual Live host."""


class ControlSurface(object):
    def __init__(self, c_instance):
        self._c_instance = c_instance

    def song(self):
        return self._c_instance.song()

    def application(self):
        return self._c_instance.application()

    def log_message(self, *parts):
        self._c_instance.log(" ".join(str(p) for p in parts))

    def show_message(self, message):
        self._c_instance.log("[show] " + str(message))

    def update_display(self):
        pass

    def disconnect(self):
        pass
