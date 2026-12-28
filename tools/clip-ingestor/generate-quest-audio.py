#!/usr/bin/env python3
"""Generate natural US/UK neural opening MP3 audio for the 3 NPC Survival Quests."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import edge_tts

ROOT_DIR = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT_DIR / "apps" / "web" / "public" / "audio" / "quests"

QUESTS = [
    {
        "id": "quest-01",
        "slug": "airport-gate-rebooking",
        "voice": "en-US-GuyNeural",
        "rate": "+5%",
        "text": "Sorry folks, boarding is closing in two minutes. What's the issue with your ticket?",
    },
    {
        "id": "quest-02",
        "slug": "coffee-order-mixup",
        "voice": "en-US-AriaNeural",
        "rate": "+6%",
        "text": "Hey! Iced latte for you right here — wait, is something off with it?",
    },
    {
        "id": "quest-03",
        "slug": "client-deadline-pushback",
        "voice": "en-GB-SoniaNeural",
        "rate": "+5%",
        "text": "Right, I've got five minutes before my board sync. Are we still on for the full demo tomorrow morning?",
    },
]


async def synthesize_quest(quest: dict[str, str]) -> dict:
    out_path = OUT_DIR / f"{quest['slug']}-opening.mp3"
    last_err: Exception | None = None

    for attempt in range(1, 4):
        try:
            communicate = edge_tts.Communicate(
                quest["text"],
                quest["voice"],
                rate=quest["rate"],
            )
            audio_bytes = bytearray()
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio":
                    audio_bytes.extend(chunk["data"])

            if len(audio_bytes) < 5000:
                raise RuntimeError(
                    f"Generated audio for {quest['slug']} is unexpectedly small ({len(audio_bytes)} bytes)"
                )

            out_path.write_bytes(bytes(audio_bytes))
            return {
                "id": quest["id"],
                "slug": quest["slug"],
                "voice": quest["voice"],
                "bytes": len(audio_bytes),
                "path": str(out_path.relative_to(ROOT_DIR)),
            }
        except Exception as err:
            last_err = err
            await asyncio.sleep(0.6 * attempt)

    raise RuntimeError(f"Failed to synthesize {quest['slug']}: {last_err}")


async def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    results = []
    for quest in QUESTS:
        results.append(await synthesize_quest(quest))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
