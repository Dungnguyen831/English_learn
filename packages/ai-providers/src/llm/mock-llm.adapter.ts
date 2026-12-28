import type { ChatMessage, LLMProvider } from "@english-learn/domain";

export class MockLLMProvider implements LLMProvider {
  readonly name = "mock-llm";

  async generateText(input: {
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
  }) {
    const lastUser =
      [...input.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    return {
      text: `[Mock NPC] I hear what you're saying ("${lastUser.slice(0, 60)}"). Let's sort out your request right away.`,
      latencyMs: 12,
      usage: { inputTokens: 48, outputTokens: 24 },
    };
  }

  async generateStructured<T>(input: {
    messages: ChatMessage[];
    schemaName: string;
    jsonSchema: Record<string, unknown>;
    temperature?: number;
  }): Promise<{ data: T; latencyMs: number }> {
    void input;
    return {
      data: {
        npcReplyText: "Fair enough — I can move you to the 8:15 flight if you're ready.",
        goalProgress: 65,
        turnPassed: true,
        quickFixTip: "Bạn có thể nối âm 'could you get me' thành /kʊdʒə ɡɛmi/ cho tự nhiên hơn.",
      } as T,
      latencyMs: 18,
    };
  }
}
