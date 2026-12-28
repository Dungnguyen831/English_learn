"use client";

import { ArrowRight, LogIn, Play, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { sortDueBossCards } from "@english-learn/domain";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { PHENOMENON_LABELS } from "@/core/lib/labels";
import { IpaText } from "@/core/ui";
import styles from "./BossFightView.module.css";

export function BossFightView() {
  const { user, fsrsCards, signingIn, signInWithGoogle } = useFirebase();

  const queue = useMemo(
    () => (user ? sortDueBossCards(fsrsCards, new Date(), true) : []),
    [fsrsCards, user]
  );
  const dueCount = useMemo(
    () => (user ? sortDueBossCards(fsrsCards).length : 0),
    [fsrsCards, user]
  );

  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.heading}>Boss Fight</h1>
        <p className={styles.subheading}>
          Lịch ôn ngắt quãng thông minh — tự gom câu bạn nghe sai, bấm gợi ý hoặc
          replay nhiều lần để tái đấu đúng điểm rơi trí nhớ.
        </p>
      </header>

      <section className={styles.banner}>
        <div>
          <h2 className={styles.bannerTitle}>
            <ShieldAlert
              size={18}
              style={{ display: "inline", verticalAlign: "-3px", marginInlineEnd: 8 }}
              aria-hidden="true"
            />
            {!user
              ? "Đăng nhập Google để mở khóa hàng đợi Boss cá nhân"
              : dueCount > 0
                ? `Có ${dueCount} cụm nối âm đến hạn ôn ngay`
                : "Tạm sạch hàng đợi đến hạn — bạn vẫn có thể đánh ôn lại"}
          </h2>
          <p className={styles.bannerText}>
            Không cần tự chấm flashcard thủ công. Mỗi lượt chơi Subtitle Scramble sẽ tự
            cập nhật độ bền trí nhớ và xếp lịch ôn tập cho tài khoản của bạn.
          </p>
        </div>

        {user ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Link
              href="/play/subtitle-scramble/session?source=boss"
              className={styles.primaryBtn}
            >
              <Play size={16} fill="currentColor" aria-hidden="true" />
              <span>Đánh Boss ngay</span>
            </Link>
            <Link
              href="/play/connected-speech-sniper/session?source=boss"
              className={styles.playBtn}
            >
              <span>Đánh Boss kiểu Sniper</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            {queue.some(
              (c) => c.cardType === "vocab_chunk" && !c.clipId.startsWith("quest-")
            ) ? (
              <Link
                href="/play/vocab-sprint/session?source=boss"
                className={styles.playBtn}
              >
                <span>Ôn Boss Từ vựng</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={signingIn}
            className={styles.primaryBtn}
          >
            <LogIn size={16} aria-hidden="true" />
            <span>{signingIn ? "Đang đăng nhập…" : "Sign in with Google"}</span>
          </button>
        )}
      </section>

      {user ? (
        <div className={styles.list}>
          {queue.map((card) => {
            const weakClass =
              card.weaknessScore >= 75
                ? styles.weakHigh
                : card.weaknessScore >= 50
                  ? styles.weakMid
                  : "";
            const cardHref =
              card.clipId.startsWith("vocab-") || card.clipId.startsWith("chunk-")
                ? `/play/vocab-sprint/session?slug=${card.clipSlug}`
                : card.clipId.startsWith("quest-")
                  ? `/play/npc-survival/${card.clipSlug}`
                  : `/play/subtitle-scramble/${card.clipSlug}`;
            return (
              <article key={card.id} className={styles.card}>
                <div className={styles.cardMain}>
                  <div className={styles.cardTop}>
                    <span className={styles.target} lang="en">
                      {card.targetText}
                    </span>
                    <IpaText pill>{card.targetIpa}</IpaText>
                    <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {PHENOMENON_LABELS[card.phenomenonTag]?.short ?? card.phenomenonTag}
                    </span>
                  </div>
                  <p className={styles.context}>{card.contextVi}</p>
                </div>

                <div className={styles.stats}>
                  <span className={weakClass}>
                    Độ yếu {Math.round(card.weaknessScore)}
                  </span>
                  <span>Lapses {card.lapses}</span>
                  <span>S {card.stability.toFixed(1)}d</span>
                </div>

                <Link href={cardHref} className={styles.playBtn}>
                  <span>Xử lý</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
