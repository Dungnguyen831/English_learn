import type { FsrsRating, MediaClip, PhenomenonType } from "../../entities/types";

export type ShadowingPaceZone =
  | "too_slow"
  | "slightly_slow"
  | "on_beat"
  | "slightly_fast"
  | "too_fast";

export interface ShadowingWordMatch {
  index: number;
  text: string;
  ipa: string;
  isFunctionWord: boolean;
  matched: boolean;
}

export interface ShadowingEvaluation {
  passed: boolean;
  overallScore: number;
  keywordCoveragePct: number;
  contentCoveragePct: number;
  rhythmScore: number;
  userWpm: number;
  targetWpm: number;
  paceRatio: number;
  paceZone: ShadowingPaceZone;
  spokenDurationMs: number;
  spokenText: string;
  wordMatches: ShadowingWordMatch[];
  matchedCount: number;
  totalWords: number;
  totalScore: number;
  xpDelta: number;
  nextCombo: number;
  inferredFsrsRating: FsrsRating;
  weakPhenomena: PhenomenonType[];
}

export interface EvaluateShadowingInput {
  clip: MediaClip;
  spokenText: string;
  spokenDurationMs: number;
  replayCount: number;
  currentCombo: number;
}

const CONTRACTION_EXPANSIONS: Array<[string, string]> = [
  ["going to", "gonna"],
  ["want to", "wanna"],
  ["would have", "wouldve"],
  ["would of", "wouldve"],
  ["kind of", "kinda"],
  ["give me", "gimme"],
  ["let me", "lemme"],
  ["you would", "youd"],
  ["you had", "youd"],
  ["it is", "its"],
  ["do not", "dont"],
  ["did not", "didnt"],
  ["could have", "couldve"],
  ["should have", "shouldve"],
  ["didja", "did you"],
  ["whaddaya", "what are you"],
  ["got to", "gotta"],
  ["gotta", "got to"],
];

