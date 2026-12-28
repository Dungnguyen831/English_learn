import { Hono } from "hono";
import { createProviders } from "@english-learn/ai-providers";
import {
  ClipFilterQuerySchema,
  NpcTurnRequestSchema,
  NpcTurnResponseSchema,
  VocabFilterQuerySchema,
} from "@english-learn/contracts";
import {
  MOCK_MEDIA_CLIPS,
  MOCK_NPC_QUESTS,
  MOCK_VOCAB_CHUNKS,
} from "@english-learn/db/seed";
import {
  analyzePlayerTurnRuleBased,
  createNpcQuestState,
  type NpcDialogueMessage,
  type NpcQuestState,
} from "@english-learn/domain";

export const runtime = "nodejs";

const app = new Hono().basePath("/api");

app.get("/v1/health", (c) => {
  const providers = createProviders(process.env);
  return c.json({
    status: "ok",
    phase: "phase-1-dogfooding",
    providers: {
      stt: providers.stt.name,
      llm: providers.llm.name,
      tts: providers.tts.name,
      storage: providers.storage.name,
    },
    timestamp: new Date().toISOString(),
  });
});

app.get("/v1/clips", (c) => {
  const parsed = ClipFilterQuerySchema.safeParse({
    cefr: c.req.query("cefr") || undefined,
    accent: c.req.query("accent") || undefined,
    tag: c.req.query("tag") || undefined,
    q: c.req.query("q") || undefined,
  });

  if (!parsed.success) {
    return c.json({ error: "Invalid filter query", issues: parsed.error.issues }, 400);
  }

  const { cefr, accent, tag, q } = parsed.data;
  const queryLower = q?.trim().toLowerCase();

  const filtered = MOCK_MEDIA_CLIPS.filter((clip) => {
    if (cefr && clip.difficultyCefr !== cefr) return false;
    if (accent && clip.accent !== accent) return false;
    if (tag && !clip.tags.includes(tag)) return false;
    if (queryLower) {
      const hay = `${clip.title} ${clip.sourceName} ${clip.transcript.fullText} ${clip.transcript.viMeaning}`.toLowerCase();
      if (!hay.includes(queryLower)) return false;
    }
    return true;
  });

  return c.json({ items: filtered, total: filtered.length });
});

app.get("/v1/clips/:slug", (c) => {
  const slug = c.req.param("slug");
  const clip = MOCK_MEDIA_CLIPS.find((item) => item.slug === slug);
  if (!clip) {
    return c.json({ error: "Clip not found" }, 404);
  }
  return c.json({ item: clip });
});

app.post("/v1/stt/transcribe", async (c) => {
  const providers = createProviders(process.env);
  if (providers.stt.name === "mock-stt") {
    return c.json(
      {
        error: "Server STT provider is not configured",
        provider: providers.stt.name,
      },
      501
    );
  }

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ error: "Expected multipart/form-data payload" }, 400);
  }

  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return c.json({ error: "Missing audio file" }, 400);
  }

  if (audio.size > 10 * 1024 * 1024) {
    return c.json({ error: "Audio file too large (max 10 MB)" }, 413);
  }

  const promptRaw = form.get("prompt");
  const prompt = typeof promptRaw === "string" ? promptRaw.slice(0, 300) : undefined;
  const audioBuffer = new Uint8Array(await audio.arrayBuffer());

  try {
    const result = await providers.stt.transcribe({
      audio: audioBuffer,
      mimeType: audio.type || "audio/webm",
      language: "en",
      promptHint: prompt,
    });
    return c.json({
      text: result.text,
      durationMs: result.durationMs,
      provider: providers.stt.name,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "STT transcription failed";
    return c.json({ error: message }, 502);
  }
});

app.get("/v1/quests", (c) => {
  return c.json({ items: MOCK_NPC_QUESTS, total: MOCK_NPC_QUESTS.length });
});

