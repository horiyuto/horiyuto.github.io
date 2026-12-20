"""Virtual Live host: runs the real AbletonMCP Remote Script and AbletonHWRec on a fake LOM.

The AbletonMCP source is read and executed in memory, so nothing (no __pycache__)
is written next to the installed script.
"""
import datetime
import os
import socket
import sys
import tempfile
import threading
import time
import types

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import fake_lom  # noqa: E402

DEFAULT_ABLETONMCP = os.path.join(os.path.expanduser("~"), "Documents", "Ableton", "User Library",
                                  "Remote Scripts", "AbletonMCP", "__init__.py")
HWREC_SCRIPT = os.path.join(ROOT, "AbletonHWRec", "__init__.py")


def load_source_module(name, path):
    with open(path, "r", encoding="utf-8") as handle:
        source = handle.read()
    module = types.ModuleType(name)
    module.__file__ = path
    exec(compile(source, path, "exec"), module.__dict__)
    return module


class App(object):
    class _View(object):
        def show_view(self, name):
            self.shown = name

    def __init__(self):
        self.view = App._View()


class CInstance(object):
    def __init__(self, song, log, log_file=None):
        self._song, self._log, self._app = song, log, App()
        self._log_file = log_file
        self._log_lock = threading.Lock()

    def song(self):
        return self._song

    def application(self):
        return self._app

    def log(self, message):
        self._log.append(message)
        if self._log_file:
            write_log(self._log_file, ["RemoteScriptMessage: " + message], self._log_lock)


def write_log(path, messages, lock=None):
    """Append lines in the format of Live's Preferences\\Log.txt."""
    stamp = datetime.datetime.now().strftime("%Y-%m-%dT%H:%M:%S.%f")
    text = "".join("%s: info: %s\n" % (stamp, m) for m in messages)
    if lock:
        with lock:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write(text)
    else:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(text)


def start_live_log(appdata, driver="ASIO", device="USB Audio Interface"):
    """Create %APPDATA%\\Ableton\\Live 12.0.0\\Preferences\\Log.txt as a starting Live would."""
    prefs = os.path.join(appdata, "Ableton", "Live 12.0.0", "Preferences")
    if not os.path.isdir(prefs):
        os.makedirs(prefs)
    path = os.path.join(prefs, "Log.txt")
    write_log(path, ["Started: Live 12.0.0 Build: virtual"] + audio_block(driver, device))
    return path


def audio_block(driver, device):
    return ["Audio In Out: Begin of UpdateAudioStateStatic", "Audio In Out: Driver Type: " + driver,
            "Audio In Out: Input Device: " + device, "Audio In Out: Output Device: " + device,
            "Audio In Out: End of UpdateAudioStateStatic"]


def template_song(speed=8.0, **kwargs):
    """A starting Set for the tests: two instrument MIDI tracks (built-in and plug-in), two returns, tempo 100."""
    song = fake_lom.FakeSong(tempo=100.0, speed=speed, **kwargs)
    song.add_track("midi", "Virtual Keys", [fake_lom.Device("Virtual Keys")])
    song.add_track("midi", "Virtual Drums", [fake_lom.Device("Virtual Drums", "PluginDevice")])
    return song


class VirtualLive(object):
    def __init__(self, song=None, mcp_port=19877, hwrec_port=19878, abletonmcp_path=None, tick_seconds=0.01, log_file=None):
        self.song = song or template_song()
        self.log_file = log_file
        self.mcp_port, self.hwrec_port = mcp_port, hwrec_port
        self.abletonmcp_path = abletonmcp_path or os.environ.get("HWREC_ABLETONMCP_SCRIPT", DEFAULT_ABLETONMCP)
        self.tick_seconds = tick_seconds
        self.lock = threading.RLock()
        self.log = []
        self.surfaces = []
        self.mcp_module = None
        self._ready = threading.Event()
        self._running = False
        self._error = None
        self._thread = None
        self._safety_path = None

    def start(self):
        self._running = True
        self._thread = threading.Thread(target=self._run, name="virtual-live-main")
        self._thread.daemon = True
        self._thread.start()
        if not self._ready.wait(10):
            raise RuntimeError("virtual Live did not start")
        if self._error:
            raise self._error
        for port in (self.mcp_port, self.hwrec_port):
            deadline = time.time() + 5
            while True:
                try:
                    socket.create_connection(("127.0.0.1", port), timeout=0.5).close()
                    break
                except OSError:
                    if time.time() > deadline:
                        raise RuntimeError("port %d is not listening" % port)
                    time.sleep(0.05)
        return self

    def _run(self):
        try:
            if not os.environ.get("ABLETON_MCP_SAFETY_CONFIG"):
                # Defaults (delete disallowed) without reading the user's ~/.config/ableton-mcp/safety.json.
                handle, path = tempfile.mkstemp(prefix="hwrec-safety-", suffix=".json")
                with os.fdopen(handle, "w") as out:
                    out.write("{}")
                self._safety_path = path
                os.environ["ABLETON_MCP_SAFETY_CONFIG"] = path
            c_instance = CInstance(self.song, self.log, self.log_file)
            self.mcp_module = load_source_module("AbletonMCP_live_copy", self.abletonmcp_path)
            self.mcp_module.DEFAULT_PORT = self.mcp_port
            os.environ["ABLETON_HWREC_PORT"] = str(self.hwrec_port)
            hwrec_module = load_source_module("AbletonHWRec_under_test", HWREC_SCRIPT)
            self.surfaces = [self.mcp_module.create_instance(c_instance), hwrec_module.create_instance(c_instance)]
        except Exception as error:
            self._error = error
            self._ready.set()
            return
        self._ready.set()
        last = time.time()
        while self._running:
            now = time.time()
            with self.lock:
                self.song.tick(now - last)
                for surface in self.surfaces:
                    surface.update_display()
            last = now
            time.sleep(self.tick_seconds)
        with self.lock:
            for surface in self.surfaces:
                try:
                    surface.disconnect()
                except Exception as error:
                    self.log.append("disconnect error: %s" % error)

    def stop(self):
        self._running = False
        if self._thread is not None:
            self._thread.join(5)
        if self._safety_path:
            if os.environ.get("ABLETON_MCP_SAFETY_CONFIG") == self._safety_path:
                del os.environ["ABLETON_MCP_SAFETY_CONFIG"]
            try:
                os.remove(self._safety_path)
            except OSError:
                pass
            self._safety_path = None


if __name__ == "__main__":
    live = VirtualLive().start()
    print("virtual Live running: AbletonMCP on %d, AbletonHWRec on %d (Ctrl+C to stop)" % (live.mcp_port, live.hwrec_port))
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        live.stop()
