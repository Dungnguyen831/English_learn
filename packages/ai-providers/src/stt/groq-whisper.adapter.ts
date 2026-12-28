import type { STTProvider, STTResult } from "@english-learn/domain";

export class GroqWhisperAdapter implements STTProvider {
  readonly name = "groq-whisper";

  constructor(
    private readonly apiKey: string,
    private readonly model = "whisper-large-v3-turbo"
  ) {}

  async transcribe(input: {
    audio: Uint8Array;
    mimeType: string;
    language?: string;
    promptHint?: string;
  }): Promise<STTResult> {
    const start = Date.now();
    const form = new FormData();
    const ext = input.mimeType.includes("webm") ? "webm" : "wav";
    const copy = new Uint8Array(input.audio.byteLength);
    copy.set(input.audio);
    form.append("file", new Blob([copy], { type: input.mimeType }), `clip.${ext}`);
    form.append("model", this.model);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    if (input.language) form.append("language", input.language);
    if (input.promptHint) form.append("prompt", input.promptHint);

    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
    });
    if (!res.ok) {
      throw new Error(`Groq Whisper STT failed with HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      text?: string;
      duration?: number;
      words?: Array<{ word: string; start: number; end: number }>;
    };
    return {
      text: json.text ?? "",
      words: (json.words ?? []).map((w) => ({
        word: w.word,
        startMs: Math.round(w.start * 1000),
        endMs: Math.round(w.end * 1000),
      })),
      durationMs: Math.round((json.duration ?? 0) * 1000),
      latencyMs: Date.now() - start,
      provider: this.name,
    };
  }
}
