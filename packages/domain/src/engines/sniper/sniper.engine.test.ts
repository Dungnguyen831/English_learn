import { describe, expect, it } from "vitest";
import type { MediaClip } from "../../entities/types";
import {
  createSniperRound,
  evaluateSniperSubmission,
  recordSniperReplay,
  revealSniperHint,
  selectSniperChoice,
  tickSniperTimer,
} from "./sniper.engine";

const SAMPLE_CLIP: MediaClip = {
  id: "clip-01",
  slug: "wait-what-are-you-gonna-do",
  title: "What are you gonna do about it?",
  sourceType: "series",
  sourceName: "Late Night Pitch",
  sceneTimestamp: "04:18",
  accent: "US",
  difficultyCefr: "B1",
  speechRateWpm: 162,
  durationMs: 2168,
  waveformPeaks: [0.2, 0.5, 0.8],
  tags: ["flap_t", "reduction"],
  isPremium: false,
  transcript: {
    fullText: "Wait, what are you gonna do now?",
    fullIpa: "/weɪt ˈwʌɾəjə ˈɡənə duː naʊ/",
    viMeaning: "Khoan đã, giờ cậu định làm gì đây?",
    words: [
      { index: 0, text: "Wait,", normalized: "wait", startMs: 97, endMs: 462, ipa: "weɪt", isFunctionWord: false },
      { index: 1, text: "what", normalized: "what", startMs: 733, endMs: 886, ipa: "wʌt", isFunctionWord: true },
      { index: 2, text: "are", normalized: "are", startMs: 910, endMs: 1004, ipa: "ər", isFunctionWord: true },
      { index: 3, text: "you", normalized: "you", startMs: 1028, endMs: 1134, ipa: "jə", isFunctionWord: true },
      { index: 4, text: "gonna", normalized: "gonna", startMs: 1158, endMs: 1393, ipa: "ˈɡənə", isFunctionWord: true },
      { index: 5, text: "do", normalized: "do", startMs: 1417, endMs: 1558, ipa: "duː", isFunctionWord: false },
      { index: 6, text: "now?", normalized: "now", startMs: 1571, endMs: 1948, ipa: "naʊ", isFunctionWord: false },
    ],
    connectedSpeechFeatures: [
      {
        id: "cs-01-a",
        spanWordIndices: [1, 2, 3],
        writtenForm: "what are you",
        spokenApprox: "whaddaya",
        ipaSpoken: "/ˈwʌɾəjə/",
        phenomenon: "flap_t",
        explanationVi: "Flap-T test",
        sniperDistractors: ["what do you", "water you", "where are you"],
      },
    ],
    distractors: [
      { targetWordIndex: 0, text: "weight", ipa: "weɪt", reasonVi: "homophone" },
    ],
    keyChunks: ["what are you gonna"],
  },
};

const CONTRACTION_CLIP: MediaClip = {
  ...SAMPLE_CLIP,
  id: "clip-03",
  slug: "i-would-have-called-you-earlier",
  durationMs: 1905,
  tags: ["contraction"],
  transcript: {
    ...SAMPLE_CLIP.transcript,
    fullText: "I would've called you a bit earlier.",
    words: [
      { index: 0, text: "I", normalized: "i", startMs: 95, endMs: 231, ipa: "aɪ", isFunctionWord: true },
      { index: 1, text: "would've", normalized: "wouldve", startMs: 243, endMs: 493, ipa: "ˈwʊɾəv", isFunctionWord: true },
      { index: 2, text: "called", normalized: "called", startMs: 504, endMs: 754, ipa: "kɔːld", isFunctionWord: false },
      { index: 3, text: "you", normalized: "you", startMs: 765, endMs: 890, ipa: "jə", isFunctionWord: true },
      { index: 4, text: "a", normalized: "a", startMs: 902, endMs: 958, ipa: "ə", isFunctionWord: true },
      { index: 5, text: "bit", normalized: "bit", startMs: 970, endMs: 1151, ipa: "bɪt", isFunctionWord: false },
      { index: 6, text: "earlier.", normalized: "earlier", startMs: 1163, endMs: 1685, ipa: "ˈɜːrliər", isFunctionWord: false },
    ],
    connectedSpeechFeatures: [
      {
        id: "cs-03-a",
        spanWordIndices: [1],
        writtenForm: "would've",
        spokenApprox: "woulda",
        ipaSpoken: "/ˈwʊɾə(v)/",
        phenomenon: "contraction",
        explanationVi: "contraction test",
        sniperDistractors: ["would of", "wouldn't have", "should've"],
      },
    ],
  },
};

