import { z } from "zod";

export const CefrSchema = z.enum(["B1", "B2", "C1"]);
export const AccentSchema = z.enum(["US", "UK"]);
export const GameModeSchema = z.enum([
  "subtitle_scramble",
  "connected_speech_sniper",
  "shadowing_rhythm",
  "npc_survival",
  "boss_fight",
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

export type SyncEventDTO = z.infer<typeof SyncEventSchema>;
export type SyncPushRequestDTO = z.infer<typeof SyncPushRequestSchema>;
export type SyncPushResponseDTO = z.infer<typeof SyncPushResponseSchema>;
export type HealthResponseDTO = z.infer<typeof HealthResponseSchema>;
export type ClipFilterQueryDTO = z.infer<typeof ClipFilterQuerySchema>;
