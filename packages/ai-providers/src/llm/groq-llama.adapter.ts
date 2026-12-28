import type { ChatMessage, LLMProvider } from "@english-learn/domain";

export class GroqLlamaAdapter implements LLMProvider {
  readonly name = "groq-llama";

  constructor(
    private readonly apiKey: string,
    private readonly model = "llama-3.3-70b-versatile"
  ) {}

  async generateText(input: {
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
  }) {
    const start = Date.now();
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        messages: input.messages,
        temperature: input.temperature ?? 0.6,
        max_tokens: input.maxTokens ?? 400,
      }),
    });
    if (!res.ok) {
      throw new Error(`Groq Llama failed with HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    return {
      text: json.choices?.[0]?.message?.content ?? "",
      latencyMs: Date.now() - start,
      usage: json.usage
        ? {
            inputTokens: json.usage.prompt_tokens ?? 0,
            outputTokens: json.usage.completion_tokens ?? 0,
          }
        : undefined,
    };
  }

  async generateStructured<T>(input: {
    messages: ChatMessage[];
    schemaName: string;
    jsonSchema: Record<string, unknown>;
    temperature?: number;
  }): Promise<{ data: T; latencyMs: number }> {
    const start = Date.now();
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: "system",
            content: `Return valid JSON only matching schema "${input.schemaName}": ${JSON.stringify(input.jsonSchema)}`,
          },
          ...input.messages,
        ],
        response_format: { type: "json_object" },
        temperature: input.temperature ?? 0.2,
      }),
    });
    if (!res.ok) {
      throw new Error(`Groq Llama structured output failed with HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content ?? "{}";
    return { data: JSON.parse(raw) as T, latencyMs: Date.now() - start };
  }
}
