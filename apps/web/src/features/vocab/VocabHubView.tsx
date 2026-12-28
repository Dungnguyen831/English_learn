"use client";

import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Flame,
  Play,
  Square,
  Volume2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  synthesizeCustomVocabEntryFromCard,
  type CefrLevel,
  type VocabChunkEntry,
  type VocabDrillTier,
  type VocabTopic,
} from "@english-learn/domain";
import { MOCK_VOCAB_CHUNKS } from "@english-learn/db/seed";
import { NpcVoicePlayer } from "@/core/audio/npc-voice-player";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { VOCAB_TOPIC_LABELS } from "@/core/lib/labels";
import { IpaText, SaveChunkButton } from "@/core/ui";
import styles from "./VocabHubView.module.css";

type TopicFilter = VocabTopic | "ALL" | "SAVED";
type TierOption = VocabDrillTier | "auto";

const TOPIC_TABS: Array<{ id: TopicFilter; label: string }> = [
  { id: "ALL", label: "Tất cả" },
  { id: "SAVED", label: "Đã lưu" },
  { id: "everyday", label: "Đời sống" },
  { id: "office", label: "Công sở" },
  { id: "travel", label: "Du lịch" },
  { id: "phrasal_verbs", label: "Phrasal Verbs" },
];

const TIER_OPTIONS: Array<{ id: TierOption; label: string }> = [
  { id: "auto", label: "Tự động FSRS" },
  { id: "audio_blitz", label: "Cấp 1 · Nghe nghĩa" },
  { id: "context_cloze", label: "Cấp 2 · Ngữ cảnh" },
  { id: "active_recall", label: "Cấp 3 · Bật miệng" },
];

