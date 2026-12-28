import type {
  FsrsCard,
  FsrsRating,
  PhenomenonType,
  VocabChunkEntry,
  VocabTopic,
} from "../../entities/types";
import { inferFsrsRatingFromGameplay } from "../fsrs/fsrs.engine";
import { deterministicShuffle } from "../scramble/scramble.engine";

export type VocabDrillTier =
  | "audio_blitz"
  | "context_cloze"
  | "active_recall";

export interface VocabChoice {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface VocabEvaluation {
  isCorrect: boolean;
  timedOut: boolean;
  tier: VocabDrillTier;
  selectedText: string | null;
  correctText: string;
  accuracyPct: number;
  basePoints: number;
  speedBonus: number;
  hintPenalty: number;
  comboMultiplier: number;
  totalScore: number;
  xpDelta: number;
  nextCombo: number;
  inferredFsrsRating: FsrsRating;
  weakPhenomena: PhenomenonType[];
}

export interface VocabRoundState {
  entry: VocabChunkEntry;
  tier: VocabDrillTier;
  choices: VocabChoice[];
  selectedChoiceId: string | null;
  recallInput: string;
  maskedPrompt: string;
  timeLimitMs: number;
  remainingMs: number;
  replayCount: number;
  hintUsed: boolean;
  status: "playing" | "submitted" | "timeout";
  evaluation: VocabEvaluation | null;
}

export interface CreateVocabRoundOptions {
  tier?: VocabDrillTier | "auto";
  card?: FsrsCard | null;
  seed?: string | number;
  timeLimitMs?: number;
}

const DEFAULT_TIME_LIMITS: Record<VocabDrillTier, number> = {
  audio_blitz: 16_000,
  context_cloze: 20_000,
  active_recall: 24_000,
};

const TIER_BASE_POINTS: Record<VocabDrillTier, number> = {
  audio_blitz: 100,
  context_cloze: 115,
  active_recall: 135,
};

function normalizePhrase(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[']/g, "")
    .replace(/[.,!?;:"()—–-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }

  return prev[b.length] ?? 0;
}

function tokenMatches(expected: string, actual: string): boolean {
  if (expected === actual) return true;
  if (expected.length >= 4 && actual.length >= 4) {
    if (levenshtein(expected, actual) <= 1) return true;
  }
  // Simple morphological flexibility (e.g., missed <-> miss, pulled <-> pull, putting <-> put)
  if (expected.length >= 4 && actual.startsWith(expected)) return true;
  if (actual.length >= 4 && expected.startsWith(actual)) return true;
  return false;
}

export function selectVocabDrillTier(
  card?: FsrsCard | null,
  forcedTier: VocabDrillTier | "auto" = "auto"
): VocabDrillTier {
  if (forcedTier !== "auto") return forcedTier;
  if (!card || card.reps === 0 || card.weaknessScore >= 65) {
    return "audio_blitz";
  }
  if (card.reps <= 2 || card.stability < 3) {
    return "context_cloze";
  }
  return "active_recall";
}

export function buildMaskedChunkHint(chunk: string): string {
  return chunk
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return word;
      return `${word[0]}${"_".repeat(word.length - 1)}`;
    })
    .join(" ");
}

export function evaluateVocabRecallMatch(
  input: string,
  targetChunk: string
): { isMatch: boolean; accuracyPct: number } {
  const normInput = normalizePhrase(input);
  const normTarget = normalizePhrase(targetChunk);
  if (!normInput || !normTarget) {
    return { isMatch: false, accuracyPct: 0 };
  }
  if (normInput === normTarget || normInput.includes(normTarget)) {
    return { isMatch: true, accuracyPct: 100 };
  }

  const targetTokens = normTarget.split(" ").filter(Boolean);
  const inputTokens = normInput.split(" ").filter(Boolean);
  if (targetTokens.length === 0) {
    return { isMatch: false, accuracyPct: 0 };
  }

  let matched = 0;
  for (const t of targetTokens) {
    if (inputTokens.some((inp) => tokenMatches(t, inp))) {
      matched++;
    }
  }

  const accuracyPct = Math.round((matched / targetTokens.length) * 100);
  return {
    isMatch: accuracyPct >= 80,
    accuracyPct,
  };
}

export function createVocabRound(
  entry: VocabChunkEntry,
  options: CreateVocabRoundOptions = {}
): VocabRoundState {
  const tier = selectVocabDrillTier(options.card, options.tier ?? "auto");
  const timeLimitMs = options.timeLimitMs ?? DEFAULT_TIME_LIMITS[tier];
  const seed = options.seed ?? `${entry.id}-${tier}`;

  let choices: VocabChoice[] = [];
  if (tier === "audio_blitz") {
    const raw: VocabChoice[] = [
      { id: "v-correct", text: entry.meaningVi, isCorrect: true },
      ...entry.distractorMeaningsVi.slice(0, 3).map((text, idx) => ({
        id: `v-d-${idx}`,
        text,
        isCorrect: false,
      })),
    ];
    choices = deterministicShuffle(raw, seed);
  } else if (tier === "context_cloze") {
    const raw: VocabChoice[] = [
      { id: "v-correct", text: entry.chunk, isCorrect: true },
      ...entry.distractorChunks.slice(0, 3).map((text, idx) => ({
        id: `v-d-${idx}`,
        text,
        isCorrect: false,
      })),
    ];
    choices = deterministicShuffle(raw, seed);
  }

  return {
    entry,
    tier,
    choices,
    selectedChoiceId: null,
    recallInput: "",
    maskedPrompt: buildMaskedChunkHint(entry.chunk),
    timeLimitMs,
    remainingMs: timeLimitMs,
    replayCount: 0,
    hintUsed: false,
    status: "playing",
    evaluation: null,
  };
}

export function selectVocabChoice(
  state: VocabRoundState,
  choiceId: string
): VocabRoundState {
  if (state.status !== "playing") return state;
  if (!state.choices.some((c) => c.id === choiceId)) return state;
  return {
    ...state,
    selectedChoiceId: choiceId,
  };
}

export function setVocabRecallInput(
  state: VocabRoundState,
  value: string
): VocabRoundState {
  if (state.status !== "playing") return state;
  return {
    ...state,
    recallInput: value,
  };
}

export function recordVocabReplay(state: VocabRoundState): VocabRoundState {
  return {
    ...state,
    replayCount: state.replayCount + 1,
  };
}

export function revealVocabHint(state: VocabRoundState): VocabRoundState {
  if (state.hintUsed) return state;
  return {
    ...state,
    hintUsed: true,
  };
}

export function tickVocabTimer(
  state: VocabRoundState,
  deltaMs: number
): VocabRoundState {
  if (state.status !== "playing") return state;
  return {
    ...state,
    remainingMs: Math.max(0, state.remainingMs - Math.max(0, deltaMs)),
  };
}

export function evaluateVocabSubmission(
  state: VocabRoundState,
  currentCombo: number,
  options: { timedOut?: boolean } = {}
): VocabRoundState {
  if (state.status !== "playing") return state;

  const timedOut = options.timedOut ?? false;
  let isCorrect = false;
  let accuracyPct = 0;
  let selectedText: string | null = null;
  let correctText =
    state.tier === "audio_blitz" ? state.entry.meaningVi : state.entry.chunk;

  if (state.tier === "active_recall") {
    const trimmed = state.recallInput.trim();
    selectedText = trimmed || null;
    const match = evaluateVocabRecallMatch(trimmed, state.entry.chunk);
    isCorrect = match.isMatch;
    accuracyPct = match.accuracyPct;
    correctText = state.entry.chunk;
  } else {
    const selectedChoice = state.selectedChoiceId
      ? (state.choices.find((c) => c.id === state.selectedChoiceId) ?? null)
      : null;
    selectedText = selectedChoice?.text ?? null;
    // Fair buzzer grading: if the learner already picked the right option before 0.0s, count it!
    isCorrect = Boolean(selectedChoice?.isCorrect);
    accuracyPct = isCorrect ? 100 : 0;
  }

  const effectiveTimedOut = timedOut && !isCorrect;
  const responseMs = Math.max(0, state.timeLimitMs - state.remainingMs);
  const remainingRatio =
    state.timeLimitMs > 0 ? state.remainingMs / state.timeLimitMs : 0;

  const basePoints = isCorrect ? TIER_BASE_POINTS[state.tier] : 0;
  const speedBonus = isCorrect && !timedOut ? Math.round(remainingRatio * 45) : 0;
  const hintPenalty = state.hintUsed && isCorrect ? 20 : 0;
  const nextCombo = isCorrect ? currentCombo + 1 : 0;
  const comboMultiplier = isCorrect
    ? Math.round((1 + Math.min(nextCombo, 10) * 0.15) * 100) / 100
    : 1;

  const totalScore = Math.max(
    0,
    Math.round((basePoints + speedBonus - hintPenalty) * comboMultiplier)
  );
  const xpDelta = isCorrect ? Math.max(15, Math.round(totalScore / 5)) : 5;

  const inferredFsrsRating = inferFsrsRatingFromGameplay({
    isCorrect,
    timedOut: effectiveTimedOut,
    replayCount: state.replayCount,
    responseMs,
    targetResponseMs: state.tier === "active_recall" ? 11_000 : 7_500,
    comboStreak: nextCombo,
    hintUsed: state.hintUsed,
  });

  const evaluation: VocabEvaluation = {
    isCorrect,
    timedOut: effectiveTimedOut,
    tier: state.tier,
    selectedText,
    correctText,
    accuracyPct,
    basePoints,
    speedBonus,
    hintPenalty,
    comboMultiplier,
    totalScore,
    xpDelta,
    nextCombo,
    inferredFsrsRating,
    weakPhenomena: isCorrect ? [] : [state.entry.phenomenonTag],
  };

  return {
    ...state,
    status: effectiveTimedOut ? "timeout" : "submitted",
    evaluation,
  };
}

export function synthesizeCustomVocabEntryFromCard(
  card: FsrsCard,
  fallbackPool: VocabChunkEntry[]
): VocabChunkEntry {
  const distractorChunks = fallbackPool
    .filter((item) => normalizePhrase(item.chunk) !== normalizePhrase(card.targetText))
    .slice(0, 3)
    .map((item) => item.chunk);
  const distractorMeaningsVi = fallbackPool
    .filter((item) => item.meaningVi !== card.contextVi)
    .slice(0, 3)
    .map((item) => item.meaningVi);

  return {
    id: card.clipId,
    slug: card.clipSlug,
    chunk: card.targetText,
    ipa: card.targetIpa,
    connectedSpeechNoteVi: card.contextVi,
    meaningVi: card.contextVi.slice(0, 90),
    nuanceVi: "Cụm từ bạn tự lưu từ màn chơi thực chiến.",
    exampleEn: `Use "${card.targetText}" naturally when speaking.`,
    exampleVi: card.contextVi,
    exampleBlanked: `Use "___" naturally when speaking.`,
    accent: "US",
    difficultyCefr: "B2",
    topic: "everyday",
    phenomenonTag: card.phenomenonTag,
    distractorChunks:
      distractorChunks.length === 3
        ? distractorChunks
        : ["figure it out", "cut corners", "sort it out"],
    distractorMeaningsVi:
      distractorMeaningsVi.length === 3
        ? distractorMeaningsVi
        : [
            "bỏ qua không xử lý",
            "dời lịch sang hôm sau",
            "giữ nguyên hiện trạng",
          ],
  };
}

export function selectVocabSprintSession(
  catalog: VocabChunkEntry[],
  fsrsCards: FsrsCard[],
  options: {
    topic?: VocabTopic | "ALL" | "SAVED" | "BOSS";
    count?: number;
    slug?: string;
    now?: Date;
  } = {}
): VocabChunkEntry[] {
  const { topic = "ALL", count = 8, slug, now = new Date() } = options;
  const cardByClipId = new Map(fsrsCards.map((c) => [c.clipId, c]));
  const catalogBySlug = new Map(catalog.map((e) => [e.slug, e]));
  const catalogById = new Map(catalog.map((e) => [e.id, e]));

  if (slug) {
    const match = catalogBySlug.get(slug);
    if (match) return [match];
    const customCard = fsrsCards.find((c) => c.clipSlug === slug);
    if (customCard) return [synthesizeCustomVocabEntryFromCard(customCard, catalog)];
    return [];
  }

  let pool: VocabChunkEntry[] = [];
  if (topic === "SAVED" || topic === "BOSS") {
    const vocabCards = fsrsCards.filter((c) => c.cardType === "vocab_chunk");
    const customEntries = vocabCards
      .map((c) => catalogById.get(c.clipId) ?? synthesizeCustomVocabEntryFromCard(c, catalog));
    pool = customEntries.length > 0 ? customEntries : [...catalog];
  } else if (topic === "ALL") {
    pool = [...catalog];
  } else {
    pool = catalog.filter((entry) => entry.topic === topic);
  }

  const nowMs = now.getTime();
  pool.sort((a, b) => {
    const cardA = cardByClipId.get(a.id);
    const cardB = cardByClipId.get(b.id);
    const dueA = cardA && new Date(cardA.dueAt).getTime() <= nowMs ? 1 : 0;
    const dueB = cardB && new Date(cardB.dueAt).getTime() <= nowMs ? 1 : 0;
    if (dueA !== dueB) return dueB - dueA;

    const weakA = cardA?.weaknessScore ?? 45;
    const weakB = cardB?.weaknessScore ?? 45;
    if (topic === "BOSS" && Math.abs(weakA - weakB) > 0.5) return weakB - weakA;

    const repsA = cardA?.reps ?? 0;
    const repsB = cardB?.reps ?? 0;
    if (repsA !== repsB) return repsA - repsB;
    return a.id.localeCompare(b.id);
  });

  return pool.slice(0, Math.max(1, count));
}
