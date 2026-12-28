"use client";

import {
  ArrowRight,
  BookOpen,
  Crosshair,
  MessageSquare,
  Mic,
  Play,
  ShieldAlert,
  Shuffle,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { sortDueBossCards } from "@english-learn/domain";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { GameCard, MicButton } from "@/core/ui";
import styles from "./DashboardView.module.css";

export function DashboardView() {
  const { user, dataLoaded, profile, sessions, fsrsCards } = useFirebase();

  const dueCards = useMemo(
    () => (user ? sortDueBossCards(fsrsCards) : []),
    [fsrsCards, user]
  );
  const dueSlugSet = useMemo(() => new Set(dueCards.map((c) => c.clipSlug)), [dueCards]);

  const bestScoreBySlug = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.outcome === "win") {
        map.set(s.clipSlug, Math.max(map.get(s.clipSlug) ?? 0, s.score));
      }
    }
    return map;
  }, [sessions]);

  const avgAccuracy = useMemo(() => {
    if (sessions.length === 0) return 0;
    const sum = sessions.reduce((acc, s) => acc + s.accuracyPct, 0);
    return Math.round(sum / sessions.length);
  }, [sessions]);

  const quickClips = MOCK_MEDIA_CLIPS.slice(0, 3);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.heading}>Hôm nay luyện gì?</h1>
          <p className={styles.subheading}>
            Phiên ngắn 5–8 phút · Tập trung bắt nối âm thật &amp; phản xạ tức thì.
          </p>
        </div>
      </header>

      <section className={styles.hero} aria-label="Nhiệm vụ chính hôm nay">
        <div className={styles.heroBody}>
          <span className={styles.heroMeta}>Phiên khuyến nghị · Subtitle Scramble</span>
          <h2 className={styles.heroTitle}>Ghép thoại tốc độ tự nhiên (5 câu)</h2>
          <p className={styles.heroDesc}>
            Nghe các đoạn thoại đời thực 158–192 WPM có bẫy đồng âm, nối âm Flap-T và
            nuốt âm. Dùng phím tắt <strong>Space</strong>, <strong>R</strong>,{" "}
            <strong>1–9</strong>, <strong>Enter</strong> hoặc chạm nhanh trên di động.
          </p>
          <div className={styles.ctaRow}>
            <Link href="/play/subtitle-scramble/session" className={styles.primaryBtn}>
              <Play size={16} fill="currentColor" aria-hidden="true" />
              <span>Bắt đầu phiên 5 câu</span>
            </Link>
            <Link href="/boss-fight" className={styles.secondaryBtn}>
              <ShieldAlert size={16} aria-hidden="true" />
              <span>
                {user && dataLoaded
                  ? `Đánh Boss (${dueCards.length} câu yếu)`
                  : "Đánh Boss"}
              </span>
            </Link>
          </div>
        </div>

        <div className={styles.metricsStrip}>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>XP hôm nay</span>
            <span className={styles.metricValue}>
              {profile.dailyXp}/{profile.dailyGoalXp}
            </span>
          </div>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Chuỗi ngày</span>
            <span className={styles.metricValue}>{profile.streakCount}d</span>
          </div>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Combo kỷ lục</span>
            <span className={styles.metricValue}>x{profile.bestCombo}</span>
          </div>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Độ chính xác</span>
            <span className={styles.metricValue}>{avgAccuracy}%</span>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="modes-heading">
        <div className={styles.sectionHead}>
          <h2 id="modes-heading" className={styles.sectionTitle}>
            6 Chế độ Arcade thực chiến
          </h2>
        </div>

        <div className={styles.modeGrid}>
          <Link
            href="/play/subtitle-scramble/session"
            className={`${styles.modeCard} ${styles.modeCardLive}`}
          >
            <div className={styles.modeTop}>
              <span className={styles.modeIcon} aria-hidden="true">
                <Shuffle size={16} />
              </span>
              <span className={styles.modeStatusLive}>Chơi ngay</span>
            </div>
            <h3 className={styles.modeTitle}>Subtitle Scramble</h3>
            <p className={styles.modeDesc}>
              Nghe thoại nhanh, né từ nhiễu đồng âm và ghép câu trước khi hết giờ.
            </p>
          </Link>

          <Link
            href="/boss-fight"
            className={`${styles.modeCard} ${styles.modeCardLive}`}
          >
            <div className={styles.modeTop}>
              <span className={styles.modeIcon} aria-hidden="true">
                <ShieldAlert size={16} />
              </span>
              <span className={styles.modeStatusBoss}>
                {user && dataLoaded ? `${dueCards.length} đến hạn` : "Ôn ngắt quãng"}
              </span>
            </div>
            <h3 className={styles.modeTitle}>Boss Fight</h3>
            <p className={styles.modeDesc}>
              Tự động gom các câu nghe sai &amp; hay replay thành màn ôn tập ngắt quãng.
            </p>
          </Link>

          <Link
            href="/play/connected-speech-sniper/session"
            className={`${styles.modeCard} ${styles.modeCardLive}`}
          >
            <div className={styles.modeTop}>
              <span className={styles.modeIcon} aria-hidden="true">
                <Crosshair size={16} />
              </span>
              <span className={styles.modeStatusLive}>Chơi ngay</span>
            </div>
            <h3 className={styles.modeTitle}>Connected Speech Sniper</h3>
            <p className={styles.modeDesc}>
              Đục lỗ đúng cụm nối âm/giảm âm (whaddaya, didja, lemme) để luyện bắt âm.
            </p>
          </Link>

          <Link
            href="/play/shadowing-rhythm/session"
            className={`${styles.modeCard} ${styles.modeCardLive}`}
          >
            <div className={styles.modeTop}>
              <span className={styles.modeIcon} aria-hidden="true">
                <Mic size={16} />
              </span>
              <span className={styles.modeStatusLive}>Chơi ngay</span>
            </div>
            <h3 className={styles.modeTitle}>Shadowing Rhythm</h3>
            <p className={styles.modeDesc}>
              Nói đuổi theo nhịp sóng âm nhân vật, chấm tốc độ WPM và độ khớp từ khóa.
            </p>
          </Link>

          <Link
            href="/play/npc-survival"
            className={`${styles.modeCard} ${styles.modeCardLive}`}
          >
            <div className={styles.modeTop}>
              <span className={styles.modeIcon} aria-hidden="true">
                <MessageSquare size={16} />
              </span>
              <span className={styles.modeStatusLive}>Chơi ngay</span>
            </div>
            <h3 className={styles.modeTitle}>NPC Survival Quest</h3>
            <p className={styles.modeDesc}>
              Nhập vai đối thoại giọng nói với AI có giới hạn lượt nói và điều kiện thắng.
            </p>
          </Link>

          <Link
            href="/vocab"
            className={`${styles.modeCard} ${styles.modeCardLive}`}
          >
            <div className={styles.modeTop}>
              <span className={styles.modeIcon} aria-hidden="true">
                <BookOpen size={16} />
              </span>
              <span className={styles.modeStatusLive}>Chơi ngay</span>
            </div>
            <h3 className={styles.modeTitle}>Vocab Sprint</h3>
            <p className={styles.modeDesc}>
              32 cụm từ thực chiến US/UK qua 3 cấp độ thích ứng kèm Sổ từ cá nhân.
            </p>
          </Link>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="quick-clips-heading">
        <div className={styles.sectionHead}>
          <h2 id="quick-clips-heading" className={styles.sectionTitle}>
            Luyện nhanh từ kho thoại
          </h2>
          <Link href="/library" className={styles.sectionLink}>
            Xem tất cả {MOCK_MEDIA_CLIPS.length} clip{" "}
            <ArrowRight
              size={13}
              style={{ display: "inline", verticalAlign: "-2px" }}
              aria-hidden="true"
            />
          </Link>
        </div>

        <div className={styles.clipGrid}>
          {quickClips.map((clip) => {
            const best = bestScoreBySlug.get(clip.slug);
            const status =
              best !== undefined ? "mastered" : dueSlugSet.has(clip.slug) ? "due" : "new";
            return (
              <GameCard
                key={clip.id}
                clip={clip}
                status={status}
                bestScore={best}
              />
            );
          })}
        </div>
      </section>

      <section className={styles.micPanel} aria-label="Kiểm tra micro nhanh">
        <div className={styles.micInfo}>
          <h2 className={styles.micTitle}>Kiểm tra Micro Studio</h2>
          <p className={styles.micDesc}>
            Kiểm tra phản hồi vòng sóng âm lượng trực tiếp trước khi luyện nói Shadowing.
          </p>
        </div>
        <MicButton label="Test Mic" />
      </section>
    </div>
  );
}
