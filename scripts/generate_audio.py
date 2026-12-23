#!/usr/bin/env python3
"""Generate per-segment MP3 narration for the starter library with edge-tts.

Usage:
    python scripts/generate_audio.py            # skip existing files
    python scripts/generate_audio.py --force    # regenerate everything
    python scripts/generate_audio.py --only en  # one language
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

try:
    import edge_tts
except ImportError:  # pragma: no cover
    print("edge-tts is required: pip install edge-tts", file=sys.stderr)
    raise

ROOT = Path(__file__).resolve().parent.parent
LIBRARY = ROOT / "src" / "data" / "library.json"
VOICES = ROOT / "src" / "data" / "voices.json"
OUT = ROOT / "public" / "audio"


async def synth(lesson_id: str, index: int, text: str, voice: str, out: Path, force: bool, sem: asyncio.Semaphore) -> tuple[bool, str]:
    if out.exists() and out.stat().st_size > 1500 and not force:
        return True, "skip"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp.mp3")
    last_error = ""
    for attempt in range(3):
        async with sem:
            try:
                communicate = edge_tts.Communicate(text, voice, rate="+0%")
                await communicate.save(str(tmp))
                if tmp.exists() and tmp.stat().st_size > 500:
                    tmp.replace(out)
                    await asyncio.sleep(0.08)
                    return True, "ok"
                last_error = "empty audio"
            except Exception as error:  # noqa: BLE001
                last_error = str(error)
                if tmp.exists():
                    tmp.unlink(missing_ok=True)
        await asyncio.sleep(1.5 * (attempt + 1))
    return False, last_error


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--only", default="")
    parser.add_argument("--concurrency", type=int, default=3)
    args = parser.parse_args()

    lessons = json.loads(LIBRARY.read_text(encoding="utf-8"))
    voices = json.loads(VOICES.read_text(encoding="utf-8"))
    if args.only:
        lessons = [lesson for lesson in lessons if lesson["language"] == args.only]
    jobs = []
    for lesson in lessons:
        cast = voices.get(lesson["accentId"])
        if not cast:
            print(f"! No voice mapping for accent {lesson['accentId']} ({lesson['id']})")
            continue
        for index, segment in enumerate(lesson["segments"]):
            voice = cast["voiceB"] if segment.get("speaker") == "B" else cast["voiceA"]
            out = OUT / lesson["id"] / f"{index}.mp3"
            jobs.append((lesson["id"], index, segment["text"], voice, out))

    print(f"Generating {len(jobs)} clips across {len(lessons)} lessons with concurrency {args.concurrency}…")
    sem = asyncio.Semaphore(max(1, args.concurrency))
    results = await asyncio.gather(*(synth(a, b, c, d, e, args.force, sem) for a, b, c, d, e in jobs))
    ok = sum(1 for success, _ in results if success)
    skipped = sum(1 for success, status in results if success and status == "skip")
    failed = [(jobs[i], status) for i, (success, status) in enumerate(results) if not success]
    print(f"Done: {ok}/{len(jobs)} ready ({skipped} skipped), {len(failed)} failed")
    for (lesson_id, index, text, _voice, _out), status in failed[:12]:
        print(f"  ✗ {lesson_id}/{index}.mp3: {status}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
