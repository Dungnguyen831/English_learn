import type {
  LLMProvider,
  MediaStorageProvider,
  STTProvider,
  TTSProvider,
} from "@english-learn/domain";
import { GroqWhisperAdapter } from "./stt/groq-whisper.adapter";
import { GeminiTranscribeAdapter } from "./stt/gemini-transcribe.adapter";
import { MockSTTProvider } from "./stt/mock-stt.adapter";
import { GeminiLLMAdapter } from "./llm/gemini.adapter";
import { GroqLlamaAdapter } from "./llm/groq-llama.adapter";
import { MockLLMProvider } from "./llm/mock-llm.adapter";
import { EdgeTTSAdapter } from "./tts/edge-tts.adapter";
import { GeminiTTSAdapter } from "./tts/gemini-tts.adapter";
import { MockTTSProvider } from "./tts/mock-tts.adapter";
import { CloudflareR2Adapter } from "./storage/cloudflare-r2.adapter";
import { LocalFSStorageAdapter } from "./storage/local-fs.adapter";

export interface ProviderBundle {
  stt: STTProvider;
  llm: LLMProvider;
  tts: TTSProvider;
  storage: MediaStorageProvider;
}

export function createProviders(
  env: Record<string, string | undefined> = process.env
): ProviderBundle {
  const allowMockFallback = env.AI_USE_MOCK_FALLBACK !== "false";

  const sttChoice = env.STT_PROVIDER ?? "mock";
  let stt: STTProvider;
  if (sttChoice === "groq-whisper" && env.GROQ_API_KEY) {
    stt = new GroqWhisperAdapter(env.GROQ_API_KEY, env.GROQ_STT_MODEL);
  } else if (sttChoice === "gemini-transcribe" && env.GEMINI_API_KEY) {
    stt = new GeminiTranscribeAdapter(env.GEMINI_API_KEY, env.GEMINI_STT_MODEL);
  } else if (allowMockFallback || sttChoice === "mock") {
    stt = new MockSTTProvider();
  } else {
    throw new Error(`Missing credentials for STT_PROVIDER=${sttChoice}`);
  }

  const llmChoice =
    env.LLM_PROVIDER ??
    (env.GEMINI_API_KEY ? "gemini" : env.GROQ_API_KEY ? "groq-llama" : "mock");
  let llm: LLMProvider;
  if (llmChoice === "gemini" && env.GEMINI_API_KEY) {
    llm = new GeminiLLMAdapter(
      env.GEMINI_API_KEY,
      env.GEMINI_LLM_MODEL,
      env.GEMINI_FAST_MODEL
    );
  } else if (llmChoice === "groq-llama" && env.GROQ_API_KEY) {
    llm = new GroqLlamaAdapter(env.GROQ_API_KEY, env.GROQ_LLM_MODEL);
  } else if (allowMockFallback || llmChoice === "mock") {
    llm = new MockLLMProvider();
  } else {
    throw new Error(`Missing credentials for LLM_PROVIDER=${llmChoice}`);
  }

  const ttsChoice = env.TTS_PROVIDER ?? "mock";
  let tts: TTSProvider;
  if (ttsChoice === "gemini-tts" && env.GEMINI_API_KEY) {
    tts = new GeminiTTSAdapter(env.GEMINI_API_KEY, env.GEMINI_TTS_MODEL);
  } else if (ttsChoice === "edge-tts" && !allowMockFallback) {
    tts = new EdgeTTSAdapter(env.EDGE_TTS_DEFAULT_VOICE);
  } else if (allowMockFallback || ttsChoice === "mock") {
    tts = new MockTTSProvider();
  } else {
    throw new Error(`Missing credentials for TTS_PROVIDER=${ttsChoice}`);
  }

  const storageChoice = env.STORAGE_PROVIDER ?? "local-fs";
  let storage: MediaStorageProvider;
  if (
    storageChoice === "cloudflare-r2" &&
    env.R2_ACCOUNT_ID &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY &&
    env.R2_BUCKET_NAME &&
    env.R2_PUBLIC_BASE_URL
  ) {
    storage = new CloudflareR2Adapter({
      accountId: env.R2_ACCOUNT_ID,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucketName: env.R2_BUCKET_NAME,
      publicBaseUrl: env.R2_PUBLIC_BASE_URL,
    });
  } else {
    storage = new LocalFSStorageAdapter();
  }

  return { stt, llm, tts, storage };
}
