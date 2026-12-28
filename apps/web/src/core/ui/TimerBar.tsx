"use client";

import styles from "./TimerBar.module.css";

interface TimerBarProps {
  remainingMs: number;
  timeLimitMs: number;
  className?: string;
}

export function TimerBar({ remainingMs, timeLimitMs, className = "" }: TimerBarProps) {
  const ratio =
    timeLimitMs > 0 ? Math.max(0, Math.min(1, remainingMs / timeLimitMs)) : 0;
  const pct = Math.round(ratio * 100);
  const stateClass =
    ratio <= 0.15 ? styles.danger : ratio <= 0.3 ? styles.warning : "";

  return (
    <div
      className={`${styles.track} ${className}`.trim()}
      role="progressbar"
      aria-label="Thời gian còn lại"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div
        className={`${styles.fill} ${stateClass}`.trim()}
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}
