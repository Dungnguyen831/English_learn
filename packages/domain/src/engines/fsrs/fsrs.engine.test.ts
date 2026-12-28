import { describe, expect, it } from "vitest";
import vectors from "../../../fixtures/engine-vectors.json";
import {
  computeRetrievability,
  createInitialFsrsCard,
  inferFsrsRatingFromGameplay,
  scheduleFsrsCard,
  sortDueBossCards,
} from "./fsrs.engine";
import type { FsrsRating } from "../../entities/types";

describe("FSRS-5 Engine", () => {
  const baseDate = new Date("2026-12-01T10:00:00.000Z");

  it("matches cross-platform fixture vectors for initial card reviews", () => {
    for (const v of vectors.fsrs) {
      const card = createInitialFsrsCard({
        id: `card-${v.name}`,
        userId: "user-1",
        clipId: "clip-1",
        clipSlug: "test-clip",
        targetText: "what are you gonna",
        targetIpa: "/ˈwʌɾəjə ˈɡənə/",
        phenomenonTag: "flap_t",
        contextVi: "Cậu định làm gì?",
        now: baseDate,
      });
      const result = scheduleFsrsCard(card, v.rating as FsrsRating, baseDate);
      expect(result.nextState).toBe(v.expectedState);
      expect(result.card.stability).toBeCloseTo(v.expectedStability, 3);
      if ("expectedIntervalDays" in v && v.expectedIntervalDays !== undefined) {
        expect(result.intervalDays).toBe(v.expectedIntervalDays);
      }
      if ("minIntervalDays" in v && v.minIntervalDays !== undefined) {
        expect(result.intervalDays).toBeGreaterThanOrEqual(v.minIntervalDays);
      }
    }
  });

  it("matches rating inference fixture vectors", () => {
    for (const v of vectors.ratingInference) {
      expect(inferFsrsRatingFromGameplay(v.input)).toBe(v.expectedRating);
    }
  });

  it("tracks lapses and increases weakness on Again after review", () => {
    const initial = createInitialFsrsCard({
      id: "c1",
      userId: "u1",
      clipId: "clip-1",
      clipSlug: "slug-1",
      targetText: "did you get a",
      targetIpa: "/ˈdɪdʒə ɡɛɾə/",
      phenomenonTag: "assimilation",
      contextVi: "Bạn có nhận được chưa?",
      now: baseDate,
    });
    const first = scheduleFsrsCard(initial, 3, baseDate);
    const fiveDaysLater = new Date(baseDate.getTime() + 5 * 86_400_000);
    const r = computeRetrievability(first.card.stability, 5);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(1);

    const lapsed = scheduleFsrsCard(first.card, 1, fiveDaysLater);
    expect(lapsed.nextState).toBe("relearning");
    expect(lapsed.card.lapses).toBe(1);
    expect(lapsed.card.weaknessScore).toBeGreaterThan(first.card.weaknessScore);
    expect(lapsed.intervalDays).toBe(0);
  });

  it("sorts due Boss Fight cards with weakest and most overdue first", () => {
    const cStrong = {
      ...createInitialFsrsCard({
        id: "strong",
        userId: "u1",
        clipId: "clip-a",
        clipSlug: "a",
        targetText: "a",
        targetIpa: "/a/",
        phenomenonTag: "linking",
        contextVi: "a",
        now: baseDate,
      }),
      weaknessScore: 22,
      dueAt: "2026-12-01T09:00:00.000Z",
    };
    const cWeak = {
      ...createInitialFsrsCard({
        id: "weak",
        userId: "u1",
        clipId: "clip-b",
        clipSlug: "b",
        targetText: "b",
        targetIpa: "/b/",
        phenomenonTag: "elision",
        contextVi: "b",
        now: baseDate,
      }),
      weaknessScore: 86,
      dueAt: "2026-12-01T09:30:00.000Z",
    };
    const cFuture = {
      ...createInitialFsrsCard({
        id: "future",
        userId: "u1",
        clipId: "clip-c",
        clipSlug: "c",
        targetText: "c",
        targetIpa: "/c/",
        phenomenonTag: "flap_t",
        contextVi: "c",
        now: baseDate,
      }),
      weaknessScore: 95,
      dueAt: "2026-12-15T09:00:00.000Z",
    };

    const sorted = sortDueBossCards([cStrong, cWeak, cFuture], baseDate);
    expect(sorted.map((c) => c.id)).toEqual(["weak", "strong"]);
  });
});
