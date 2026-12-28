import type { TTSProvider, TTSResult } from "@english-learn/domain";

export class MockTTSProvider implements TTSProvider {
  readonly name = "mock-tts";

  async synthesize(input: {
    text: string;
    voiceId: string;
    speed?: number;
    style?: string;
  }): Promise<TTSResult> {
    const words = input.text.trim().split(/\s+/).filter(Boolean);
    const durationMs = Math.max(1200, Math.round((words.length * 320) / (input.speed ?? 1)));
    return {
      audio: new Uint8Array(0),
      mimeType: "audio/mpeg",
      durationMs,
      wordBoundaries: words.map((word, idx) => ({
        word,
        startMs: idx * 300,
        endMs: idx * 300 + 260,
      })),
    };
  }
}
