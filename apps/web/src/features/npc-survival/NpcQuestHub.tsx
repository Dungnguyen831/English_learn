"use client";

import { ArrowLeft, ArrowRight, CheckCircle2, MessageSquare, User } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { MOCK_NPC_QUESTS } from "@english-learn/db/seed";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import styles from "./NpcQuestHub.module.css";

export function NpcQuestHub() {
  const { sessions } = useFirebase();

  const bestScoreBySlug = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.mode === "npc_survival" && s.outcome === "win") {
        map.set(s.clipSlug, Math.max(map.get(s.clipSlug) ?? 0, s.score));
      }
    }
    return map;
  }, [sessions]);

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <div className={styles.topInner}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Về Hôm nay</span>
          </Link>
          <span className={styles.modeTag}>
            <MessageSquare
              size={13}
              style={{ display: "inline", verticalAlign: "-2px", marginInlineEnd: 5 }}
              aria-hidden="true"
            />
            NPC SURVIVAL
          </span>
        </div>
      </header>

      <main className={styles.container}>
        <div className={styles.header}>
          <h1 className={styles.heading}>Chọn tình huống nhập vai</h1>
          <p className={styles.subheading}>
            Nói bằng micro hoặc gõ phản xạ trực tiếp với NPC trong giới hạn lượt nói.
            Thuyết phục đạt <strong>≥ 85%</strong> để thắng màn và nhận gợi ý sửa câu
            tự nhiên như người bản xứ.
          </p>
        </div>

        <section className={styles.grid} aria-label="Danh sách tình huống NPC Survival">
          {MOCK_NPC_QUESTS.map((quest) => {
            const bestScore = bestScoreBySlug.get(quest.slug);
            return (
              <article key={quest.id} className={styles.card}>
                <div className={styles.cardTop}>
                  <div className={styles.badges}>
                    <span className={styles.chip}>
                      {quest.difficultyCefr} · {quest.accent ?? "US"}
                    </span>
                    <span className={styles.chip}>Tối đa {quest.maxTurns} lượt</span>
                  </div>
                  {bestScore !== undefined ? (
                    <span className={styles.statusWin}>
                      <CheckCircle2 size={12} aria-hidden="true" />
                      {bestScore} đ
                    </span>
                  ) : (
                    <span className={styles.statusNew}>Mới</span>
                  )}
                </div>

                <div>
                  <h2 className={styles.title}>{quest.title}</h2>
                  <p className={styles.setting}>{quest.settingTitle}</p>
                </div>

                <div className={styles.persona}>
                  <User size={14} color="var(--accent-primary)" aria-hidden="true" />
                  <span>
                    <strong>{quest.npcName}</strong> · {quest.npcRole}
                  </span>
                </div>

                <p className={styles.goal}>{quest.playerGoal}</p>

                <div className={styles.exprRow} aria-label="Cụm từ mục tiêu">
                  {quest.targetExpressions.map((expr) => (
                    <span key={expr} className={styles.exprChip} lang="en">
                      {expr}
                    </span>
                  ))}
                </div>

                <div className={styles.failList}>
                  {quest.failConditions.map((cond) => (
                    <span key={cond}>• Lưu ý: {cond}</span>
                  ))}
                </div>

                <Link
                  href={`/play/npc-survival/${quest.slug}`}
                  className={styles.startBtn}
                >
                  <span>Bắt đầu nhập vai</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
