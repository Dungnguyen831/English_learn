import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { WordTimestamp } from "@english-learn/domain";

export const audioCacheEntries = pgTable("audio_cache_entries", {
  cacheKey: text("cache_key").primaryKey(),
  r2Key: text("r2_key").notNull(),
  provider: text("provider").notNull(),
  voiceId: text("voice_id").notNull(),
  durationMs: integer("duration_ms").notNull().default(0),
  wordBoundaries: jsonb("word_boundaries").$type<WordTimestamp[]>().default([]),
  byteSize: integer("byte_size").notNull().default(0),
  hitCount: integer("hit_count").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }).defaultNow().notNull(),
});
