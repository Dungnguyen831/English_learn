import { GoogleGenAI } from "@google/genai";
import type { ChatMessage, LLMProvider } from "@english-learn/domain";

export class GeminiLLMAdapter implements LLMProvider {
  readonly name = "gemini";
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model = "gemini-helium",
    private readonly fastModel = "gemini-3.5-flash-lite"
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  private buildPrompt(messages: ChatMessage[]): {
    systemInstruction?: string;
    input: string;
  } {
    const systemParts = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content);
    const dialogue = messages
      .filter((m) => m.role !== "system")
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");
    return {
      systemInstruction: systemParts.length > 0 ? systemParts.join("\n\n") : undefined,
      input: dialogue || "Hello",
    };
  }

  async generateText(input: {
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
  }) {
    const start = Date.now();
    const { systemInstruction, input: promptText } = this.buildPrompt(input.messages);
    const interaction = await this.client.interactions.create({
      model: this.model,
      input: promptText,
      ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      generation_config: {
        ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
        ...(input.maxTokens !== undefined ? { max_output_tokens: input.maxTokens } : {}),
      },
    } as Parameters<typeof this.client.interactions.create>[0]);

    const res = interaction as {
      output_text?: string | null;
      usage?: { total_input_tokens?: number; total_output_tokens?: number };
    };
    return {
      text: res.output_text ?? "",
      latencyMs: Date.now() - start,
      usage: res.usage
        ? {
            inputTokens: res.usage.total_input_tokens ?? 0,
            outputTokens: res.usage.total_output_tokens ?? 0,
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
    const { systemInstruction, input: promptText } = this.buildPrompt(input.messages);
    const interaction = await this.client.interactions.create({
      model: this.fastModel,
      input: promptText,
      ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      response_format: {
        type: "json_schema",
        name: input.schemaName,
        schema: input.jsonSchema,
      },
      generation_config: {
        ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      },
    } as Parameters<typeof this.client.interactions.create>[0]);

    const raw = (interaction as { output_text?: string | null }).output_text ?? "{}";
    return {
      data: JSON.parse(raw) as T,
      latencyMs: Date.now() - start,
    };
  }
}
