import type {
  FsrsCard,
  FsrsRating,
  FsrsState,
  PhenomenonType,
} from "../../entities/types";

/**
 * Default FSRS-5 weights (19 parameters).
 * Shared identically between TypeScript (Web) and Dart (Phase 2 Flutter)
 * via packages/domain/fixtures/engine-vectors.json.
 */
export const FSRS5_DEFAULT_WEIGHTS = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
  0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655,
  0.6621,
] as const;

const DECAY = -0.5;
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1; // 19/81
const MS_PER_DAY = 86_400_000;
const REQUEST_RETENTION = 0.9;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function computeRetrievability(
  stability: number,
  elapsedDays: number
): number {
  if (stability <= 0) return 0;
  const safeElapsed = Math.max(0, elapsedDays);
  return roundTo(Math.pow(1 + (FACTOR * safeElapsed) / stability, DECAY), 4);
}

function initialStability(rating: FsrsRating): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  return Math.max(0.1, w[rating - 1] ?? w[0]);
}

function initialDifficulty(rating: FsrsRating): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const d = w[4] - Math.exp(w[5] * (rating - 1)) + 1;
  return clamp(d, 1, 10);
}

function nextDifficulty(currentD: number, rating: FsrsRating): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const d0Easy = initialDifficulty(4);
  const delta = -w[6] * (rating - 3);
  const linearDamped = currentD + (delta * (10 - currentD)) / 9;
  const reverted = w[7] * d0Easy + (1 - w[7]) * linearDamped;
  return clamp(reverted, 1, 10);
}

function nextRecallStability(
  d: number,
  s: number,
  r: number,
  rating: FsrsRating
): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const hardPenalty = rating === 2 ? w[15] : 1;
  const easyBonus = rating === 4 ? w[16] : 1;
  const gain =
    Math.exp(w[8]) *
    (11 - d) *
    Math.pow(s, -w[9]) *
    (Math.exp((1 - r) * w[10]) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(0.1, s * (1 + gain));
}

function nextForgetStability(d: number, s: number, r: number): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const sPostLapse =
    w[11] *
    Math.pow(d, -w[12]) *
    (Math.pow(s + 1, w[13]) - 1) *
    Math.exp((1 - r) * w[14]);
  return clamp(sPostLapse, 0.1, Math.max(0.1, s));
}

function stabilityToIntervalDays(stability: number): number {
  const raw = (stability / FACTOR) * (Math.pow(REQUEST_RETENTION, 1 / DECAY) - 1);
  return Math.max(1, Math.round(raw));
}

function computeWeaknessScore(
  rating: FsrsRating,
  difficulty: number,
  lapses: number,
  stability: number
): number {
  const difficultyPart = (difficulty / 10) * 42;
  const lapsePart = Math.min(30, lapses * 10);
  const fragilityPart = Math.max(0, 28 - Math.min(28, stability * 2.2));
  const ratingBoost = rating === 1 ? 15 : rating === 2 ? 6 : rating === 4 ? -8 : 0;
  return roundTo(
    clamp(difficultyPart + lapsePart + fragilityPart + ratingBoost, 0, 100),
    1
  );
}

export interface CreateInitialCardInput {
  id: string;
  userId: string;
  clipId: string;
  clipSlug: string;
  targetText: string;
  targetIpa: string;
  phenomenonTag: PhenomenonType;
  contextVi: string;
  cardType?: FsrsCard["cardType"];
  now?: Date;
}

export function createInitialFsrsCard(input: CreateInitialCardInput): FsrsCard {
  const nowIso = (input.now ?? new Date()).toISOString();
  return {
    id: input.id,
    userId: input.userId,
    cardType: input.cardType ?? "connected_speech",
    clipId: input.clipId,
    clipSlug: input.clipSlug,
    targetText: input.targetText,
    targetIpa: input.targetIpa,
    phenomenonTag: input.phenomenonTag,
    contextVi: input.contextVi,
    fsrsState: "new",
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    weaknessScore: 50,
    dueAt: nowIso,
    lastReviewAt: null,
    updatedAt: nowIso,
  };
}

export interface ScheduleResult {
  card: FsrsCard;
  retrievability: number;
  intervalDays: number;
  nextState: FsrsState;
}

