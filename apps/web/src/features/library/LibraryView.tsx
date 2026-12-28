"use client";

import { Crosshair, Mic, Play, Shuffle } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  sortDueBossCards,
  type AccentType,
  type CefrLevel,
  type PhenomenonType,
} from "@english-learn/domain";
import { MOCK_MEDIA_CLIPS, MOCK_NPC_QUESTS } from "@english-learn/db/seed";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { GAME_MODE_LABELS, PHENOMENON_LABELS } from "@/core/lib/labels";
import { GameCard, type PlayableCardMode } from "@/core/ui";
import styles from "./LibraryView.module.css";

const MODE_OPTIONS: Array<{
  id: PlayableCardMode;
  label: string;
  Icon: typeof Shuffle;
}> = [
  { id: "subtitle_scramble", label: "Scramble", Icon: Shuffle },
  { id: "connected_speech_sniper", label: "Sniper", Icon: Crosshair },
  { id: "shadowing_rhythm", label: "Shadowing", Icon: Mic },
];

export function LibraryView() {
  const [selectedMode, setSelectedMode] =
    useState<PlayableCardMode>("subtitle_scramble");
  const [search, setSearch] = useState("");
  const [cefr, setCefr] = useState<CefrLevel | "ALL">("ALL");
  const [accent, setAccent] = useState<AccentType | "ALL">("ALL");
  const [tag, setTag] = useState<PhenomenonType | "ALL">("ALL");
  const { sessions, fsrsCards } = useFirebase();

  const dueSlugSet = useMemo(
    () => new Set(sortDueBossCards(fsrsCards).map((c) => c.clipSlug)),
    [fsrsCards]
  );

  const bestScoreBySlug = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.outcome === "win" && s.mode === selectedMode) {
        map.set(s.clipSlug, Math.max(map.get(s.clipSlug) ?? 0, s.score));
      }
    }
    return map;
  }, [selectedMode, sessions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MOCK_MEDIA_CLIPS.filter((clip) => {
      if (cefr !== "ALL" && clip.difficultyCefr !== cefr) return false;
      if (accent !== "ALL" && clip.accent !== accent) return false;
      if (tag !== "ALL" && !clip.tags.includes(tag)) return false;
      if (q) {
        const hay = `${clip.title} ${clip.sourceName} ${clip.transcript.fullText} ${clip.transcript.viMeaning}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [search, cefr, accent, tag]);

  const activeModeMeta = GAME_MODE_LABELS[selectedMode];

  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.heading}>Kho màn chơi</h1>
        <p className={styles.subheading}>
          Chọn chế độ chơi rồi lọc đoạn thoại theo trình độ, giọng đọc US/UK và kỹ thuật nối âm.
        </p>
      </header>

      <div className={styles.modeBar}>
        <div className={styles.modeTabs} role="tablist" aria-label="Chọn chế độ luyện">
          {MODE_OPTIONS.map(({ id, label, Icon }) => {
            const active = selectedMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedMode(id)}
                className={`${styles.modeTab} ${active ? styles.modeTabActive : ""}`.trim()}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <Link
          href={`/play/${activeModeMeta.routeSlug}/session`}
          className={styles.sessionLink}
        >
          <Play size={14} fill="currentColor" aria-hidden="true" />
          <span>Phiên 5 câu {activeModeMeta.short}</span>
        </Link>
      </div>

      <section className={styles.filters} aria-label="Bộ lọc kho màn chơi">
        <div className={`${styles.field} ${styles.searchField}`}>
          <label htmlFor="clip-search" className={styles.label}>
            Tìm kiếm câu thoại
          </label>
          <input
            id="clip-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ví dụ: gonna, coffee, would've..."
            className={styles.control}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="cefr-filter" className={styles.label}>
            Trình độ (CEFR)
          </label>
          <select
            id="cefr-filter"
            value={cefr}
            onChange={(e) => setCefr(e.target.value as CefrLevel | "ALL")}
            className={styles.control}
          >
            <option value="ALL">Tất cả</option>
            <option value="B1">B1</option>
            <option value="B2">B2</option>
            <option value="C1">C1</option>
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="accent-filter" className={styles.label}>
            Giọng đọc
          </label>
          <select
            id="accent-filter"
            value={accent}
            onChange={(e) => setAccent(e.target.value as AccentType | "ALL")}
            className={styles.control}
          >
            <option value="ALL">Tất cả</option>
            <option value="US">Mỹ (US)</option>
            <option value="UK">Anh (UK)</option>
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="tag-filter" className={styles.label}>
            Hiện tượng nối âm
          </label>
          <select
            id="tag-filter"
            value={tag}
            onChange={(e) => setTag(e.target.value as PhenomenonType | "ALL")}
            className={styles.control}
          >
            <option value="ALL">Tất cả</option>
            {Object.entries(PHENOMENON_LABELS).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className={styles.empty}>
          Không tìm thấy đoạn thoại nào khớp bộ lọc. Hãy thử xóa từ khóa tìm kiếm.
        </div>
      ) : (
        <div className={styles.grid}>
          {filtered.map((clip) => {
            const best = bestScoreBySlug.get(clip.slug);
            const status =
              best !== undefined ? "mastered" : dueSlugSet.has(clip.slug) ? "due" : "new";
            return (
              <GameCard
                key={clip.id}
                clip={clip}
                status={status}
                bestScore={best}
                mode={selectedMode}
              />
            );
          })}
        </div>
      )}

      <section aria-labelledby="quests-preview-heading" style={{ marginBlockStart: 8 }}>
        <h2
          id="quests-preview-heading"
          style={{ fontSize: 16, fontWeight: 600, marginBlockEnd: 12 }}
        >
          Tình huống nhập vai NPC Survival
        </h2>
        <div className={styles.questGrid}>
          {MOCK_NPC_QUESTS.map((quest) => (
            <Link
              key={quest.id}
              href={`/play/npc-survival/${quest.slug}`}
              className={styles.questCard}
            >
              <div className={styles.questMeta}>
                <span>
                  {quest.difficultyCefr} · {quest.accent ?? "US"} · Tối đa{" "}
                  {quest.maxTurns} lượt
                </span>
                <span>{quest.npcName}</span>
              </div>
              <h3 className={styles.questTitle}>{quest.title}</h3>
              <p className={styles.questGoal}>{quest.playerGoal}</p>
              <span className={styles.questAction}>Nhập vai ngay →</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
