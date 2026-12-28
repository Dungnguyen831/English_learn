"use client";

import { Zap } from "lucide-react";
import styles from "./ComboBadge.module.css";

interface ComboBadgeProps {
  combo: number;
  className?: string;
}

export function ComboBadge({ combo, className = "" }: ComboBadgeProps) {
  const tier =
    combo >= 10 ? styles.gold : combo >= 5 ? styles.hot : combo >= 2 ? styles.warm : "";

  return (
    <span
      key={combo}
      className={`${styles.badge} ${tier} ${combo >= 2 ? styles.pop : ""} ${className}`.trim()}
      aria-label={`Chuỗi combo hiện tại: ${combo}`}
    >
      <Zap size={13} strokeWidth={2.4} aria-hidden="true" />
      <span className={styles.count}>x{combo}</span>
      <span className={styles.label}>COMBO</span>
    </span>
  );
}