describe("sniper.engine", () => {
  it("builds deterministic 4-choice rounds and exact before/blank/after splits", () => {
    const a = createSniperRound(SAMPLE_CLIP, { seed: "fixed-seed" });
    const b = createSniperRound(SAMPLE_CLIP, { seed: "fixed-seed" });

    expect(a.choices).toHaveLength(4);
    expect(a.choices.map((c) => c.text)).toEqual(b.choices.map((c) => c.text));
    expect(a.choices.filter((c) => c.isCorrect)).toHaveLength(1);
    expect(a.beforeWords).toEqual(["Wait,"]);
    expect(a.blankWordCount).toBe(3);
    expect(a.afterWords).toEqual(["gonna", "do", "now?"]);

    const c3 = createSniperRound(CONTRACTION_CLIP, { seed: "c3" });
    expect(c3.choices.find((c) => c.isCorrect)?.text).toBe("would've");
    expect(c3.beforeWords).toEqual(["I"]);
    expect(c3.afterWords).toEqual(["called", "you", "a", "bit", "earlier."]);
  });

  it("clamps focus window inside clip duration bounds", () => {
    const round = createSniperRound(SAMPLE_CLIP, { seed: "win" });
    expect(round.focusWindow.startMs).toBeGreaterThanOrEqual(0);
    expect(round.focusWindow.endMs).toBeLessThanOrEqual(SAMPLE_CLIP.durationMs);
    expect(round.focusWindow.startMs).toBeLessThan(round.focusWindow.endMs);
    expect(round.focusWindow.startRatio).toBeGreaterThanOrEqual(0);
    expect(round.focusWindow.endRatio).toBeLessThanOrEqual(1);
  });

  it("rewards fast correct answer with combo escalation and Easy rating", () => {
    let round = createSniperRound(SAMPLE_CLIP, { seed: "fast" });
    const correctChoice = round.choices.find((c) => c.isCorrect)!;
    round = tickSniperTimer(round, 3200);
    round = selectSniperChoice(round, correctChoice.id);
    round = evaluateSniperSubmission(round, 2);

    expect(round.status).toBe("submitted");
    expect(round.evaluation?.isCorrect).toBe(true);
    expect(round.evaluation?.nextCombo).toBe(3);
    expect(round.evaluation?.inferredFsrsRating).toBe(4);
    expect(round.evaluation?.weakPhenomena).toEqual([]);
    expect(round.evaluation?.totalScore).toBeGreaterThan(100);
  });

  it("resets combo, marks Again rating, and records weak phenomenon on wrong choice", () => {
    let round = createSniperRound(SAMPLE_CLIP, { seed: "wrong" });
    const wrongChoice = round.choices.find((c) => !c.isCorrect)!;
    round = selectSniperChoice(round, wrongChoice.id);
    round = evaluateSniperSubmission(round, 5);

    expect(round.evaluation?.isCorrect).toBe(false);
    expect(round.evaluation?.nextCombo).toBe(0);
    expect(round.evaluation?.inferredFsrsRating).toBe(1);
    expect(round.evaluation?.weakPhenomena).toEqual(["flap_t"]);
  });

  it("applies hint penalty and handles focus replay & timeout cleanly", () => {
    let hinted = createSniperRound(SAMPLE_CLIP, { seed: "hint" });
    const correctChoice = hinted.choices.find((c) => c.isCorrect)!;
    hinted = recordSniperReplay(hinted, true);
    hinted = revealSniperHint(hinted);
    hinted = selectSniperChoice(hinted, correctChoice.id);
    hinted = evaluateSniperSubmission(hinted, 0);

    expect(hinted.focusReplayCount).toBe(1);
    expect(hinted.replayCount).toBe(0);
    expect(hinted.evaluation?.hintPenalty).toBe(25);
    expect(hinted.evaluation?.inferredFsrsRating).toBeLessThanOrEqual(3);

    let timedOut = createSniperRound(SAMPLE_CLIP, { seed: "timeout" });
    timedOut = evaluateSniperSubmission(timedOut, 4, { timedOut: true });
    expect(timedOut.status).toBe("timeout");
    expect(timedOut.evaluation?.timedOut).toBe(true);
    expect(timedOut.evaluation?.isCorrect).toBe(false);
    expect(timedOut.evaluation?.nextCombo).toBe(0);
    expect(timedOut.evaluation?.inferredFsrsRating).toBe(1);
  });

  it("grades an already-selected correct choice as correct even if buzzer fires", () => {
    let round = createSniperRound(SAMPLE_CLIP, { seed: "buzzer-pass" });
    const correctChoice = round.choices.find((c) => c.isCorrect)!;
    round = tickSniperTimer(round, round.timeLimitMs);
    round = selectSniperChoice(round, correctChoice.id);
    round = evaluateSniperSubmission(round, 1, { timedOut: true });

    expect(round.status).toBe("submitted");
    expect(round.evaluation?.isCorrect).toBe(true);
    expect(round.evaluation?.timedOut).toBe(false);
    expect(round.evaluation?.speedBonus).toBe(0);
    expect(round.evaluation?.nextCombo).toBe(2);
    expect(round.evaluation?.selectedText).toBe(correctChoice.text);
  });
});
