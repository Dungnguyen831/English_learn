import { describe, expect, it } from "vitest";
import type { MediaClip } from "../../entities/types";
import {
  clearSelectedTiles,
  createScrambleRound,
  evaluateScrambleSubmission,
  getWaveformHighlightRanges,
  recordReplay,
  removeLastTile,
  revealHint,
  selectTile,
  tickScrambleTimer,
} from "./scramble.engine";

const sampleClip: MediaClip = {
  id: "clip-sample-1",
  slug: "wait-what-are-you-gonna-do",
  title: "What are you gonna do?",
  sourceType: "series",
  sourceName: "Sample Show",
  sceneTimestamp: "00:12",
  accent: "US",
  difficultyCefr: "B2",
  speechRateWpm: 170,
  durationMs: 4000,
  waveformPeaks: [0.3, 0.8, 0.5, 0.9],
  tags: ["flap_t", "reduction"],
  isPremium: false,
  transcript: {
    fullText: "Wait, what are you gonna do?",
    fullIpa: "/weɪt ˈwʌɾəjə ˈɡənə duː/",
    viMeaning: "Khoan đã, cậu định làm gì thế?",
    words: [
      { index: 0, text: "Wait,", normalized: "wait", startMs: 200, endMs: 600, ipa: "weɪt", isFunctionWord: false },
      { index: 1, text: "what", normalized: "what", startMs: 650, endMs: 900, ipa: "wʌt", isFunctionWord: true },
      { index: 2, text: "are", normalized: "are", startMs: 900, endMs: 1100, ipa: "ər", isFunctionWord: true },
      { index: 3, text: "you", normalized: "you", startMs: 1100, endMs: 1350, ipa: "jə", isFunctionWord: true },
      { index: 4, text: "gonna", normalized: "gonna", startMs: 1350, endMs: 1750, ipa: "ˈɡənə", isFunctionWord: true },
      { index: 5, text: "do?", normalized: "do", startMs: 1750, endMs: 2200, ipa: "duː", isFunctionWord: false },
    ],
    connectedSpeechFeatures: [
      {
        id: "cs-1",
        spanWordIndices: [1, 2, 3],
        writtenForm: "what are you",
        spokenApprox: "whaddaya",
        ipaSpoken: "/ˈwʌɾəjə/",
        phenomenon: "flap_t",
        explanationVi: "Flap-T + giảm âm",
      },
    ],
    distractors: [
      { targetWordIndex: 0, text: "weight", ipa: "weɪt", reasonVi: "Đồng âm với wait" },
      { targetWordIndex: 5, text: "due", ipa: "duː", reasonVi: "Đồng âm với do" },
    ],
    keyChunks: ["what are you gonna"],
  },
};

describe("Subtitle Scramble Engine", () => {
  it("produces deterministic tile shuffle including distractors", () => {
    const r1 = createScrambleRound(sampleClip, { seed: "seed-a" });
    const r2 = createScrambleRound(sampleClip, { seed: "seed-a" });
    expect(r1.bankTiles.map((t) => t.id)).toEqual(r2.bankTiles.map((t) => t.id));
    expect(r1.bankTiles.length).toBe(8);
    expect(r1.bankTiles.filter((t) => t.isDistractor).length).toBe(2);
  });

  it("evaluates perfect fast combo submission as Easy FSRS rating", () => {
    let state = createScrambleRound(sampleClip, { seed: "seed-a" });
    for (let i = 0; i < 6; i++) {
      state = selectTile(state, `w-${i}`);
    }
    state = tickScrambleTimer(state, 5000);
    const done = evaluateScrambleSubmission(state, 2);
    expect(done.status).toBe("submitted");
    expect(done.evaluation?.isPerfect).toBe(true);
    expect(done.evaluation?.nextCombo).toBe(3);
    expect(done.evaluation?.inferredFsrsRating).toBe(4);
    expect(done.evaluation?.totalScore).toBeGreaterThan(150);
  });

  it("detects distractor trap, resets combo, and infers Again rating", () => {
    let state = createScrambleRound(sampleClip, { seed: "seed-a" });
    state = selectTile(state, "d-0"); // weight instead of Wait,
    for (let i = 1; i < 6; i++) {
      state = selectTile(state, `w-${i}`);
    }
    const done = evaluateScrambleSubmission(state, 5);
    expect(done.evaluation?.isPerfect).toBe(false);
    expect(done.evaluation?.nextCombo).toBe(0);
    expect(done.evaluation?.inferredFsrsRating).toBe(1);
    expect(done.evaluation?.distractorsPicked.map((t) => t.text)).toEqual(["weight"]);
    expect(done.evaluation?.slotResults[0]?.isDistractorMistake).toBe(true);
  });

  it("supports undo, clear, replay, hint penalty, and timeout", () => {
    let state = createScrambleRound(sampleClip, { seed: "seed-a" });
    state = selectTile(state, "w-0");
    state = selectTile(state, "w-1");
    state = removeLastTile(state);
    expect(state.selectedTileIds).toEqual(["w-0"]);
    state = clearSelectedTiles(state);
    expect(state.selectedTileIds).toEqual([]);

    state = recordReplay(revealHint(state));
    expect(state.replayCount).toBe(1);
    expect(state.hintUsed).toBe(true);

    const timedOut = evaluateScrambleSubmission(state, 3, { timedOut: true });
    expect(timedOut.status).toBe("timeout");
    expect(timedOut.evaluation?.timedOut).toBe(true);
    expect(timedOut.evaluation?.inferredFsrsRating).toBe(1);
    expect(timedOut.evaluation?.nextCombo).toBe(0);
  });

  it("computes normalized waveform highlight ranges for connected speech", () => {
    const ranges = getWaveformHighlightRanges(sampleClip);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]?.startRatio).toBeCloseTo(650 / 4000, 3);
    expect(ranges[0]?.endRatio).toBeCloseTo(1350 / 4000, 3);
  });

  it("grades a fully assembled correct sentence as win even if buzzer fires", () => {
    let state = createScrambleRound(sampleClip, { seed: "seed-a" });
    for (let i = 0; i < 6; i++) {
      state = selectTile(state, `w-${i}`);
    }
    state = tickScrambleTimer(state, state.timeLimitMs);
    const done = evaluateScrambleSubmission(state, 2, { timedOut: true });
    expect(done.status).toBe("submitted");
    expect(done.evaluation?.isPerfect).toBe(true);
    expect(done.evaluation?.timedOut).toBe(false);
    expect(done.evaluation?.speedBonus).toBe(0);
    expect(done.evaluation?.nextCombo).toBe(3);
  });
});