export function scheduleFsrsCard(
  card: FsrsCard,
  rating: FsrsRating,
  now: Date = new Date()
): ScheduleResult {
  const elapsedDays = card.lastReviewAt
    ? Math.max(
        0,
        (now.getTime() - new Date(card.lastReviewAt).getTime()) / MS_PER_DAY
      )
    : 0;

  let stability: number;
  let difficulty: number;
  let lapses = card.lapses;
  let nextState: FsrsState;
  let intervalDays: number;
  let retrievability: number;

  if (card.fsrsState === "new" || card.reps === 0) {
    stability = initialStability(rating);
    difficulty = initialDifficulty(rating);
    retrievability = 1;
    if (rating === 1) {
      nextState = "learning";
      intervalDays = 0; // Due quickly (10 minutes)
      lapses += 1;
    } else if (rating === 2) {
      nextState = "learning";
      intervalDays = 1;
    } else {
      nextState = "review";
      intervalDays = stabilityToIntervalDays(stability);
    }
  } else {
    retrievability = computeRetrievability(card.stability, elapsedDays);
    difficulty = nextDifficulty(card.difficulty, rating);

    if (rating === 1) {
      stability = nextForgetStability(difficulty, card.stability, retrievability);
      lapses += 1;
      nextState = "relearning";
      intervalDays = 0; // 10 minutes retry window
    } else {
      stability = nextRecallStability(
        difficulty,
        card.stability,
        retrievability,
        rating
      );
      nextState = "review";
      intervalDays = stabilityToIntervalDays(stability);
      if (rating === 4 && intervalDays <= card.scheduledDays) {
        intervalDays = card.scheduledDays + 2;
      }
    }
  }

  const dueMs =
    intervalDays === 0
      ? now.getTime() + 10 * 60_000
      : now.getTime() + intervalDays * MS_PER_DAY;

  const roundedStability = roundTo(stability, 4);
  const roundedDifficulty = roundTo(difficulty, 4);
  const weaknessScore = computeWeaknessScore(
    rating,
    roundedDifficulty,
    lapses,
    roundedStability
  );

  const nowIso = now.toISOString();
  const updatedCard: FsrsCard = {
    ...card,
    fsrsState: nextState,
    stability: roundedStability,
    difficulty: roundedDifficulty,
    elapsedDays: Math.floor(elapsedDays),
    scheduledDays: intervalDays,
    reps: card.reps + 1,
    lapses,
    weaknessScore,
    dueAt: new Date(dueMs).toISOString(),
    lastReviewAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    card: updatedCard,
    retrievability,
    intervalDays,
    nextState,
  };
}

export interface GameplayRatingInput {
  isCorrect: boolean;
  timedOut: boolean;
  replayCount: number;
  responseMs: number;
  targetResponseMs: number;
  comboStreak: number;
  hintUsed: boolean;
}

/**
 * Automatically maps live mini-game telemetry into an FSRS-5 rating (1..4)
 * so learners never have to manually grade flashcards.
 */
export function inferFsrsRatingFromGameplay(
  input: GameplayRatingInput
): FsrsRating {
  if (!input.isCorrect || input.timedOut) {
    return 1; // Again
  }
  if (
    input.hintUsed ||
    input.replayCount >= 3 ||
    input.responseMs > input.targetResponseMs * 1.8
  ) {
    return 2; // Hard
  }
  if (
    input.replayCount === 0 &&
    !input.hintUsed &&
    input.comboStreak >= 1 &&
    input.responseMs <= input.targetResponseMs
  ) {
    return 4; // Easy
  }
  return 3; // Good
}

/**
 * Selects and sorts due cards for Boss Fight (most overdue & weakest first).
 */
export function sortDueBossCards(
  cards: FsrsCard[],
  now: Date = new Date(),
  includeUpcomingIfEmpty = false
): FsrsCard[] {
  const nowMs = now.getTime();
  const due = cards.filter((c) => new Date(c.dueAt).getTime() <= nowMs);
  const pool =
    due.length > 0 ? due : includeUpcomingIfEmpty ? [...cards] : [];

  return pool.sort((a, b) => {
    const weakDiff = b.weaknessScore - a.weaknessScore;
    if (Math.abs(weakDiff) > 0.5) return weakDiff;
    return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
  });
}
