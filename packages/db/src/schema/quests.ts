import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";

export const npcQuests = pgTable("npc_quests", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  settingTitle: text("setting_title").notNull(),
  difficultyCefr: text("difficulty_cefr").notNull().default("B2"),
  npcName: text("npc_name").notNull(),
  npcRole: text("npc_role").notNull(),
  npcVoiceId: text("npc_voice_id").notNull(),
  npcPersonaPrompt: text("npc_persona_prompt").notNull(),
  playerGoal: text("player_goal").notNull(),
  failConditions: jsonb("fail_conditions").$type<string[]>().notNull().default([]),
  maxTurns: integer("max_turns").notNull().default(5),
  openingLine: text("opening_line").notNull(),
  openingAudioR2Key: text("opening_audio_r2_key"),
  targetExpressions: jsonb("target_expressions").$type<string[]>().notNull().default([]),
  isPremium: boolean("is_premium").notNull().default(false),
});

export const npcQuestRuns = pgTable("npc_quest_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  questId: uuid("quest_id")
    .notNull()
    .references(() => npcQuests.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("in_progress"),
  turnsUsed: integer("turns_used").notNull().default(0),
  maxTurns: integer("max_turns").notNull().default(5),
  turnsJson: jsonb("turns_json").$type<Array<Record<string, unknown>>>().default([]),
  finalSummary: jsonb("final_summary").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});
