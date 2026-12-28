"use client";

import { useEffect } from "react";

export interface GameShortcutHandlers {
  onTogglePlay: () => void;
  onReplay: () => void;
  onSlowDown: () => void;
  onSpeedUp: () => void;
  onSelectIndex: (oneBasedIndex: number) => void;
  onBackspace: (clearAll: boolean) => void;
  onHint: () => void;
  onEnter: () => void;
  onEscape: () => void;
  onFocusWindow?: () => void;
  onVoiceToggle?: () => void;
  onToggleHelp?: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function useGameShortcuts(handlers: GameShortcutHandlers, active = true): void {
  useEffect(() => {
    if (!active) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const hasOpenDialog = Boolean(document.querySelector("dialog[open]"));
      if (e.key === "Escape") {
        if (!hasOpenDialog) {
          e.preventDefault();
          handlers.onEscape();
        }
        return;
      }

      if (hasOpenDialog || isEditableTarget(e.target)) return;

      if (e.code === "Space") {
        e.preventDefault();
        handlers.onTogglePlay();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "r") {
        e.preventDefault();
        handlers.onReplay();
        return;
      }
      if (e.key === "[") {
        e.preventDefault();
        handlers.onSlowDown();
        return;
      }
      if (e.key === "]") {
        e.preventDefault();
        handlers.onSpeedUp();
        return;
      }
      if (e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        handlers.onSelectIndex(Number(e.key));
        return;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        handlers.onBackspace(e.shiftKey);
        return;
      }
      if (lower === "h") {
        e.preventDefault();
        handlers.onHint();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        handlers.onEnter();
        return;
      }
      if (lower === "f" && handlers.onFocusWindow) {
        e.preventDefault();
        handlers.onFocusWindow();
        return;
      }
      if (lower === "v" && handlers.onVoiceToggle) {
        e.preventDefault();
        handlers.onVoiceToggle();
        return;
      }
      if (e.key === "?" && handlers.onToggleHelp) {
        e.preventDefault();
        handlers.onToggleHelp();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlers, active]);
}
