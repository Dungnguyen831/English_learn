import type {
  ConnectedSpeechFeature,
  FsrsRating,
  MediaClip,
  PhenomenonType,
} from "../../entities/types";
import { inferFsrsRatingFromGameplay } from "../fsrs/fsrs.engine";
import { deterministicShuffle } from "../scramble/scramble.engine";

export interface SniperChoice {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface SniperFocusWindow {
  startMs: number;
  endMs: number;
  startRatio: number;
  endRatio: number;
}

export interface SniperEvaluation {
  isCorrect: boolean;
  timedOut: boolean;
  selectedChoiceId: string | null;
  selectedText: string | null;
  correctChoiceId: string;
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

export interface SniperRoundState {
  clip: MediaClip;
  targetFeature: ConnectedSpeechFeature;
  beforeWords: string[];
  blankWordCount: number;
  afterWords: string[];
  focusWindow: SniperFocusWindow;
  choices: SniperChoice[];
  selectedChoiceId: string | null;
  timeLimitMs: number;
  remainingMs: number;
  replayCount: number;
  focusReplayCount: number;
  hintUsed: boolean;
  status: "playing" | "submitted" | "timeout";
  evaluation: SniperEvaluation | null;
}

export interface CreateSniperRoundOptions {
  featureIndex?: number;
  seed?: string | number;
  timeLimitMs?: number;
}

function stripOuterPunctuation(text: string): string {
  return text.replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, "").trim();
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:"()—–-]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function synthesizeFallbackDistractors(
  correctPhrase: string,
  clip: MediaClip
): string[] {
  const candidates: string[] = [];
  const lower = correctPhrase.toLowerCase();
  const replacementMap: Record<string, string[]> = {
    "what are you": ["what do you", "water you", "where are you"],
    "did you": ["do you", "didn't you", "did she"],
    "would've": ["would of", "wouldn't have", "should've"],
    "let me": ["lend me", "left me", "let him"],
    "kind of": ["can't have", "count of", "kept up"],
    "not as": ["noticed", "not us", "knows as"],
    "give me": ["get me", "keep me", "gave me"],
    "don't tell": ["don't sell", "didn't tell", "don't yell"],
  };
  if (replacementMap[lower]) {
    candidates.push(...replacementMap[lower]);
  }
  for (const d of clip.transcript.distractors) {
    if (candidates.length >= 3) break;
    candidates.push(d.text);
  }
  const generic = ["didn't you", "could've", "let us", "not us"];
  for (const g of generic) {
    if (candidates.length >= 3) break;
    if (normalizePhrase(g) !== normalizePhrase(correctPhrase)) {
      candidates.push(g);
    }
  }
  return candidates.slice(0, 3);
}

export function createSniperRound(
  clip: MediaClip,
  options: CreateSniperRoundOptions = {}
): SniperRoundState {
  const features = clip.transcript.connectedSpeechFeatures;
  const words = clip.transcript.words;
  const featureIdx = Math.max(
    0,
    Math.min(Math.max(0, features.length - 1), options.featureIndex ?? 0)
  );

  const fallbackFeature: ConnectedSpeechFeature = {
    id: `${clip.id}-fallback`,
    spanWordIndices: words.slice(0, Math.min(2, words.length)).map((w) => w.index),
    writtenForm: words
      .slice(0, Math.min(2, words.length))
      .map((w) => stripOuterPunctuation(w.text))
      .join(" "),
    spokenApprox: words
      .slice(0, Math.min(2, words.length))
      .map((w) => w.text)
      .join(" "),
    ipaSpoken: clip.transcript.fullIpa,
    phenomenon: clip.tags[0] ?? "reduction",
    explanationVi: clip.transcript.viMeaning,
  };

  const targetFeature = features[featureIdx] ?? fallbackFeature;
  const sortedIndices = [...targetFeature.spanWordIndices].sort((a, b) => a - b);
  const minSpan = sortedIndices[0] ?? 0;
  const maxSpan = sortedIndices[sortedIndices.length - 1] ?? minSpan;

  const spanTokens = words.filter((w) => w.index >= minSpan && w.index <= maxSpan);
  const derivedPhrase = spanTokens
    .map((w) => stripOuterPunctuation(w.text))
    .filter(Boolean)
    .join(" ");
  const correctPhrase = derivedPhrase || targetFeature.writtenForm;

  const beforeWords = words.filter((w) => w.index < minSpan).map((w) => w.text);
  const afterWords = words.filter((w) => w.index > maxSpan).map((w) => w.text);

  const durationMs = Math.max(1, clip.durationMs);
  const rawStart =
    spanTokens.length > 0 ? Math.min(...spanTokens.map((t) => t.startMs)) : 0;
  const rawEnd =
    spanTokens.length > 0 ? Math.max(...spanTokens.map((t) => t.endMs)) : durationMs;

  const startMs = Math.max(0, Math.min(durationMs, rawStart - 140));
  const endMs = Math.max(
    Math.min(durationMs, startMs + 280),
    Math.min(durationMs, rawEnd + 180)
  );
  const focusWindow: SniperFocusWindow = {
    startMs,
    endMs,
    startRatio: Math.max(0, Math.min(1, startMs / durationMs)),
    endRatio: Math.max(0, Math.min(1, endMs / durationMs)),
  };

  const seenNormalized = new Set<string>([normalizePhrase(correctPhrase)]);
  const rawDistractors = [
    ...(targetFeature.sniperDistractors ?? []),
    ...synthesizeFallbackDistractors(correctPhrase, clip),
  ];
  const uniqueDistractors: string[] = [];
  for (const cand of rawDistractors) {
    const trimmed = cand.trim();
    const norm = normalizePhrase(trimmed);
    if (!trimmed || seenNormalized.has(norm)) continue;
    seenNormalized.add(norm);
    uniqueDistractors.push(trimmed);
    if (uniqueDistractors.length === 3) break;
  }

  const baseChoices: SniperChoice[] = [
    { id: "c-correct", text: correctPhrase, isCorrect: true },
    ...uniqueDistractors.map((text, idx) => ({
      id: `c-d-${idx}`,
      text,
      isCorrect: false,
    })),
  ];

  const seed = options.seed ?? `${clip.id}-${targetFeature.id}`;
  const choices = deterministicShuffle(baseChoices, seed);
  const timeLimitMs = options.timeLimitMs ?? 25_000;

  return {
    clip,
    targetFeature,
    beforeWords,
    blankWordCount: Math.max(1, sortedIndices.length),
    afterWords,
    focusWindow,
    choices,
    selectedChoiceId: null,
    timeLimitMs,
    remainingMs: timeLimitMs,
    replayCount: 0,
    focusReplayCount: 0,
    hintUsed: false,
    status: "playing",
    evaluation: null,
  };
}

export function selectSniperChoice(
  state: SniperRoundState,
  choiceId: string
): SniperRoundState {
  if (state.status !== "playing") return state;
  if (!state.choices.some((c) => c.id === choiceId)) return state;
  return {
    ...state,
    selectedChoiceId: choiceId,
  };
}

export function recordSniperReplay(
  state: SniperRoundState,
  isFocusWindow = false
): SniperRoundState {
  return {
    ...state,
    replayCount: isFocusWindow ? state.replayCount : state.replayCount + 1,
    focusReplayCount: isFocusWindow
      ? state.focusReplayCount + 1
      : state.focusReplayCount,
  };
}

export function revealSniperHint(state: SniperRoundState): SniperRoundState {
  if (state.hintUsed) return state;
  return {
    ...state,
    hintUsed: true,
  };
}

export function tickSniperTimer(
  state: SniperRoundState,
  deltaMs: number
): SniperRoundState {
  if (state.status !== "playing") return state;
  return {
    ...state,
    remainingMs: Math.max(0, state.remainingMs - Math.max(0, deltaMs)),
  };
}

export function evaluateSniperSubmission(
  state: SniperRoundState,
  currentCombo: number,
  options: { timedOut?: boolean } = {}
): SniperRoundState {
  if (state.status !== "playing") return state;

  const timedOut = options.timedOut ?? false;
  const correctChoice =
    state.choices.find((c) => c.isCorrect) ?? state.choices[0]!;
  const selectedChoice = state.selectedChoiceId
    ? (state.choices.find((c) => c.id === state.selectedChoiceId) ?? null)
    : null;
  // If the learner already selected the right answer before the buzzer, grade it fairly as correct!
  const isCorrect = Boolean(selectedChoice?.isCorrect);
  const effectiveTimedOut = timedOut && !isCorrect;

  const responseMs = Math.max(0, state.timeLimitMs - state.remainingMs);
  const remainingRatio =
    state.timeLimitMs > 0 ? state.remainingMs / state.timeLimitMs : 0;

  const basePoints = isCorrect ? 100 : 0;
  const speedBonus = isCorrect && !timedOut ? Math.round(remainingRatio * 50) : 0;
  const hintPenalty = state.hintUsed && isCorrect ? 25 : 0;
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
    replayCount: state.replayCount + Math.floor(state.focusReplayCount / 2),
    responseMs,
    targetResponseMs: 8_500,
    comboStreak: nextCombo,
    hintUsed: state.hintUsed,
  });

  const weakPhenomena: PhenomenonType[] = isCorrect
    ? []
    : [state.targetFeature.phenomenon];

  const evaluation: SniperEvaluation = {
    isCorrect,
    timedOut: effectiveTimedOut,
    selectedChoiceId: state.selectedChoiceId,
    selectedText: selectedChoice?.text ?? null,
    correctChoiceId: correctChoice.id,
    correctText: correctChoice.text,
    accuracyPct: isCorrect ? 100 : 0,
    basePoints,
    speedBonus,
    hintPenalty,
    comboMultiplier,
    totalScore,
    xpDelta,
    nextCombo,
    inferredFsrsRating,
    weakPhenomena,
  };

  return {
    ...state,
    status: effectiveTimedOut ? "timeout" : "submitted",
    evaluation,
  };
}
