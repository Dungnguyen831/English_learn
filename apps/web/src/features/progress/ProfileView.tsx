"use client";

import { LogIn, RotateCcw } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { PhenomenonType } from "@english-learn/domain";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { GAME_MODE_LABELS, PHENOMENON_LABELS } from "@/core/lib/labels";
import { resetUserProgressFirestore } from "@/core/storage/firestore-store";
import { MicButton } from "@/core/ui";
import styles from "./ProfileView.module.css";

export function ProfileView() {
  const { user, profile, sessions, fsrsCards, signingIn, signInWithGoogle } =
    useFirebase();
  const [resetting, setResetting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const avgAccuracy = useMemo(() => {
    if (sessions.length === 0) return 0;
    return Math.round(
      sessions.reduce((acc, s) => acc + s.accuracyPct, 0) / sessions.length
    );
  }, [sessions]);

  const masteredCount = useMemo(() => {
    return new Set(
      sessions.filter((s) => s.outcome === "win").map((s) => s.clipSlug)
    ).size;
  }, [sessions]);

  const phenomenonStats = useMemo(() => {
    const keys: PhenomenonType[] = [
      "flap_t",
      "reduction",
      "linking",
      "elision",
      "assimilation",
      "contraction",
    ];
    return keys.map((key) => {
      const matching = fsrsCards.filter((c) => c.phenomenonTag === key);
      const avgStrength =
        matching.length === 0
          ? 0
          : Math.round(
              matching.reduce((acc, c) => acc + (100 - c.weaknessScore), 0) /
                matching.length
            );
      return {
        key,
        label: PHENOMENON_LABELS[key].label,
        count: matching.length,
        strength: avgStrength,
      };
    });
  }, [fsrsCards]);

  const handleConfirmReset = async () => {
    if (!user) return;
    setResetting(true);
    try {
      await resetUserProgressFirestore(user);
      dialogRef.current?.close();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.heading}>Hồ sơ tiến độ</h1>
        <p className={styles.subheading}>
          {user
            ? `Đang đồng bộ tiến độ cá nhân cho ${user.displayName || user.email || "tài khoản của bạn"}.`
            : "Đăng nhập bằng Google để lưu XP, chuỗi ngày và lịch ôn tập đa thiết bị."}
        </p>
      </header>

      {!user ? (
        <section className={styles.panel}>
          <div className={styles.dangerRow}>
            <div>
              <h2 className={styles.panelTitle}>Đồng bộ tiến độ học tập</h2>
              <p style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                Lưu lịch sử luyện nghe, kỷ lục Combo và hàng đợi Boss Fight giữa điện thoại
                và máy tính.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className={styles.btnGhost}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "var(--accent-primary)",
                color: "var(--accent-primary-fg)",
                borderColor: "transparent",
                fontWeight: 600,
              }}
            >
              <LogIn size={15} aria-hidden="true" />
              <span>{signingIn ? "Đang đăng nhập…" : "Sign in with Google"}</span>
            </button>
          </div>
        </section>
      ) : null}

      <section className={styles.statGrid} aria-label="Tổng quan thành tích">
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Tổng XP tích lũy</span>
          <span className={styles.statVal}>{profile.totalXp}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Combo cao nhất</span>
          <span className={styles.statVal}>x{profile.bestCombo}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Độ chính xác TB</span>
          <span className={styles.statVal}>{avgAccuracy}%</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Clip đã phá đảo</span>
          <span className={styles.statVal}>{masteredCount}</span>
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="mastery-heading">
        <h2 id="mastery-heading" className={styles.panelTitle}>
          Bản đồ phản xạ nối âm
        </h2>
        <div className={styles.barList}>
          {phenomenonStats.map((item) => (
            <div key={item.key} className={styles.barRow}>
              <div className={styles.barMeta}>
                <span>{item.label}</span>
                <span
                  className="font-mono tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  {item.count === 0 ? "Chưa luyện" : `${item.strength}% vững`}
                </span>
              </div>
              <div className={styles.barTrack}>
                <div
                  className={`${styles.barFill} ${
                    item.count > 0 && item.strength < 50 ? styles.barFillWeak : ""
                  }`.trim()}
                  style={{ inlineSize: `${item.strength}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="history-heading">
        <h2 id="history-heading" className={styles.panelTitle}>
          Lịch sử lượt chơi gần đây
        </h2>
        {sessions.length === 0 ? (
          <p style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
            {user
              ? "Chưa có lượt chơi nào. Hãy hoàn thành 1 câu Scramble, Sniper hoặc Shadowing để xem thống kê chi tiết."
              : "Đăng nhập Google và hoàn thành 1 câu luyện để lưu lịch sử tại đây."}
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">
                Các lượt chơi đã lưu
              </caption>
              <thead>
                <tr>
                  <th scope="col">Đoạn thoại</th>
                  <th scope="col">Chế độ</th>
                  <th scope="col">Kết quả</th>
                  <th scope="col">Điểm</th>
                  <th scope="col">Chính xác</th>
                  <th scope="col">Replay</th>
                  <th scope="col">Đánh giá</th>
                </tr>
              </thead>
              <tbody>
                {sessions.slice(0, 12).map((s) => (
                  <tr key={s.id}>
                    <td lang="en">{s.clipTitle}</td>
                    <td className="font-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {GAME_MODE_LABELS[s.mode]?.short ?? s.mode}
                    </td>
                    <td>
                      <span
                        className={
                          s.outcome === "win" ? styles.winBadge : styles.lossBadge
                        }
                      >
                        {s.outcome === "win" ? "Đạt" : "Luyện lại"}
                      </span>
                    </td>
                    <td className="tabular-nums font-mono">{s.score}</td>
                    <td className="tabular-nums font-mono">{s.accuracyPct}%</td>
                    <td className="tabular-nums font-mono">{s.replayCount}</td>
                    <td className="tabular-nums font-mono">
                      {s.inferredRating === 1
                        ? "Again"
                        : s.inferredRating === 2
                          ? "Hard"
                          : s.inferredRating === 3
                            ? "Good"
                            : "Easy"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Studio Mic Check</h2>
        <MicButton label="Kiểm tra đầu vào giọng nói" />
      </section>

      {user ? (
        <section className={styles.panel}>
          <div className={styles.dangerRow}>
            <div>
              <h2 className={styles.panelTitle}>Đặt lại tiến độ luyện tập</h2>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                Xóa lịch sử lượt chơi của bạn và khôi phục 3 thẻ Boss khởi đầu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.showModal()}
              className={styles.resetBtn}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset tiến độ</span>
            </button>
          </div>
        </section>
      ) : null}

      <dialog ref={dialogRef} aria-labelledby="reset-dialog-title">
        <div className={styles.dialogBody}>
          <h2 id="reset-dialog-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Xác nhận đặt lại tiến độ?
          </h2>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>
            Toàn bộ điểm XP, Combo và lịch sử luyện nghe sẽ được đặt lại từ đầu.
          </p>
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => dialogRef.current?.close()}
            >
              Hủy
            </button>
            <button
              type="button"
              className={styles.resetBtn}
              disabled={resetting}
              onClick={() => void handleConfirmReset()}
            >
              {resetting ? "Đang đặt lại…" : "Xóa & đặt lại"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
