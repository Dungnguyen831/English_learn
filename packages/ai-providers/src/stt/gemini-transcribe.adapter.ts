import { GoogleGenAI } from "@google/genai";
import type { STTProvider, STTResult } from "@english-learn/domain";

export class GeminiTranscribeAdapter implements STTProvider {
  readonly name = "gemini-transcribe";
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model = "gemini-transcribe-1"
  ) {
    this.client = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  }

  async transcribe(input: {
    audio: Uint8Array;
    mimeType: string;
    language?: string;
    promptHint?: string;
  }): Promise<STTResult> {
    const start = Date.now();
    const base64 = Buffer.from(input.audio).toString("base64");
    const customVocabulary = input.promptHint
      ? input.promptHint
          .split(/\s+/)
          .filter((w) => w.length > 2)
          .slice(0, 20)
      : undefined;

    const interaction = await this.client.interactions.create({
      model: this.model,
      input: [{ type: "audio", data: base64, mime_type: input.mimeType }],
      generation_config: {
        transcription_config: {
          mode: { type: "verbatim", timestamp_granularities: ["word"] },
          ...(customVocabulary?.length ? { custom_vocabulary: customVocabulary } : {}),
          ...(input.language ? { language_codes: [input.language] } : {}),
        },
      },
    } as Parameters<typeof this.client.interactions.create>[0]);

    const text = (interaction as { output_text?: string | null }).output_text ?? "";
    return {
      text,
      words: [],
      durationMs: 0,
      latencyMs: Date.now() - start,
      provider: this.name,
    };
  }
}
