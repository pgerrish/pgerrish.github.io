"""Render the studio's piano sample bank from the bundled TimGM6mb soundfont.

Requires libfluidsynth, ffmpeg and Python 3 with NumPy. The sampled timbre comes
from GM bank 0, program 0. Each file holds a sustained note before key release.
"""
import ctypes as c
import ctypes.util
import subprocess
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PITCHES = range(32, 93, 4)
RATE = 32000
lib = c.CDLL(ctypes.util.find_library("fluidsynth"))

def bind(name, result, *args):
    f = getattr(lib, name)
    f.restype, f.argtypes = result, list(args)
    return f

ptr, num, integer, char = c.c_void_p, c.c_double, c.c_int, c.c_char_p
new_settings = bind("new_fluid_settings", ptr)
new_synth = bind("new_fluid_synth", ptr, ptr)
set_num = bind("fluid_settings_setnum", integer, ptr, char, num)
set_int = bind("fluid_settings_setint", integer, ptr, char, integer)
load = bind("fluid_synth_sfload", integer, ptr, char, integer)
select = bind("fluid_synth_program_select", integer, ptr, integer, integer, integer, integer)
note_on = bind("fluid_synth_noteon", integer, ptr, integer, integer, integer)
flush = bind("fluid_synth_all_sounds_off", integer, ptr, integer)
write = bind("fluid_synth_write_float", integer, ptr, integer, ptr, integer, integer, ptr, integer, integer)
free_synth = bind("delete_fluid_synth", None, ptr)
free_options = bind("delete_fluid_settings", None, ptr)
options = new_settings()
set_num(options, b"synth.sample-rate", RATE)
set_num(options, b"synth.gain", 1.0)
for setting in (b"synth.reverb.active", b"synth.chorus.active"):
    set_int(options, setting, 0)
synth = new_synth(options)
sfid = load(synth, str(ROOT / "piano/TimGM6mb.sf2").encode(), 1)
assert sfid >= 0 and select(synth, 0, sfid, 0, 0) == 0
for pitch in PITCHES:
    flush(synth, 0)
    samples = np.zeros((6 * RATE, 2), dtype=np.float32)
    note_on(synth, 0, pitch, 84)
    assert write(synth, len(samples), samples.ctypes.data, 0, 2, samples.ctypes.data, 1, 2) == 0
    mono = samples.mean(axis=1)
    mono *= 0.72 / max(float(np.abs(mono).max()), 0.001)
    mono[-1600:] *= np.linspace(1, 0, 1600)
    target = ROOT / f"piano/{pitch}.mp3"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE),
                    "-ac", "1", "-i", "pipe:0", "-codec:a", "libmp3lame",
                    "-q:a", "5", str(target)], input=mono.tobytes(), check=True)
free_synth(synth)
free_options(options)
