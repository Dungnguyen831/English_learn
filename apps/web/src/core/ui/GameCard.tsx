import type { MediaClip } from "@english-learn/domain";
import { ArrowRight, CheckCircle2, Flame } from "lucide-react";
import Link from "next/link";
import { GAME_MODE_LABELS, PHENOMENON_LABELS } from "../lib/labels";
import { AudioWaveform } from "./AudioWaveform";
import styles from "./GameCard.module.css";

export type PlayableCardMode =
  | "subtitle_scramble"
  | "connected_speech_sniper"
  | "shadowing_rhythm";

interface GameCardProps {
  clip: MediaClip;
  status?: "new" | "due" | "mastered";
  bestScore?: number;
  mode?: PlayableCardMode;
}

export function GameCard({
  clip,
  status = "new",
  bestScore,
  mode = "subtitle_scramble",
}: GameCardProps) {
  const modeMeta = GAME_MODE_LABELS[mode];
  return (
    <article className={styles.card}>
      <div className={styles.topRow}>
        <div className={styles.metaBadges}>
          <span className={styles.cefrBadge}>
            {clip.difficultyCefr} · {clip.accent}
          </span>
          <span className={styles.wpm}>{clip.speechRateWpm} WPM</span>
        </div>

        {status === "due" ? (
          <span className={`${styles.statusBadge} ${styles.statusDue}`}>
            <Flame size={11} aria-hidden="true" />
            Ôn Boss
          </span>
        ) : status === "mastered" ? (
          <span className={`${styles.statusBadge} ${styles.statusMastered}`}>
            <CheckCircle2 size={11} aria-hidden="true" />
            {bestScore !== undefined ? `${bestScore} đ` : "Vững"}
          </span>
        ) : (
          <span className={`${styles.statusBadge} ${styles.statusNew}`}>Mới</span>
        )}
      </div>

      <div className={styles.body}>
        <h3 className={styles.title} lang="en">
          {clip.title}
        </h3>
        <p className={styles.source}>
          {clip.sourceName} · {clip.sceneTimestamp}
        </p>
        <div className={styles.tags}>
          {clip.tags.slice(0, 3).map((tag) => (
            <span key={tag} className={styles.tag}>
              {PHENOMENON_LABELS[tag]?.short ?? tag}
            </span>
          ))}
        </div>
      </div>

      <div className={styles.footer}>
        <div className={styles.wavePreview}>
          <AudioWaveform peaks={clip.waveformPeaks} progress={0} compact />
        </div>
        <Link
          href={`/play/${modeMeta.routeSlug}/${clip.slug}`}
          className={styles.playLink}
        >
          <span>{mode === "subtitle_scramble" ? "Chơi ngay" : modeMeta.short}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
