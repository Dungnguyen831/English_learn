import { GoogleGenAI } from "@google/genai";
import type { TTSProvider, TTSResult } from "@english-learn/domain";

export class GeminiTTSAdapter implements TTSProvider {
  readonly name = "gemini-tts";
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model = "gemini-3.8-flash-lite-tts"
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async synthesize(input: {
    text: string;
    voiceId: string;
    speed?: number;
    style?: string;
  }): Promise<TTSResult> {
    const interaction = await this.client.interactions.create({
      model: this.model,
      input: [
        {
          type: "text",
          text: input.text,
          annotations: [
            {
              type: "speech_metadata",
              speaker: input.voiceId || "Fola",
              ...(input.style ? { style: input.style } : {}),
            },
          ],
        },
      ],
      response_modalities: ["audio"],
    } as Parameters<typeof this.client.interactions.create>[0]);

    const outputAudio = (interaction as { output_audio?: { data?: string } | null })
      .output_audio;
    const bytes = outputAudio?.data
      ? Uint8Array.from(Buffer.from(outputAudio.data, "base64"))
      : new Uint8Array(0);
    return {
      audio: bytes,
      mimeType: "audio/wav",
      durationMs: Math.max(1000, Math.round(input.text.length * 60)),
    };
  }
}
