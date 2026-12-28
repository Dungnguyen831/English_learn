import {
  index,
  integer,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";
import { mediaClips } from "./media";
import { gameSessions } from "./games";

export const userVocabFsrsCards = pgTable(
  "user_vocab_fsrs_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardType: text("card_type").notNull().default("connected_speech"),
    clipId: uuid("clip_id").references(() => mediaClips.id, { onDelete: "set null" }),
    targetText: text("target_text").notNull(),
    targetIpa: text("target_ipa").notNull(),
    phenomenonTag: text("phenomenon_tag").notNull(),
    contextVi: text("context_vi").notNull(),
    fsrsState: text("fsrs_state").notNull().default("new"),
    stability: real("stability").notNull().default(0),
    difficulty: real("difficulty").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    weaknessScore: real("weakness_score").notNull().default(50),
    dueAt: timestamp("due_at", { withTimezone: true }).defaultNow().notNull(),
    lastReviewAt: timestamp("last_review_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_fsrs_user_due").on(
      table.userId,
      table.dueAt,
      table.weaknessScore
    ),
  ]
);

export const fsrsReviewLogs = pgTable("fsrs_review_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  clientEventId: uuid("client_event_id").notNull().unique(),
  cardId: uuid("card_id")
    .notNull()
    .references(() => userVocabFsrsCards.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id").references(() => gameSessions.id, {
    onDelete: "set null",
  }),
  rating: smallint("rating").notNull(),
  responseMs: integer("response_ms").notNull().default(0),
  stabilityBefore: real("stability_before").notNull(),
  stabilityAfter: real("stability_after").notNull(),
  difficultyBefore: real("difficulty_before").notNull(),
  difficultyAfter: real("difficulty_after").notNull(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }).defaultNow().notNull(),
});
