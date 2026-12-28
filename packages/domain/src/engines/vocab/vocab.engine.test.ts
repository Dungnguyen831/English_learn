import { describe, expect, it } from "vitest";
import type { FsrsCard, VocabChunkEntry } from "../../entities/types";
import { createInitialFsrsCard } from "../fsrs/fsrs.engine";
import {
  buildMaskedChunkHint,
  createVocabRound,
  evaluateVocabRecallMatch,
  evaluateVocabSubmission,
  selectVocabChoice,
  selectVocabDrillTier,
  selectVocabSprintSession,
  setVocabRecallInput,
  tickVocabTimer,
} from "./vocab.engine";

const SAMPLE_ENTRY: VocabChunkEntry = {
  id: "vocab-10",
  slug: "cut-corners",
  chunk: "cut corners",
  ipa: "/kʌt ˈkɔːrnərz/",
  connectedSpeechNoteVi: "Unreleased /t/",
  meaningVi: "làm ẩu, cắt bớt công đoạn",
  nuanceVi: "Dùng khi hy sinh chất lượng để nhanh hơn.",
  exampleEn: "We can't cut corners on security before launch.",
  exampleVi: "Không thể làm ẩu bảo mật trước ngày ra mắt.",
  exampleBlanked: "We can't ___ on security before launch.",
  audioUrl: "/audio/vocab/cut-corners-chunk.mp3",
  exampleAudioUrl: "/audio/vocab/cut-corners-ex.mp3",
  accent: "UK",
  difficultyCefr: "C1",
  topic: "office",
  phenomenonTag: "elision",
  distractorChunks: ["cut off", "call corners", "take shortcuts to"],
  distractorMeaningsVi: [
    "cắt giảm nhân sự",
    "đàm phán thành công",
    "phân chia rõ công việc",
  ],
};

const SECOND_ENTRY: VocabChunkEntry = {
  ...SAMPLE_ENTRY,
  id: "vocab-01",
  slug: "figure-it-out",
  chunk: "figure it out",
  topic: "everyday",
  meaningVi: "tự xoay xở, tìm ra cách giải quyết",
};

describe("vocab.engine", () => {
  it("selects drill tier adaptively from FSRS card maturity and respects overrides", () => {
    expect(selectVocabDrillTier(null)).toBe("audio_blitz");
    expect(selectVocabDrillTier(null, "active_recall")).toBe("active_recall");

    const freshCard = createInitialFsrsCard({
      id: "u1_vocab-10",
      userId: "u1",
      cardType: "vocab_chunk",
      clipId: "vocab-10",
      clipSlug: "cut-corners",
      targetText: "cut corners",
      targetIpa: "/kʌt ˈkɔːrnərz/",
      phenomenonTag: "elision",
      contextVi: "làm ẩu",
    });
    expect(selectVocabDrillTier(freshCard)).toBe("audio_blitz");

    const learningCard: FsrsCard = {
      ...freshCard,
      reps: 1,
      stability: 1.8,
      weaknessScore: 45,
    };
    expect(selectVocabDrillTier(learningCard)).toBe("context_cloze");

    const strongCard: FsrsCard = {
      ...freshCard,
      reps: 4,
      stability: 8.5,
      weaknessScore: 22,
    };
    expect(selectVocabDrillTier(strongCard)).toBe("active_recall");
  });

  it("builds masked chunk hint and matches active recall flexibly", () => {
    expect(buildMaskedChunkHint("cut corners")).toBe("c__ c______");
    expect(evaluateVocabRecallMatch("cut corners", "cut corners").isMatch).toBe(true);
    expect(
      evaluateVocabRecallMatch("We shouldn't cut corners here", "cut corners").isMatch
    ).toBe(true);
    expect(evaluateVocabRecallMatch("cut cornes", "cut corners").isMatch).toBe(true);
    expect(evaluateVocabRecallMatch("give up", "cut corners").isMatch).toBe(false);
  });

  it("scores deterministic Tier 1 & Tier 2 rounds with fair buzzer grading", () => {
    const r1 = createVocabRound(SAMPLE_ENTRY, { tier: "audio_blitz", seed: "s1" });
    const r2 = createVocabRound(SAMPLE_ENTRY, { tier: "audio_blitz", seed: "s1" });
    expect(r1.choices.map((c) => c.text)).toEqual(r2.choices.map((c) => c.text));
    expect(r1.choices).toHaveLength(4);

    const correct = r1.choices.find((c) => c.isCorrect)!;
    let buzzerWin = tickVocabTimer(r1, r1.timeLimitMs);
    buzzerWin = selectVocabChoice(buzzerWin, correct.id);
    buzzerWin = evaluateVocabSubmission(buzzerWin, 1, { timedOut: true });
    expect(buzzerWin.status).toBe("submitted");
    expect(buzzerWin.evaluation?.isCorrect).toBe(true);
    expect(buzzerWin.evaluation?.timedOut).toBe(false);
    expect(buzzerWin.evaluation?.speedBonus).toBe(0);
    expect(buzzerWin.evaluation?.nextCombo).toBe(2);

    const wrong = r1.choices.find((c) => !c.isCorrect)!;
    let failed = selectVocabChoice(r1, wrong.id);
    failed = evaluateVocabSubmission(failed, 4);
    expect(failed.evaluation?.isCorrect).toBe(false);
    expect(failed.evaluation?.nextCombo).toBe(0);
    expect(failed.evaluation?.inferredFsrsRating).toBe(1);
    expect(failed.evaluation?.weakPhenomena).toEqual(["elision"]);
  });

  it("scores Tier 3 active recall higher and grades spoken match on timeout", () => {
    let round = createVocabRound(SAMPLE_ENTRY, { tier: "active_recall", seed: "ar" });
    expect(round.choices).toHaveLength(0);
    round = setVocabRecallInput(round, "We can't cut corners");
    round = evaluateVocabSubmission(round, 0);

    expect(round.evaluation?.isCorrect).toBe(true);
    expect(round.evaluation?.basePoints).toBe(135);
    expect(round.evaluation?.inferredFsrsRating).toBe(4);
  });

  it("prioritizes due cards and supports SAVED filter in session selector", () => {
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const dueCard: FsrsCard = {
      ...createInitialFsrsCard({
        id: "u1_vocab-10",
        userId: "u1",
        cardType: "vocab_chunk",
        clipId: "vocab-10",
        clipSlug: "cut-corners",
        targetText: "cut corners",
        targetIpa: "/kʌt ˈkɔːrnərz/",
        phenomenonTag: "elision",
        contextVi: "làm ẩu",
      }),
      dueAt: past,
      weaknessScore: 80,
      reps: 1,
    };

    const session = selectVocabSprintSession([SECOND_ENTRY, SAMPLE_ENTRY], [dueCard], {
      topic: "ALL",
      count: 2,
    });
    expect(session[0]?.id).toBe("vocab-10");

    const saved = selectVocabSprintSession([SECOND_ENTRY, SAMPLE_ENTRY], [dueCard], {
      topic: "SAVED",
      count: 8,
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.id).toBe("vocab-10");
  });
});
