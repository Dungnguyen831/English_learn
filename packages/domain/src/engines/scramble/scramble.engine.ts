import type {
  ConnectedSpeechFeature,
  DistractorOption,
  FsrsRating,
  MediaClip,
  PhenomenonType,
} from "../../entities/types";
import { inferFsrsRatingFromGameplay } from "../fsrs/fsrs.engine";

export interface ScrambleTile {
  id: string;
  text: string;
  normalized: string;
  ipa: string;
  isDistractor: boolean;
  distractorReasonVi?: string;
  targetWordIndex: number; // -1 for distractor
}

export interface SlotEvaluation {
  position: number;
  tile: ScrambleTile | null;
  expectedText: string;
  expectedIpa: string;
  isCorrect: boolean;
  isDistractorMistake: boolean;
  distractorReasonVi?: string;
}

export interface ScrambleEvaluation {
  isPerfect: boolean;
  timedOut: boolean;
  correctCount: number;
  totalExpected: number;
  accuracyPct: number;
  basePoints: number;
  speedBonus: number;
  hintPenalty: number;
  comboMultiplier: number;
  totalScore: number;
  xpDelta: number;
  nextCombo: number;
  inferredFsrsRating: FsrsRating;
  slotResults: SlotEvaluation[];
  distractorsPicked: ScrambleTile[];
  weakPhenomena: PhenomenonType[];
}

export interface ScrambleRoundState {
  clip: MediaClip;
  expectedTexts: string[];
  expectedNormalized: string[];
  bankTiles: ScrambleTile[];
  selectedTileIds: string[];
  timeLimitMs: number;
  remainingMs: number;
  replayCount: number;
  hintUsed: boolean;
  status: "playing" | "submitted" | "timeout";
  evaluation: ScrambleEvaluation | null;
}

