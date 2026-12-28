import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  ConnectedSpeechFeature,
  DistractorOption,
  WordToken,
} from "@english-learn/domain";

export const mediaClips = pgTable("media_clips", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  sourceType: text("source_type").notNull(),
  sourceName: text("source_name").notNull(),
  accent: text("accent").notNull().default("US"),
  difficultyCefr: text("difficulty_cefr").notNull().default("B2"),
  speechRateWpm: integer("speech_rate_wpm").notNull(),
  durationMs: integer("duration_ms").notNull(),
  audioR2Key: text("audio_r2_key"),
  audioCodec: text("audio_codec").default("opus"),
  waveformPeaks: jsonb("waveform_peaks").$type<number[]>().notNull(),
  tags: text("tags").array().notNull().default([]),
  isPremium: boolean("is_premium").notNull().default(false),
  published: boolean("published").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const transcripts = pgTable("transcripts", {
  id: uuid("id").defaultRandom().primaryKey(),
  clipId: uuid("clip_id")
    .notNull()
    .unique()
    .references(() => mediaClips.id, { onDelete: "cascade" }),
  fullText: text("full_text").notNull(),
  fullIpa: text("full_ipa").notNull(),
  viMeaning: text("vi_meaning").notNull(),
  wordsJson: jsonb("words_json").$type<WordToken[]>().notNull(),
  connectedSpeechFeatures: jsonb("connected_speech_features")
    .$type<ConnectedSpeechFeature[]>()
    .notNull(),
  distractorsJson: jsonb("distractors_json").$type<DistractorOption[]>().notNull(),
  keyChunks: jsonb("key_chunks").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
