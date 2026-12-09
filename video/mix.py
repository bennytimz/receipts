"""Joins the rendered segments and adds narration and music.

    python video/mix.py youtube|x

Voice lines are placed at their timeline starts and normalised to about
-16 LUFS; a soft synthesised pad (no third-party music) sits near -28 LUFS.
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).parent
video = sys.argv[1]
t = json.loads((ROOT / "src/timeline.json").read_text(encoding="utf-8"))[video]
total = t["total"]
seg = sorted((ROOT / "out/segments").glob(f"{'yt' if video == 'youtube' else 'x'}-*.mp4"), key=lambda p: int(p.stem.split("-")[1]))
tmp = ROOT / "out/tmp"
tmp.mkdir(exist_ok=True)
run = lambda *a: subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)

# 1. Picture: concatenate segments without re-encoding.
lst = tmp / f"{video}.txt"
lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in seg))
run("-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(tmp / f"{video}-picture.mp4"))

# 2. Voice: every line delayed to its start, mixed, then normalised.
ins, chains = [], []
for i, l in enumerate(t["lines"]):
    ins += ["-i", str(ROOT / "public" / l["file"])]
    ms = int(l["start"] * 1000)
    chains.append(f"[{i}]aresample=48000,adelay={ms}|{ms}[v{i}]")
mix = "".join(f"[v{i}]" for i in range(len(t["lines"])))
fc = ";".join(chains) + f";{mix}amix=inputs={len(t['lines'])}:normalize=0,apad,atrim=0:{total}[out]"
run(*ins, "-filter_complex", fc, "-map", "[out]", "-ac", "2", str(tmp / f"{video}-voice-raw.wav"))
run("-i", str(tmp / f"{video}-voice-raw.wav"), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", str(tmp / f"{video}-voice.wav"))

# 3. Music: a slow A-minor pad (sine partials, gentle tremolo), faded, at -28 LUFS.
notes = [110.0, 130.81, 164.81, 196.0, 220.0, 261.63]
expr = "+".join(f"{0.16 / (k + 1):.3f}*sin(2*PI*{f}*t)*(0.75+0.25*sin(2*PI*{0.07 + 0.03 * k:.2f}*t))" for k, f in enumerate(notes))
run("-f", "lavfi", "-i", f"aevalsrc='{expr}':s=48000:d={total}",
    "-af", f"lowpass=f=1400,afade=t=in:d=2.5,afade=t=out:st={total - 3.5}:d=3.5,aecho=0.8:0.6:180:0.25",
    "-ac", "2", str(tmp / f"{video}-music-raw.wav"))
run("-i", str(tmp / f"{video}-music-raw.wav"), "-af", "loudnorm=I=-28:TP=-6:LRA=7", "-ar", "48000", str(tmp / f"{video}-music.wav"))

# 4. Together: voice over music (mixed without auto gain), AAC.
name = "receipts-youtube.mp4" if video == "youtube" else "receipts-x-30s.mp4"
run("-i", str(tmp / f"{video}-picture.mp4"), "-i", str(tmp / f"{video}-voice.wav"), "-i", str(tmp / f"{video}-music.wav"),
    "-filter_complex", "[1][2]amix=inputs=2:normalize=0:duration=first[a]",
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest",
    str(ROOT / "out" / name))
print("wrote", name)
