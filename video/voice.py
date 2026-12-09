"""Narration: one edge-tts clip per caption line, then a timeline for Remotion.

    python video/voice.py

Writes video/public/voice/<video>-<n>.mp3 and video/src/timeline.json, with
each line's start and length in seconds, so captions match the voice exactly.
"""
import asyncio
import json
import pathlib
import subprocess

import edge_tts

ROOT = pathlib.Path(__file__).parent
VOICE = "en-US-AvaNeural"
RATE = "-5%"
GAP = 0.35        # between lines in a beat
BEAT_GAP = 0.9    # between beats
LEAD = 0.6        # silence before the first line
TARGET = {"youtube": (155, 165), "x": (28, 32)}


def duration(path: pathlib.Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())


async def main() -> None:
    script = json.loads((ROOT / "src/script.json").read_text(encoding="utf-8"))
    out_dir = ROOT / "public/voice"
    out_dir.mkdir(parents=True, exist_ok=True)
    timeline = {}
    for video, beats in script.items():
        n = 0
        lines = []
        for b, beat in enumerate(beats):
            for line in beat["lines"]:
                say = line["say"] if isinstance(line, dict) else line
                show = line["show"] if isinstance(line, dict) else line
                path = out_dir / f"{video}-{n:02d}.mp3"
                if not path.exists():
                    await edge_tts.Communicate(say, VOICE, rate=RATE).save(str(path))
                lines.append({"beat": b, "file": f"voice/{path.name}", "text": show, "len": round(duration(path), 3)})
                n += 1
        # Lay lines out; stretch the gaps between beats to land in the target length.
        speech = sum(l["len"] for l in lines)
        inner = GAP * sum(1 for i in range(1, len(lines)) if lines[i]["beat"] == lines[i - 1]["beat"])
        beats_n = len(beats)
        lo, hi = TARGET[video]
        tail = 2.5 if video == "youtube" else 1.6
        base = LEAD + speech + inner + tail
        beat_gap = max(BEAT_GAP, ((lo + hi) / 2 - base) / max(1, beats_n - 1))
        t = LEAD
        for i, l in enumerate(lines):
            if i:
                t += GAP if l["beat"] == lines[i - 1]["beat"] else beat_gap
            l["start"] = round(t, 3)
            t += l["len"]
        total = round(t + tail, 2)
        timeline[video] = {"total": total, "beatGap": round(beat_gap, 2), "lines": lines}
        print(video, "speech", round(speech, 1), "total", total, "beat gap", round(beat_gap, 2))
    (ROOT / "src/timeline.json").write_text(json.dumps(timeline, indent=1), encoding="utf-8")


asyncio.run(main())
