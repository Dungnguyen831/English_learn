import { describe, expect, it } from "vitest";
import type { MediaClip } from "../../entities/types";
import { evaluateShadowingAttempt } from "./shadowing.engine";

const CLIP_GONNA: MediaClip = {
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
  waveformPeaks: [0.3, 0.7],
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
    connectedSpeechFeatures: [],
    distractors: [],
    keyChunks: ["what are you gonna"],
  },
};

const CLIP_WOULDVE: MediaClip = {
  ...CLIP_GONNA,
  id: "clip-03",
  slug: "i-would-have-called-you-earlier",
  speechRateWpm: 176,
  tags: ["contraction", "assimilation"],
  transcript: {
    ...CLIP_GONNA.transcript,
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
  },
};

describe("shadowing.engine", () => {
  it("scores exact on-beat shadowing as passed Easy and increments combo", () => {
    const res = evaluateShadowingAttempt({
      clip: CLIP_GONNA,
      spokenText: "Wait, what are you gonna do now?",
      spokenDurationMs: 2600, // 7 words / (2.6/60) ≈ 162 WPM
      replayCount: 1,
      currentCombo: 2,
    });

    expect(res.passed).toBe(true);
    expect(res.paceZone).toBe("on_beat");
    expect(res.keywordCoveragePct).toBe(100);
    expect(res.rhythmScore).toBe(100);
    expect(res.overallScore).toBe(100);
    expect(res.nextCombo).toBe(3);
    expect(res.inferredFsrsRating).toBe(4);
    expect(res.weakPhenomena).toEqual([]);
  });

  it("handles natural contraction equivalences fairly", () => {
    const res1 = evaluateShadowingAttempt({
      clip: CLIP_GONNA,
      spokenText: "Wait what are you going to do now",
      spokenDurationMs: 2650,
      replayCount: 0,
      currentCombo: 0,
    });
    expect(res1.matchedCount).toBe(7);
    expect(res1.keywordCoveragePct).toBe(100);

    const res2 = evaluateShadowingAttempt({
      clip: CLIP_WOULDVE,
      spokenText: "I would have called you a bit earlier",
      spokenDurationMs: 2400,
      replayCount: 0,
      currentCombo: 0,
    });
    expect(res2.matchedCount).toBe(7);
    expect(res2.keywordCoveragePct).toBe(100);
  });

  it("classifies too_slow and too_fast WPM pace zones with lower rhythmScore", () => {
    const slow = evaluateShadowingAttempt({
      clip: CLIP_GONNA,
      spokenText: "Wait what are you gonna do now",
      spokenDurationMs: 5600, // 75 WPM -> ratio ~0.46
      replayCount: 0,
      currentCombo: 1,
    });
    expect(slow.paceZone).toBe("too_slow");
    expect(slow.rhythmScore).toBeLessThan(60);

    const fast = evaluateShadowingAttempt({
      clip: CLIP_GONNA,
      spokenText: "Wait what are you gonna do now",
      spokenDurationMs: 1500, // 280 WPM -> ratio ~1.73
      replayCount: 0,
      currentCombo: 1,
    });
    expect(fast.paceZone).toBe("too_fast");
    expect(fast.rhythmScore).toBeLessThan(60);
  });

  it("handles partial miss and empty transcripts by resetting combo and marking Again", () => {
    const empty = evaluateShadowingAttempt({
      clip: CLIP_GONNA,
      spokenText: "   ",
      spokenDurationMs: 2000,
      replayCount: 2,
      currentCombo: 4,
    });
    expect(empty.passed).toBe(false);
    expect(empty.overallScore).toBe(0);
    expect(empty.nextCombo).toBe(0);
    expect(empty.inferredFsrsRating).toBe(1);
    expect(empty.weakPhenomena).toEqual(["flap_t", "reduction"]);

    const partial = evaluateShadowingAttempt({
      clip: CLIP_GONNA,
      spokenText: "wait now",
      spokenDurationMs: 2500,
      replayCount: 3,
      currentCombo: 3,
    });
    expect(partial.passed).toBe(false);
    expect(partial.nextCombo).toBe(0);
    expect(partial.weakPhenomena).toEqual(["flap_t", "reduction"]);
  });
});