export interface WaveformHighlightRange {
  id: string;
  startRatio: number;
  endRatio: number;
  label: string;
  phenomenon: PhenomenonType;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeToken(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:"'()—–-]+/g, "")
    .trim();
}

export function deterministicShuffle<T>(items: T[], seedInput: string | number): T[] {
  const seed = typeof seedInput === "number" ? seedInput : hashString(seedInput);
  const rand = mulberry32(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export interface CreateScrambleRoundOptions {
  seed?: string | number;
  maxDistractors?: number;
  timeLimitMs?: number;
}

export function createScrambleRound(
  clip: MediaClip,
  options: CreateScrambleRoundOptions = {}
): ScrambleRoundState {
  const wordTokens = clip.transcript.words;
  const maxDistractors = options.maxDistractors ?? 3;
  const timeLimitMs =
    options.timeLimitMs ?? Math.max(24_000, wordTokens.length * 3_500);

  const wordTiles: ScrambleTile[] = wordTokens.map((w) => ({
    id: `w-${w.index}`,
    text: w.text,
    normalized: normalizeToken(w.text),
    ipa: w.ipa,
    isDistractor: false,
    targetWordIndex: w.index,
  }));

  const distractorSlice: DistractorOption[] = clip.transcript.distractors.slice(
    0,
    maxDistractors
  );
  const distractorTiles: ScrambleTile[] = distractorSlice.map((d, idx) => ({
    id: `d-${idx}`,
    text: d.text,
    normalized: normalizeToken(d.text),
    ipa: d.ipa,
    isDistractor: true,
    distractorReasonVi: d.reasonVi,
    targetWordIndex: -1,
  }));

  const seed = options.seed ?? clip.id;
  const shuffled = deterministicShuffle(
    [...wordTiles, ...distractorTiles],
    seed
  );

  return {
    clip,
    expectedTexts: wordTokens.map((w) => w.text),
    expectedNormalized: wordTokens.map((w) => normalizeToken(w.text)),
    bankTiles: shuffled,
    selectedTileIds: [],
    timeLimitMs,
    remainingMs: timeLimitMs,
    replayCount: 0,
    hintUsed: false,
    status: "playing",
    evaluation: null,
  };
}

export function selectTile(
  state: ScrambleRoundState,
  tileId: string
): ScrambleRoundState {
  if (state.status !== "playing") return state;
  if (state.selectedTileIds.includes(tileId)) return state;
  if (state.selectedTileIds.length >= state.expectedTexts.length) return state;
  const exists = state.bankTiles.some((t) => t.id === tileId);
  if (!exists) return state;

  return {
    ...state,
    selectedTileIds: [...state.selectedTileIds, tileId],
  };
}

export function removeTileAt(
  state: ScrambleRoundState,
  position: number
): ScrambleRoundState {
  if (state.status !== "playing") return state;
  if (position < 0 || position >= state.selectedTileIds.length) return state;

  return {
    ...state,
    selectedTileIds: state.selectedTileIds.filter((_, idx) => idx !== position),
  };
}

export function removeLastTile(state: ScrambleRoundState): ScrambleRoundState {
  if (state.status !== "playing" || state.selectedTileIds.length === 0) {
    return state;
  }
  return {
    ...state,
    selectedTileIds: state.selectedTileIds.slice(0, -1),
  };
}

export function clearSelectedTiles(
  state: ScrambleRoundState
): ScrambleRoundState {
  if (state.status !== "playing" || state.selectedTileIds.length === 0) {
    return state;
  }
  return {
    ...state,
    selectedTileIds: [],
  };
}

export function recordReplay(state: ScrambleRoundState): ScrambleRoundState {
  return {
    ...state,
    replayCount: state.replayCount + 1,
  };
}

export function revealHint(state: ScrambleRoundState): ScrambleRoundState {
  if (state.hintUsed) return state;
  return {
    ...state,
    hintUsed: true,
  };
}

export function tickScrambleTimer(
  state: ScrambleRoundState,
  deltaMs: number
): ScrambleRoundState {
  if (state.status !== "playing") return state;
  const nextRemaining = Math.max(0, state.remainingMs - Math.max(0, deltaMs));
  return {
    ...state,
    remainingMs: nextRemaining,
  };
}

export function evaluateScrambleSubmission(
  state: ScrambleRoundState,
  currentCombo: number,
  options: { timedOut?: boolean } = {}
): ScrambleRoundState {
  if (state.status !== "playing") return state;

  const timedOut = options.timedOut ?? false;
  const tileById = new Map(state.bankTiles.map((t) => [t.id, t]));
  const expectedWords = state.clip.transcript.words;

  const slotResults: SlotEvaluation[] = expectedWords.map((expected, pos) => {
    const selectedId = state.selectedTileIds[pos];
    const tile = selectedId ? (tileById.get(selectedId) ?? null) : null;
    const isCorrect =
      tile !== null &&
      normalizeToken(tile.text) === normalizeToken(expected.text);

    return {
      position: pos,
      tile,
      expectedText: expected.text,
      expectedIpa: expected.ipa,
      isCorrect,
      isDistractorMistake: tile !== null && tile.isDistractor,
      distractorReasonVi:
        tile !== null && tile.isDistractor ? tile.distractorReasonVi : undefined,
    };
  });

  const correctCount = slotResults.filter((s) => s.isCorrect).length;
  const totalExpected = expectedWords.length;
  const isPerfect = totalExpected > 0 && correctCount === totalExpected;
  const effectiveTimedOut = timedOut && !isPerfect;
  const accuracyPct =
    totalExpected === 0 ? 0 : Math.round((correctCount / totalExpected) * 100);

  const distractorsPicked = slotResults
    .filter((s) => s.isDistractorMistake && s.tile !== null)
    .map((s) => s.tile!);

  const responseMs = Math.max(0, state.timeLimitMs - state.remainingMs);
  const targetResponseMs = Math.max(10_000, Math.round(state.timeLimitMs * 0.55));
  const remainingRatio =
    state.timeLimitMs > 0 ? state.remainingMs / state.timeLimitMs : 0;

  const basePoints = isPerfect ? 100 : Math.round(correctCount * 10);
  const speedBonus = isPerfect && !timedOut ? Math.round(remainingRatio * 50) : 0;
  const hintPenalty = state.hintUsed && isPerfect ? 20 : 0;
  const nextCombo = isPerfect ? currentCombo + 1 : 0;
  const comboMultiplier = isPerfect
    ? Math.round((1 + Math.min(nextCombo, 10) * 0.15) * 100) / 100
    : 1;

  const totalScore = Math.max(
    0,
    Math.round((basePoints + speedBonus - hintPenalty) * comboMultiplier)
  );
  const xpDelta = isPerfect ? Math.max(15, Math.round(totalScore / 6)) : 5;

  const inferredFsrsRating = inferFsrsRatingFromGameplay({
    isCorrect: isPerfect,
    timedOut: effectiveTimedOut,
    replayCount: state.replayCount,
    responseMs,
    targetResponseMs,
    comboStreak: nextCombo,
    hintUsed: state.hintUsed,
  });

  const weakPhenomena: PhenomenonType[] = isPerfect
    ? []
    : Array.from(new Set(state.clip.tags));

  const evaluation: ScrambleEvaluation = {
    isPerfect,
    timedOut: effectiveTimedOut,
    correctCount,
    totalExpected,
    accuracyPct,
    basePoints,
    speedBonus,
    hintPenalty,
    comboMultiplier,
    totalScore,
    xpDelta,
    nextCombo,
    inferredFsrsRating,
    slotResults,
    distractorsPicked,
    weakPhenomena,
  };

  return {
    ...state,
    status: effectiveTimedOut ? "timeout" : "submitted",
    evaluation,
  };
}

export function getWaveformHighlightRanges(
  clip: MediaClip
): WaveformHighlightRange[] {
  const duration = Math.max(1, clip.durationMs);
  const wordByIndex = new Map(clip.transcript.words.map((w) => [w.index, w]));

  return clip.transcript.connectedSpeechFeatures.flatMap(
    (feature: ConnectedSpeechFeature) => {
      const tokens = feature.spanWordIndices
        .map((idx) => wordByIndex.get(idx))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));
      if (tokens.length === 0) return [];
      const startMs = Math.min(...tokens.map((t) => t.startMs));
      const endMs = Math.max(...tokens.map((t) => t.endMs));
      return [
        {
          id: feature.id,
          startRatio: Math.max(0, Math.min(1, startMs / duration)),
          endRatio: Math.max(0, Math.min(1, endMs / duration)),
          label: `${feature.writtenForm} → ${feature.ipaSpoken}`,
          phenomenon: feature.phenomenon,
        },
      ];
    }
  );
}
