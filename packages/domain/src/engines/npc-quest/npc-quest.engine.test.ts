import { describe, expect, it } from "vitest";
import type { NpcQuestDefinition } from "../../entities/types";
import {
  analyzePlayerTurnRuleBased,
  applyNpcTurnResult,
  createNpcQuestState,
  detectUsedExpressions,
  getQuestSuggestionChips,
} from "./npc-quest.engine";

const AIRPORT_QUEST: NpcQuestDefinition = {
  id: "quest-01",
  slug: "airport-gate-rebooking",
  title: "Thuyết phục đổi chuyến bay gấp",
  settingTitle: "Quầy Boarding Gate B14 · Sân bay JFK",
  difficultyCefr: "B2",
  accent: "US",
  npcName: "Marcus Vance",
  npcRole: "Nhân viên hãng bay đang bận",
  npcVoiceId: "en-US-GuyNeural",
  playerGoal: "Xin được chuyển sang chuyến bay 8:15 tối nay mà không bị thu phí đổi vé.",
  failConditions: ["Hết 5 lượt", "Thiếu lịch sự"],
  maxTurns: 5,
  openingLine: "Sorry folks, boarding is closing in two minutes. What's the issue with your ticket?",
  openingAudioUrl: "/audio/quests/airport-gate-rebooking-opening.mp3",
  targetExpressions: ["missed my connection", "is there any way you could", "standby list"],
  isPremium: false,
};

describe("npc-quest.engine", () => {
  it("initializes quest state with opening NPC message and 15% persuasion", () => {
    const state = createNpcQuestState(AIRPORT_QUEST);
    expect(state.status).toBe("active");
    expect(state.turnsUsed).toBe(0);
    expect(state.persuasionPct).toBe(15);
    expect(state.npcMood).toBe("skeptical");
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.role).toBe("npc");
    expect(state.messages[0]?.audioUrl).toBe(AIRPORT_QUEST.openingAudioUrl);
  });

  it("detects exact and natural variation target expressions", () => {
    const hits = detectUsedExpressions(
      "Sorry, I missed the connection and was wondering about the standby list.",
      AIRPORT_QUEST.targetExpressions
    );
    expect(hits).toContain("missed my connection");
    expect(hits).toContain("standby list");
    expect(hits).not.toContain("is there any way you could");
  });

  it("progresses through persuasive turns to a win summary with Easy/Good rating", () => {
    let state = createNpcQuestState(AIRPORT_QUEST);

    const t1Text =
      "Sorry to hold up the line, my previous flight was delayed and I missed my connection.";
    state = applyNpcTurnResult(state, t1Text, analyzePlayerTurnRuleBased(state, t1Text));
    expect(state.turnsUsed).toBe(1);
    expect(state.persuasionPct).toBeGreaterThan(40);
    expect(state.usedExpressions).toContain("missed my connection");

    const t2Text =
      "Is there any way you could waive the change fee and put me on the standby list for the 8:15 tonight? I really appreciate it.";
    state = applyNpcTurnResult(state, t2Text, analyzePlayerTurnRuleBased(state, t2Text));

    expect(state.status).toBe("won");
    expect(state.npcMood).toBe("convinced");
    expect(state.persuasionPct).toBeGreaterThanOrEqual(85);
    expect(state.summary?.outcome).toBe("win");
    expect(state.summary?.totalScore).toBeGreaterThan(200);
    expect(state.summary?.inferredFsrsRating).toBe(4);
    expect(state.summary?.weakPhenomena).toEqual([]);
    expect(state.summary?.nativeRewrites).toHaveLength(2);
  });

  it("loses when running out of turns with vague replies", () => {
    let state = createNpcQuestState(AIRPORT_QUEST);
    for (let i = 0; i < AIRPORT_QUEST.maxTurns; i++) {
      const vague = "Help me please";
      state = applyNpcTurnResult(state, vague, analyzePlayerTurnRuleBased(state, vague));
    }
    expect(state.status).toBe("lost");
    expect(state.npcMood).toBe("rejected");
    expect(state.summary?.outcome).toBe("loss");
    expect(state.summary?.weakPhenomena.length).toBeGreaterThan(0);
    expect(state.summary?.inferredFsrsRating).toBeLessThanOrEqual(2);
  });

  it("warns on first rude reply and fails quest on second rude reply", () => {
    let state = createNpcQuestState(AIRPORT_QUEST);
    const setupText =
      "Sorry, my previous flight was delayed and I missed my connection to the 8:15 tonight.";
    state = applyNpcTurnResult(state, setupText, analyzePlayerTurnRuleBased(state, setupText));
    expect(state.persuasionPct).toBeGreaterThan(35);

    const rude1 = "Shut up, you are useless";
    state = applyNpcTurnResult(state, rude1, analyzePlayerTurnRuleBased(state, rude1));
    expect(state.status).toBe("active");
    expect(state.rudeWarnings).toBe(1);

    const rude2 = "Don't care, stupid service";
    state = applyNpcTurnResult(state, rude2, analyzePlayerTurnRuleBased(state, rude2));
    expect(state.status).toBe("lost");
    expect(state.npcMood).toBe("rejected");
    expect(state.rudeWarnings).toBe(2);
    expect(state.failReasonVi).toContain("lịch sự");
  });

  it("returns contextual suggestion chips prioritizing unused expressions", () => {
    const chips = getQuestSuggestionChips(AIRPORT_QUEST, ["missed my connection"]);
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips[0]?.toLowerCase()).not.toContain("missed my connection");
  });
});
