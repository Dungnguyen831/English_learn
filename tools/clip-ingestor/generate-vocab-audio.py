#!/usr/bin/env python3
"""Generate natural US/UK neural MP3 audio for all 32 vocab chunks and their examples.

Outputs 64 files into apps/web/public/audio/vocab/:
  - <slug>-chunk.mp3
  - <slug>-ex.mp3
"""

from __future__ import annotations

import asyncio
import json
import re
from pathlib import Path

import edge_tts

ROOT_DIR = Path(__file__).resolve().parents[2]
VOCAB_TS = ROOT_DIR / "packages" / "db" / "src" / "seed" / "mock-vocab.ts"
OUT_DIR = ROOT_DIR / "apps" / "web" / "public" / "audio" / "vocab"

VOICE_BY_ACCENT = {
    "US": ["en-US-GuyNeural", "en-US-AriaNeural"],
    "UK": ["en-GB-RyanNeural", "en-GB-SoniaNeural"],
}


def parse_vocab_entries() -> list[dict[str, str]]:
    text = VOCAB_TS.read_text(encoding="utf-8")
    blocks = re.findall(r"\{[^{}]*?id:\s*\"vocab-\d+\"[^{}]*?\}", text, flags=re.S)
    entries: list[dict[str, str]] = []
    for block in blocks:
        slug = re.search(r'slug:\s*"([^"]+)"', block)
        chunk = re.search(r'chunk:\s*"([^"]+)"', block)
        example = re.search(r'exampleEn:\s*"([^"]+)"', block)
        accent = re.search(r'accent:\s*"(US|UK)"', block)
        entry_id = re.search(r'id:\s*"(vocab-\d+)"', block)
        if slug and chunk and example and accent and entry_id:
            entries.append(
                {
                    "id": entry_id.group(1),
                    "slug": slug.group(1),
                    "chunk": chunk.group(1),
                    "exampleEn": example.group(1),
                    "accent": accent.group(1),
                }
            )
    if len(entries) != 32:
        raise RuntimeError(f"Expected 32 vocab entries in mock-vocab.ts, parsed {len(entries)}")
    return entries


async def synth_one(
    sem: asyncio.Semaphore,
    text: str,
    voice: str,
    rate: str,
    out_path: Path,
) -> int:
    async with sem:
        last_err: Exception | None = None
        for attempt in range(1, 5):
            try:
                communicate = edge_tts.Communicate(text, voice, rate=rate)
                buf = bytearray()
                async for chunk in communicate.stream():
                    if chunk.get("type") == "audio":
                        buf.extend(chunk["data"])
                if len(buf) < 3000:
                    raise RuntimeError(f"Audio too small ({len(buf)} bytes) for {out_path.name}")
                out_path.write_bytes(bytes(buf))
                return len(buf)
            except Exception as err:
                last_err = err
                await asyncio.sleep(0.7 * attempt)
        raise RuntimeError(f"Failed {out_path.name}: {last_err}")


async def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    entries = parse_vocab_entries()
    sem = asyncio.Semaphore(4)
    tasks = []

    for idx, entry in enumerate(entries):
        voices = VOICE_BY_ACCENT[entry["accent"]]
        voice = voices[idx % len(voices)]
        chunk_path = OUT_DIR / f"{entry['slug']}-chunk.mp3"
        ex_path = OUT_DIR / f"{entry['slug']}-ex.mp3"
        tasks.append(synth_one(sem, entry["chunk"], voice, "+0%", chunk_path))
        tasks.append(synth_one(sem, entry["exampleEn"], voice, "+5%", ex_path))

    sizes = await asyncio.gather(*tasks)
    print(
        json.dumps(
            {
                "entries": len(entries),
                "files": len(sizes),
                "totalBytes": sum(sizes),
                "minBytes": min(sizes),
                "maxBytes": max(sizes),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    asyncio.run(main())
