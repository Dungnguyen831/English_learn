import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";
import { mediaClips } from "./media";
import { npcQuests } from "./quests";

export const gameSessions = pgTable("game_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  clientEventId: uuid("client_event_id").notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  mode: text("mode").notNull(),
  clipId: uuid("clip_id").references(() => mediaClips.id, { onDelete: "set null" }),
  questId: uuid("quest_id").references(() => npcQuests.id, { onDelete: "set null" }),
  score: integer("score").notNull().default(0),
  maxCombo: integer("max_combo").notNull().default(0),
  accuracyPct: real("accuracy_pct").notNull().default(0),
  avgResponseMs: integer("avg_response_ms").notNull().default(0),
  replayCount: integer("replay_count").notNull().default(0),
  hintUsed: boolean("hint_used").notNull().default(false),
  xpEarned: integer("xp_earned").notNull().default(0),
  outcome: text("outcome").notNull(),
  resultPayload: jsonb("result_payload").$type<Record<string, unknown>>().default({}),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }).defaultNow().notNull(),
});