export function VocabHubView() {
  const { user, fsrsCards } = useFirebase();
  const [topic, setTopic] = useState<TopicFilter>("ALL");
  const [tier, setTier] = useState<TierOption>("auto");
  const [cefr, setCefr] = useState<CefrLevel | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [playingId, setPlayingId] = useState<string | null>(null);
  const voiceRef = useRef<NpcVoicePlayer | null>(null);

  useEffect(() => {
    const player = new NpcVoicePlayer();
    voiceRef.current = player;
    const unsub = player.subscribe(setPlayingId);
    return () => {
      unsub();
      player.dispose();
      voiceRef.current = null;
    };
  }, []);

  const vocabCards = useMemo(
    () => fsrsCards.filter((c) => c.cardType === "vocab_chunk"),
    [fsrsCards]
  );

  const cardByClipId = useMemo(
    () => new Map(vocabCards.map((c) => [c.clipId, c])),
    [vocabCards]
  );

  const dueCount = useMemo(() => {
    const nowMs = Date.now();
    return vocabCards.filter((c) => new Date(c.dueAt).getTime() <= nowMs).length;
  }, [vocabCards]);

  const masteredCount = useMemo(
    () => vocabCards.filter((c) => c.reps >= 2 && c.stability >= 3).length,
    [vocabCards]
  );

  const fullPool = useMemo<VocabChunkEntry[]>(() => {
    const catalogIds = new Set(MOCK_VOCAB_CHUNKS.map((e) => e.id));
    const extras = vocabCards
      .filter((c) => !catalogIds.has(c.clipId) && !c.clipId.startsWith("quest-"))
      .map((c) => synthesizeCustomVocabEntryFromCard(c, MOCK_VOCAB_CHUNKS));
    return [...MOCK_VOCAB_CHUNKS, ...extras];
  }, [vocabCards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fullPool.filter((entry) => {
      if (topic === "SAVED") {
        if (!cardByClipId.has(entry.id)) return false;
      } else if (topic !== "ALL" && entry.topic !== topic) {
        return false;
      }
      if (cefr !== "ALL" && entry.difficultyCefr !== cefr) return false;
      if (q) {
        const hay = `${entry.chunk} ${entry.meaningVi} ${entry.exampleEn} ${entry.exampleVi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cardByClipId, cefr, fullPool, search, topic]);

  const launchTopicParam = topic === "ALL" ? "" : `&topic=${topic}`;
  const sprintHref = `/play/vocab-sprint/session?tier=${tier}${launchTopicParam}`;
  const savedCount = vocabCards.length;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.heading}>Sổ từ &amp; Vocab Sprint</h1>
        <p className={styles.subheading}>
          Học <strong>cụm giao tiếp thực chiến</strong> kèm giọng đọc US/UK thật,
          lưu từ trực tiếp từ mọi chế độ và ôn theo 3 cấp độ phản xạ FSRS-5.
        </p>
      </header>

      <section className={styles.statsRow} aria-label="Thống kê sổ từ">
        <div className={styles.statBox}>
          <span className={styles.statLabel}>Cần ôn hôm nay</span>
          <span className={styles.statValue}>{user ? dueCount : 0}</span>
        </div>
        <div className={styles.statBox}>
          <span className={styles.statLabel}>Đã thuộc vững</span>
          <span className={styles.statValue}>{user ? masteredCount : 0}</span>
        </div>
        <div className={styles.statBox}>
          <span className={styles.statLabel}>Trong Sổ từ</span>
          <span className={styles.statValue}>
            {user ? savedCount : MOCK_VOCAB_CHUNKS.length}
          </span>
        </div>
      </section>

      <section className={styles.sprintBanner} aria-label="Khởi chạy Vocab Sprint">
        <div className={styles.bannerHead}>
          <h2 className={styles.bannerTitle}>Phiên Vocab Sprint (8 cụm)</h2>
          <p className={styles.bannerDesc}>
            Chọn cấp độ luyện hoặc để hệ thống tự nâng cấp từ Nghe nghĩa → Ngữ cảnh →
            Bật miệng bằng Micro theo độ thuộc của từng cụm.
          </p>
        </div>

        <div className={styles.tierRow} role="radiogroup" aria-label="Chọn cấp độ luyện từ">
          {TIER_OPTIONS.map((opt) => {
            const active = tier === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTier(opt.id)}
                className={`${styles.tierBtn} ${active ? styles.tierActive : ""}`.trim()}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className={styles.ctaRow}>
          <Link href={sprintHref} className={styles.primaryBtn}>
            <Play size={16} fill="currentColor" aria-hidden="true" />
            <span>Bắt đầu Vocab Sprint</span>
          </Link>

          {user && savedCount > 0 ? (
            <Link
              href={`/play/vocab-sprint/session?topic=SAVED&tier=${tier}`}
              className={styles.secondaryBtn}
            >
              <Bookmark size={15} aria-hidden="true" />
              <span>Ôn Sổ từ đã lưu ({savedCount})</span>
            </Link>
          ) : null}
        </div>
      </section>

      <div className={styles.topicTabs} role="tablist" aria-label="Lọc chủ đề từ vựng">
        {TOPIC_TABS.map((tab) => {
          const active = topic === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTopic(tab.id)}
              className={`${styles.topicBtn} ${active ? styles.topicActive : ""}`.trim()}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <section className={styles.filters} aria-label="Tìm kiếm và lọc trình độ">
        <div className={`${styles.field} ${styles.searchField}`}>
          <label htmlFor="vocab-search" className={styles.label}>
            Tìm cụm từ hoặc nghĩa tiếng Việt
          </label>
          <input
            id="vocab-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ví dụ: cut corners, lỡ chuyến, xoay xở..."
            className={styles.control}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="vocab-cefr" className={styles.label}>
            Trình độ
          </label>
          <select
            id="vocab-cefr"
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
      </section>

      {filtered.length === 0 ? (
        <div className={styles.empty}>
          {topic === "SAVED"
            ? "Bạn chưa lưu cụm từ nào trong Sổ từ. Hãy bấm 'Lưu vào Sổ từ' ở bất kỳ thẻ hoặc màn chơi nào."
            : "Không tìm thấy cụm từ nào khớp bộ lọc hiện tại."}
        </div>
      ) : (
        <div className={styles.grid}>
          {filtered.map((entry) => {
            const card = cardByClipId.get(entry.id);
            const isDue = card && new Date(card.dueAt).getTime() <= Date.now();
            const isMastered = card && card.reps >= 2 && card.stability >= 3;
            const isPlaying = playingId === `hub-${entry.id}`;

            return (
              <article key={entry.id} className={styles.card}>
                <div className={styles.cardTop}>
                  <div className={styles.metaChips}>
                    <span className={styles.chip}>
                      {entry.difficultyCefr} · {entry.accent}
                    </span>
                    <span className={styles.chip}>
                      {VOCAB_TOPIC_LABELS[entry.topic]?.short ?? entry.topic}
                    </span>
                  </div>

                  {isMastered ? (
                    <span className={`${styles.statusBadge} ${styles.statusMastered}`}>
                      <CheckCircle2 size={11} aria-hidden="true" />
                      Vững
                    </span>
                  ) : isDue ? (
                    <span className={`${styles.statusBadge} ${styles.statusDue}`}>
                      <Flame size={11} aria-hidden="true" />
                      Cần ôn
                    </span>
                  ) : card ? (
                    <span className={`${styles.statusBadge} ${styles.statusLearning}`}>
                      Đang nhớ
                    </span>
                  ) : (
                    <span className={`${styles.statusBadge} ${styles.statusNew}`}>Mới</span>
                  )}
                </div>

                <div>
                  <h3 className={styles.chunkTitle} lang="en">
                    {entry.chunk}
                  </h3>
                  <div style={{ marginBlockStart: 4 }}>
                    <IpaText pill>{entry.ipa}</IpaText>
                  </div>
                </div>

                <p className={styles.meaning}>{entry.meaningVi}</p>
                <p className={styles.example} lang="en">
                  &ldquo;{entry.exampleEn}&rdquo;
                </p>

                <div className={styles.cardFooter}>
                  <div className={styles.cardBtns}>
                    <button
                      type="button"
                      onClick={() =>
                        void voiceRef.current?.playMessage({
                          id: `hub-${entry.id}`,
                          text: entry.exampleEn,
                          accent: entry.accent,
                          audioUrl: entry.exampleAudioUrl ?? entry.audioUrl,
                        })
                      }
                      className={`${styles.audioBtn} ${
                        isPlaying ? styles.audioPlaying : ""
                      }`.trim()}
                    >
                      {isPlaying ? (
                        <Square size={11} fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Volume2 size={12} aria-hidden="true" />
                      )}
                      <span>{isPlaying ? "Dừng" : "Nghe"}</span>
                    </button>

                    <SaveChunkButton
                      chunk={entry.chunk}
                      ipa={entry.ipa}
                      meaningVi={entry.meaningVi}
                      phenomenonTag={entry.phenomenonTag}
                      slugHint={entry.slug}
                      compact
                      label="Lưu"
                    />
                  </div>

                  <Link
                    href={`/play/vocab-sprint/session?slug=${entry.slug}&tier=${tier}`}
                    className={styles.practiceLink}
                  >
                    <span>Luyện</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