function canonicalizeText(raw: string): string[] {
  let cleaned = raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[']/g, "")
    .replace(/[.,!?;:"()—–-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return [];

  for (const [source, target] of CONTRACTION_EXPANSIONS) {
    const pattern = new RegExp(`\\b${source}\\b`, "g");
    cleaned = cleaned.replace(pattern, target);
  }

  return cleaned.split(" ").filter(Boolean);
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

function tokensMatch(expected: string, spoken: string): boolean {
  if (expected === spoken) return true;
  // Treat common homophones / ASR phonetic slips gently
  if (expected === "gonna" && spoken === "going") return true;
  if (expected === "wanna" && spoken === "want") return true;
  if (expected === "wouldve" && spoken === "would") return true;
  if (Math.min(expected.length, spoken.length) >= 4) {
    return levenshtein(expected, spoken) <= 1;
  }
  return false;
}

function classifyPaceZone(paceRatio: number): ShadowingPaceZone {
  if (paceRatio < 0.65) return "too_slow";
  if (paceRatio < 0.82) return "slightly_slow";
  if (paceRatio <= 1.2) return "on_beat";
  if (paceRatio <= 1.38) return "slightly_fast";
  return "too_fast";
}

function computeRhythmScore(userWpm: number, targetWpm: number): number {
  if (userWpm <= 0 || targetWpm <= 0) return 0;
  const ratio = userWpm / targetWpm;
  if (ratio >= 0.88 && ratio <= 1.14) return 100;
  const distance = ratio < 0.88 ? 0.88 - ratio : ratio - 1.14;
  return Math.max(10, Math.min(100, Math.round(100 - distance * 145)));
}

export function evaluateShadowingAttempt(
  input: EvaluateShadowingInput
): ShadowingEvaluation {
  const { clip, spokenText, spokenDurationMs, replayCount, currentCombo } = input;
  const expectedWords = clip.transcript.words;
  const targetWpm = Math.max(80, clip.speechRateWpm);

  const canonicalSpoken = canonicalizeText(spokenText);
  const spokenWordCount = canonicalSpoken.length;

  const safeDurationMs = Math.max(0, Math.round(spokenDurationMs));
  const userWpm =
    spokenWordCount === 0 || safeDurationMs < 350
      ? 0
      : Math.min(320, Math.round(spokenWordCount / (safeDurationMs / 60_000)));

  const paceRatio =
    targetWpm > 0 ? Math.round((userWpm / targetWpm) * 100) / 100 : 0;
  const paceZone = classifyPaceZone(paceRatio);
  const rhythmScore = computeRhythmScore(userWpm, targetWpm);

  let spokenCursor = 0;
  const wordMatches: ShadowingWordMatch[] = expectedWords.map((word) => {
    const expTokens = canonicalizeText(word.text);
    const expToken = expTokens[0] ?? word.normalized.toLowerCase();

    let matched = false;
    const lookaheadLimit = Math.min(canonicalSpoken.length, spokenCursor + 4);
    for (let j = spokenCursor; j < lookaheadLimit; j++) {
      if (tokensMatch(expToken, canonicalSpoken[j]!)) {
        matched = true;
        spokenCursor = j + 1;
        break;
      }
    }

    // Also allow small unordered recall fallback for skipped contractions
    if (!matched) {
      for (let j = 0; j < canonicalSpoken.length; j++) {
        if (tokensMatch(expToken, canonicalSpoken[j]!)) {
          matched = true;
          break;
        }
      }
    }

    return {
      index: word.index,
      text: word.text,
      ipa: word.ipa,
      isFunctionWord: word.isFunctionWord,
      matched,
    };
  });

  const totalWords = wordMatches.length;
  const matchedCount = wordMatches.filter((w) => w.matched).length;

  const contentWords = wordMatches.filter((w) => !w.isFunctionWord);
  const functionWords = wordMatches.filter((w) => w.isFunctionWord);

  const contentCoveragePct =
    contentWords.length === 0
      ? totalWords === 0
        ? 0
        : Math.round((matchedCount / totalWords) * 100)
      : Math.round(
          (contentWords.filter((w) => w.matched).length / contentWords.length) *
            100
        );

  const functionCoveragePct =
    functionWords.length === 0
      ? contentCoveragePct
      : Math.round(
          (functionWords.filter((w) => w.matched).length /
            functionWords.length) *
            100
        );

  const keywordCoveragePct =
    contentWords.length > 0 && functionWords.length > 0
      ? Math.round(contentCoveragePct * 0.65 + functionCoveragePct * 0.35)
      : totalWords === 0
        ? 0
        : Math.round((matchedCount / totalWords) * 100);

  const overallScore =
    spokenWordCount === 0
      ? 0
      : Math.round(keywordCoveragePct * 0.68 + rhythmScore * 0.32);

  const passed = overallScore >= 72 && keywordCoveragePct >= 60;
  const nextCombo = passed ? currentCombo + 1 : 0;
  const comboMultiplier = passed
    ? Math.round((1 + Math.min(nextCombo, 10) * 0.15) * 100) / 100
    : 1;

  const totalScore = passed
    ? Math.round(overallScore * 1.4 * comboMultiplier)
    : Math.round(overallScore * 0.4);
  const xpDelta = passed ? Math.max(18, Math.round(totalScore / 5)) : 6;

  let inferredFsrsRating: FsrsRating;
  if (overallScore >= 90 && paceZone === "on_beat" && replayCount <= 1) {
    inferredFsrsRating = 4;
  } else if (passed) {
    inferredFsrsRating = 3;
  } else if (overallScore >= 55) {
    inferredFsrsRating = 2;
  } else {
    inferredFsrsRating = 1;
  }

  const weakPhenomena: PhenomenonType[] = passed
    ? []
    : Array.from(new Set(clip.tags));

  return {
    passed,
    overallScore,
    keywordCoveragePct,
    contentCoveragePct,
    rhythmScore,
    userWpm,
    targetWpm,
    paceRatio,
    paceZone,
    spokenDurationMs: safeDurationMs,
    spokenText: spokenText.trim(),
    wordMatches,
    matchedCount,
    totalWords,
    totalScore,
    xpDelta,
    nextCombo,
    inferredFsrsRating,
    weakPhenomena,
  };
}
