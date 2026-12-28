import { z } from "zod";

export const CefrSchema = z.enum(["B1", "B2", "C1"]);
export const AccentSchema = z.enum(["US", "UK"]);
export const GameModeSchema = z.enum([
  "subtitle_scramble",
  "connected_speech_sniper",
  "shadowing_rhythm",
  "npc_survival",
  "boss_fight",
  "vocab_sprint",
]);
export const VocabTopicSchema = z.enum([
  "everyday",
  "office",
  "travel",
  "phrasal_verbs",
]);
export const PhenomenonSchema = z.enum([
  "flap_t",
  "reduction",
  "linking",
  "elision",
  "assimilation",
  "contraction",
]);

export const ClipFilterQuerySchema = z.object({
  cefr: CefrSchema.optional(),
  accent: AccentSchema.optional(),
  tag: PhenomenonSchema.optional(),
  q: z.string().max(120).optional(),
});

export const VocabFilterQuerySchema = z.object({
  topic: VocabTopicSchema.optional(),
  cefr: CefrSchema.optional(),
  accent: AccentSchema.optional(),
  q: z.string().max(120).optional(),
});

export const SyncEventSchema = z.object({
  clientEventId: z.string().min(4).max(128),
  eventType: z.enum(["game_session", "fsrs_card_update", "fsrs_review_log"]),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime({ offset: true }).or(z.string().min(10)),
});

export const SyncPushRequestSchema = z.object({
  userId: z.string().min(1).max(128),
  events: z.array(SyncEventSchema).min(1).max(100),
});

export const SyncPushResponseSchema = z.object({
  acceptedCount: z.number().int().nonnegative(),
  deduplicatedCount: z.number().int().nonnegative(),
  serverCursor: z.string(),
});

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  phase: z.literal("phase-1-dogfooding"),
  providers: z.object({
    stt: z.string(),
    llm: z.string(),
    tts: z.string(),
    storage: z.string(),
  }),
  timestamp: z.string(),
});

export const NpcToneStatusSchema = z.enum([
  "polite_effective",
  "neutral",
  "weak_vague",
  "rude",
]);

export const NpcTurnHistoryItemSchema = z.object({
  role: z.enum(["npc", "player"]),
  text: z.string().min(1).max(600),
});

export const NpcTurnRequestSchema = z.object({
  questSlug: z.string().min(1).max(120),
  playerText: z.string().trim().min(1).max(500),
  turnsUsed: z.number().int().min(0).max(20),
  persuasionPct: z.number().min(0).max(100),
  usedExpressions: z.array(z.string().max(120)).max(10).default([]),
  rudeWarnings: z.number().int().min(0).max(5).default(0),
  history: z.array(NpcTurnHistoryItemSchema).max(16).default([]),
});

export const NpcTurnResponseSchema = z.object({
  npcReplyText: z.string().min(1).max(800),
  progressDelta: z.number().min(-35).max(50),
  toneStatus: NpcToneStatusSchema,
  nativeRewrite: z.string().min(1).max(600),
  coachingTipVi: z.string().min(1).max(600),
  forceFail: z.boolean().optional(),
  provider: z.string().min(1).max(60),
});

export type SyncEventDTO = z.infer<typeof SyncEventSchema>;
export type SyncPushRequestDTO = z.infer<typeof SyncPushRequestSchema>;
export type SyncPushResponseDTO = z.infer<typeof SyncPushResponseSchema>;
export type HealthResponseDTO = z.infer<typeof HealthResponseSchema>;
export type ClipFilterQueryDTO = z.infer<typeof ClipFilterQuerySchema>;
export type VocabTopicDTO = z.infer<typeof VocabTopicSchema>;
export type VocabFilterQueryDTO = z.infer<typeof VocabFilterQuerySchema>;
export type NpcTurnRequestDTO = z.infer<typeof NpcTurnRequestSchema>;
export type NpcTurnResponseDTO = z.infer<typeof NpcTurnResponseSchema>;
