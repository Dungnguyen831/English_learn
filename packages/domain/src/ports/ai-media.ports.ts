export interface WordTimestamp {
  word: string;
  startMs: number;
  endMs: number;
  confidence?: number;
}

export interface STTResult {
  text: string;
  words: WordTimestamp[];
  durationMs: number;
  latencyMs: number;
  provider: string;
}

export interface STTProvider {
  readonly name: string;
  transcribe(input: {
    audio: Uint8Array;
    mimeType: string;
    language?: string;
    promptHint?: string;
  }): Promise<STTResult>;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMProvider {
  readonly name: string;
  generateText(input: {
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
  }): Promise<{
    text: string;
    latencyMs: number;
    usage?: { inputTokens: number; outputTokens: number };
  }>;

  generateStructured<T>(input: {
    messages: ChatMessage[];
    schemaName: string;
    jsonSchema: Record<string, unknown>;
    temperature?: number;
  }): Promise<{ data: T; latencyMs: number }>;
}

export interface TTSResult {
  audio: Uint8Array;
  mimeType: "audio/ogg" | "audio/mpeg" | "audio/wav";
  durationMs: number;
  wordBoundaries?: WordTimestamp[];
}

export interface TTSProvider {
  readonly name: string;
  synthesize(input: {
    text: string;
    voiceId: string;
    speed?: number;
    style?: string;
  }): Promise<TTSResult>;
}

export interface MediaStorageProvider {
  readonly name: string;
  exists(key: string): Promise<boolean>;
  putObject(
    key: string,
    body: Uint8Array,
    contentType: string
  ): Promise<{ key: string; publicUrl: string }>;
  getUrl(
    key: string,
    options?: { signed?: boolean; expiresInSec?: number }
  ): Promise<string>;
}
