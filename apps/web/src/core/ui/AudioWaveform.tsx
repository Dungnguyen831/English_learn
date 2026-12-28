"use client";

import type { WaveformHighlightRange } from "@english-learn/domain";
import type { KeyboardEvent, PointerEvent } from "react";
import styles from "./AudioWaveform.module.css";

interface AudioWaveformProps {
  peaks: number[];
  progress: number; // 0..1
  highlights?: WaveformHighlightRange[];
  showHighlights?: boolean;
  compact?: boolean;
  onSeek?: (ratio: number) => void;
  ariaLabel?: string;
}

export function AudioWaveform({
  peaks,
  progress,
  highlights = [],
  showHighlights = false,
  compact = false,
  onSeek,
  ariaLabel = "Sóng âm đoạn thoại — nhấn hoặc kéo để tua",
}: AudioWaveformProps) {
  const safeProgress = Math.max(0, Math.min(1, progress));
  const bars = compact ? peaks.filter((_, idx) => idx % 2 === 0) : peaks;

  const seekFromClientX = (clientX: number, rect: DOMRect) => {
    if (!onSeek || rect.width <= 0) return;
    const ratio = (clientX - rect.left) / rect.width;
    onSeek(Math.max(0, Math.min(1, ratio)));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (compact || !onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    seekFromClientX(e.clientX, rect);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (compact || !onSeek) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onSeek(Math.min(1, safeProgress + 0.08));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSeek(Math.max(0, safeProgress - 0.08));
    }
  };

  return (
    <div className={styles.waveformWrap}>
      <div
        className={`${styles.waveform} ${compact ? styles.compact : ""}`.trim()}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
        role={compact ? undefined : "slider"}
        tabIndex={compact ? undefined : 0}
        aria-label={compact ? undefined : ariaLabel}
        aria-hidden={compact ? true : undefined}
        aria-valuemin={compact ? undefined : 0}
        aria-valuemax={compact ? undefined : 100}
        aria-valuenow={compact ? undefined : Math.round(safeProgress * 100)}
      >
        {bars.map((peak, idx) => {
          const barRatio = (idx + 0.5) / Math.max(1, bars.length);
          const isPlayed = !compact && barRatio <= safeProgress;
          const isHighlighted =
            !compact &&
            showHighlights &&
            highlights.some(
              (h) => barRatio >= h.startRatio && barRatio <= h.endRatio
            );

          const heightPct = Math.round(Math.max(14, Math.min(100, peak * 100)));
          const barClass = isHighlighted
            ? isPlayed
              ? styles.highlightPlayed
              : styles.highlight
            : isPlayed
              ? styles.played
              : "";

          return (
            <span
              key={idx}
              className={`${styles.bar} ${barClass}`.trim()}
              style={{ blockSize: `${heightPct}%` }}
            />
          );
        })}

        {!compact && safeProgress > 0 && safeProgress < 1 ? (
          <span
            className={styles.playhead}
            style={{ insetInlineStart: `${safeProgress * 100}%` }}
            aria-hidden="true"
          />
        ) : null}
      </div>

      {!compact && showHighlights && highlights.length > 0 ? (
        <div className={styles.highlightLegend}>
          {highlights.map((h) => (
            <span key={h.id} className={styles.legendItem}>
              <span className={styles.legendDot} aria-hidden="true" />
              <span lang="en">{h.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
