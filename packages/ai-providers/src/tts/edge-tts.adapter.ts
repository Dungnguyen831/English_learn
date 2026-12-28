import type { TTSProvider, TTSResult } from "@english-learn/domain";

/**
 * Edge-TTS adapter skeleton for Phase 1 ($0 self-study voice generation).
 * Wire this to a Python worker or edge-tts CLI microservice in Phase 1.5
 * while keeping callers completely unchanged.
 */
export class EdgeTTSAdapter implements TTSProvider {
  readonly name = "edge-tts";

  constructor(private readonly defaultVoice = "en-US-AndrewNeural") {}

  async synthesize(input: {
    text: string;
    voiceId: string;
    speed?: number;
    style?: string;
  }): Promise<TTSResult> {
    throw new Error(
      `EdgeTTSAdapter requires a local edge-tts worker for voice "${input.voiceId || this.defaultVoice}". Set TTS_PROVIDER=mock or AI_USE_MOCK_FALLBACK=true for prototype mode.`
    );
  }
}
