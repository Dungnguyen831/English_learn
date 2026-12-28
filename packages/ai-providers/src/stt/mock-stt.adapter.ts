import type { STTProvider, STTResult } from "@english-learn/domain";

export class MockSTTProvider implements STTProvider {
  readonly name = "mock-stt";

  async transcribe(input: {
    audio: Uint8Array;
    mimeType: string;
    language?: string;
    promptHint?: string;
  }): Promise<STTResult> {
    const start = Date.now();
    const text =
      input.promptHint?.trim() || "Wait, what are you gonna do about that?";
    const words = text.split(/\s+/).map((w, idx) => ({
      word: w,
      startMs: idx * 240,
      endMs: idx * 240 + 210,
      confidence: 0.96,
    }));
    return {
      text,
      words,
      durationMs: words.length * 240,
      latencyMs: Date.now() - start,
      provider: this.name,
    };
  }
}
