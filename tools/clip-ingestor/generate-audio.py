#!/usr/bin/env python3
"""Generate natural US/UK neural MP3 audio for the 8 seed clips using edge-tts.

Also captures WordBoundary timings so mock-clips.ts can align waveform highlights
and focus-loop ranges to the real generated audio files.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import edge_tts

ROOT_DIR = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT_DIR / "apps" / "web" / "public" / "audio" / "clips"

CLIPS = [
    {
        "id": "clip-01",
        "slug": "wait-what-are-you-gonna-do",
        "voice": "en-US-GuyNeural",
        "rate": "+6%",
        "text": "Wait, what are you gonna do now?",
    },
    {
        "id": "clip-02",
        "slug": "did-you-get-a-chance-to-check",
        "voice": "en-US-AriaNeural",
        "rate": "+4%",
        "text": "Did you get a chance to check?",
    },
    {
        "id": "clip-03",
        "slug": "i-would-have-called-you-earlier",
        "voice": "en-US-ChristopherNeural",
        "rate": "+10%",
        "text": "I would've called you a bit earlier.",
    },
    {
        "id": "clip-04",
        "slug": "let-me-know-if-you-want-to-grab-coffee",
        "voice": "en-US-JennyNeural",
        "rate": "+7%",
        "text": "Let me know if you wanna grab coffee.",
    },
    {
        "id": "clip-05",
        "slug": "i-kind-of-thought-youd-say-that",
        "voice": "en-GB-RyanNeural",
        "rate": "+8%",
        "text": "I kind of thought you'd say that.",
    },
    {
        "id": "clip-06",
        "slug": "its-not-as-hard-as-it-looks",
        "voice": "en-US-GuyNeural",
        "rate": "+12%",
        "text": "It's not as hard as it looks.",
    },
    {
        "id": "clip-07",
        "slug": "give-me-a-hand-with-these-bags",
        "voice": "en-GB-SoniaNeural",
        "rate": "+6%",
        "text": "Can you give me a hand right here?",
    },
    {
        "id": "clip-08",
        "slug": "dont-tell-me-you-forgot-to-save",
        "voice": "en-US-ChristopherNeural",
        "rate": "+15%",
        "text": "Don't tell me you forgot to save it.",
    },
]


async def synthesize_clip(clip: dict[str, str]) -> dict:
    out_path = OUT_DIR / f"{clip['slug']}.mp3"
    last_err: Exception | None = None

    for attempt in range(1, 4):
        try:
            communicate = edge_tts.Communicate(
                clip["text"],
                clip["voice"],
                rate=clip["rate"],
                boundary="WordBoundary",
            )

            audio_bytes = bytearray()
            words: list[dict] = []

            async for chunk in communicate.stream():
                ctype = chunk.get("type")
                if ctype == "audio":
                    audio_bytes.extend(chunk["data"])
                elif ctype == "WordBoundary":
                    offset_ms = int(chunk["offset"] // 10_000)
                    dur_ms = int(chunk["duration"] // 10_000)
                    words.append(
                        {
                            "text": chunk["text"],
                            "startMs": offset_ms,
                            "endMs": offset_ms + dur_ms,
                        }
                    )

            if len(audio_bytes) < 5000:
                raise RuntimeError(
                    f"Generated audio for {clip['slug']} is unexpectedly small ({len(audio_bytes)} bytes)"
                )

            out_path.write_bytes(bytes(audio_bytes))
            last_end_ms = words[-1]["endMs"] if words else 2500
            duration_ms = last_end_ms + 220

            return {
                "id": clip["id"],
                "slug": clip["slug"],
                "voice": clip["voice"],
                "rate": clip["rate"],
                "bytes": len(audio_bytes),
                "durationMs": duration_ms,
                "words": words,
            }
        except Exception as err:
            last_err = err
            await asyncio.sleep(0.6 * attempt)

    raise RuntimeError(f"Failed to synthesize {clip['slug']}: {last_err}")


async def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    results = []
    for clip in CLIPS:
        results.append(await synthesize_clip(clip))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
