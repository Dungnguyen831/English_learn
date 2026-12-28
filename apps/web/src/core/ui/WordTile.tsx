"use client";

import { Check, X } from "lucide-react";
import styles from "./WordTile.module.css";

export type WordTileVariant = "bank" | "selected" | "ghost" | "correct" | "wrong";

interface WordTileProps {
  text: string;
  variant?: WordTileVariant;
  shortcutNumber?: number;
  disabled?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

export function WordTile({
  text,
  variant = "bank",
  shortcutNumber,
  disabled = false,
  onClick,
  ariaLabel,
}: WordTileProps) {
  const variantClass =
    variant === "selected"
      ? styles.selected
      : variant === "ghost"
        ? styles.ghost
        : variant === "correct"
          ? styles.correct
          : variant === "wrong"
            ? styles.wrong
            : "";

  const showShortcut =
    variant === "bank" && shortcutNumber !== undefined && shortcutNumber >= 1 && shortcutNumber <= 9;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || variant === "ghost"}
      className={`${styles.tile} ${variantClass} ${
        showShortcut ? styles.withShortcut : ""
      }`.trim()}
      aria-label={ariaLabel ?? text}
    >
      {showShortcut ? (
        <span className={styles.shortcut} aria-hidden="true">
          {shortcutNumber}
        </span>
      ) : null}
      <span lang="en">{text}</span>
      {variant === "correct" ? (
        <Check size={14} strokeWidth={2.5} aria-hidden="true" />
      ) : null}
      {variant === "wrong" ? (
        <X size={14} strokeWidth={2.5} aria-hidden="true" />
      ) : null}
    </button>
  );
}