app.get("/v1/vocab", (c) => {
  const parsed = VocabFilterQuerySchema.safeParse({
    topic: c.req.query("topic") || undefined,
    cefr: c.req.query("cefr") || undefined,
    accent: c.req.query("accent") || undefined,
    q: c.req.query("q") || undefined,
  });

  if (!parsed.success) {
    return c.json(
      { error: "Invalid vocab filter query", issues: parsed.error.issues },
      400
    );
  }

  const { topic, cefr, accent, q } = parsed.data;
  const qLower = q?.trim().toLowerCase();

  const items = MOCK_VOCAB_CHUNKS.filter((entry) => {
    if (topic && entry.topic !== topic) return false;
    if (cefr && entry.difficultyCefr !== cefr) return false;
    if (accent && entry.accent !== accent) return false;
    if (qLower) {
      const hay = `${entry.chunk} ${entry.meaningVi} ${entry.exampleEn} ${entry.exampleVi}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  return c.json({ items, total: items.length });
});

app.post("/v1/npc/turn", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = NpcTurnRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Invalid NPC turn request", issues: parsed.error.issues },
      400
    );
  }

  const req = parsed.data;
  const quest = MOCK_NPC_QUESTS.find((q) => q.slug === req.questSlug);
  if (!quest) {
    return c.json({ error: "Quest not found" }, 404);
  }

  const baseState = createNpcQuestState(quest);
  const historyMessages: NpcDialogueMessage[] =
    req.history.length > 0
      ? req.history.map((m, idx) => ({
          id: `h-${idx}`,
          role: m.role,
          text: m.text,
          turnNumber: Math.floor(idx / 2),
        }))
      : baseState.messages;

  const reconstructedState: NpcQuestState = {
    ...baseState,
    turnsUsed: req.turnsUsed,
    persuasionPct: req.persuasionPct,
    usedExpressions: req.usedExpressions,
    rudeWarnings: req.rudeWarnings,
    messages: historyMessages,
  };

  const ruleEval = analyzePlayerTurnRuleBased(reconstructedState, req.playerText);
  const providers = createProviders(process.env);

  if (providers.llm.name === "mock-llm") {
    return c.json({ ...ruleEval, provider: "adaptive-npc" });
  }

  try {
    const remainingTurns = Math.max(0, quest.maxTurns - req.turnsUsed - 1);
    const systemPrompt = [
      `You are roleplaying as ${quest.npcName} (${quest.npcRole}) in English.`,
      `Setting: ${quest.settingTitle}. CEFR level: ${quest.difficultyCefr}.`,
      `Player goal to win: ${quest.playerGoal}.`,
      `Fail conditions: ${quest.failConditions.join("; ")}.`,
      `Target expressions encouraging natural English: ${quest.targetExpressions.join(", ")}.`,
      `Current persuasion: ${Math.round(req.persuasionPct)}/100 (need >= 85 to win).`,
      `Turns remaining after this turn: ${remainingTurns}.`,
      `Stay strictly in character. Reply in 1-2 natural spoken English sentences (max 38 words).`,
      `Return JSON matching the schema. coachingTipVi MUST be concise natural Vietnamese.`,
    ].join("\n");

    const structured = await providers.llm.generateStructured<{
      npcReplyText: string;
      progressDelta: number;
      toneStatus: "polite_effective" | "neutral" | "weak_vague" | "rude";
      nativeRewrite: string;
      coachingTipVi: string;
      forceFail?: boolean;
    }>({
      messages: [
        { role: "system", content: systemPrompt },
        ...req.history.slice(-8).map((h) => ({
          role: h.role === "npc" ? ("assistant" as const) : ("user" as const),
          content: h.text,
        })),
        { role: "user", content: req.playerText },
      ],
      schemaName: "NpcTurnEvaluation",
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "npcReplyText",
          "progressDelta",
          "toneStatus",
          "nativeRewrite",
          "coachingTipVi",
        ],
        properties: {
          npcReplyText: { type: "string" },
          progressDelta: { type: "number" },
          toneStatus: {
            type: "string",
            enum: ["polite_effective", "neutral", "weak_vague", "rude"],
          },
          nativeRewrite: { type: "string" },
          coachingTipVi: { type: "string" },
          forceFail: { type: "boolean" },
        },
      },
      temperature: 0.45,
    });

    const candidate = NpcTurnResponseSchema.safeParse({
      npcReplyText: structured.data.npcReplyText?.trim(),
      progressDelta: Math.max(-35, Math.min(50, Math.round(structured.data.progressDelta ?? 0))),
      toneStatus: structured.data.toneStatus,
      nativeRewrite: structured.data.nativeRewrite?.trim(),
      coachingTipVi: structured.data.coachingTipVi?.trim(),
      forceFail: structured.data.forceFail,
      provider: providers.llm.name,
    });

    if (candidate.success) {
      return c.json(candidate.data);
    }
  } catch {
    // Gracefully fall back to adaptive rule-based NPC evaluator if LLM fails or times out
  }

  return c.json({ ...ruleEval, provider: "adaptive-npc" });
});

export function GET(request: Request) {
  return app.fetch(request);
}

export function POST(request: Request) {
  return app.fetch(request);
}
