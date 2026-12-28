"use client";

import type { MediaClip } from "@english-learn/domain";

export interface PlaybackSnapshot {
  isPlaying: boolean;
  progress: number; // 0..1
  currentTimeMs: number;
  durationMs: number;
  playbackRate: 0.75 | 1 | 1.15;
}

type Listener = (snapshot: PlaybackSnapshot) => void;

/**
 * Unified clip playback engine:
 * - Uses HTMLAudioElement if clip.audioUrl is provided.
 * - Falls back seamlessly to SpeechSynthesis (accent-matched en-US / en-GB) + 60fps playhead clock
 *   so prototype mode works cleanly with zero backend audio hosting or API keys.
 */
export class ClipAudioEngine {
  private clip: MediaClip | null = null;
  private isPlaying = false;
  private playbackRate: 0.75 | 1 | 1.15 = 1;
  private currentTimeMs = 0;
  private rafId: number | null = null;
  private lastTickAt = 0;
  private audioEl: HTMLAudioElement | null = null;
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  getSnapshot(): PlaybackSnapshot {
    const durationMs = this.clip?.durationMs ?? 3600;
    return {
      isPlaying: this.isPlaying,
      progress: durationMs > 0 ? Math.min(1, Math.max(0, this.currentTimeMs / durationMs)) : 0,
      currentTimeMs: this.currentTimeMs,
      durationMs,
      playbackRate: this.playbackRate,
    };
  }

  load(clip: MediaClip): void {
    this.stop();
    this.clip = clip;
    this.currentTimeMs = 0;
    if (typeof window !== "undefined" && clip.audioUrl) {
      this.audioEl = new Audio(clip.audioUrl);
      this.audioEl.preservesPitch = true;
      this.audioEl.playbackRate = this.playbackRate;
      this.audioEl.onended = () => {
        this.isPlaying = false;
        this.currentTimeMs = clip.durationMs;
        this.stopRaf();
        this.emit();
      };
    } else {
      this.audioEl = null;
    }
    this.emit();
  }

  setRate(rate: 0.75 | 1 | 1.15): void {
    this.playbackRate = rate;
    if (this.audioEl) {
      this.audioEl.playbackRate = rate;
    }
    if (this.isPlaying) {
      const resumeMs = this.currentTimeMs;
      this.stopSpeech();
      if (!this.audioEl) {
        this.speakFromRatio(resumeMs / Math.max(1, this.clip?.durationMs ?? 1));
      }
    }
    this.emit();
  }

  stepRate(direction: -1 | 1): 0.75 | 1 | 1.15 {
    const steps: Array<0.75 | 1 | 1.15> = [0.75, 1, 1.15];
    const currentIdx = steps.indexOf(this.playbackRate);
    const nextIdx = Math.max(0, Math.min(steps.length - 1, currentIdx + direction));
    const next = steps[nextIdx] ?? 1;
    this.setRate(next);
    return next;
  }

  play(fromMs?: number): void {
    if (!this.clip) return;
    if (fromMs !== undefined) {
      this.currentTimeMs = Math.max(0, Math.min(this.clip.durationMs, fromMs));
    } else if (this.currentTimeMs >= this.clip.durationMs - 60) {
      this.currentTimeMs = 0;
    }

    this.isPlaying = true;
    this.lastTickAt = performance.now();

    if (this.audioEl) {
      this.audioEl.currentTime = this.currentTimeMs / 1000;
      this.audioEl.playbackRate = this.playbackRate;
      void this.audioEl.play().catch(() => {
        // fallback silently to clock + TTS if media blocked
        this.speakFromRatio(this.currentTimeMs / Math.max(1, this.clip!.durationMs));
      });
    } else {
      this.speakFromRatio(this.currentTimeMs / Math.max(1, this.clip.durationMs));
    }

    this.startRaf();
    this.emit();
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.stopRaf();
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.stopSpeech();
    this.emit();
  }

  toggle(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  replay(): void {
    this.play(0);
  }

  seekToRatio(ratio: number, autoPlay = true): void {
    if (!this.clip) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    this.currentTimeMs = clamped * this.clip.durationMs;
    if (this.audioEl) {
      this.audioEl.currentTime = this.currentTimeMs / 1000;
    }
    if (autoPlay) {
      this.play(this.currentTimeMs);
    } else {
      this.stopSpeech();
      this.emit();
    }
  }

  stop(): void {
    this.isPlaying = false;
    this.stopRaf();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
    this.stopSpeech();
    this.currentTimeMs = 0;
    this.emit();
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }

  private startRaf(): void {
    this.stopRaf();
    const tick = (now: number) => {
      if (!this.isPlaying || !this.clip) return;
      if (this.audioEl && !this.audioEl.paused) {
        this.currentTimeMs = this.audioEl.currentTime * 1000;
      } else {
        const dt = (now - this.lastTickAt) * this.playbackRate;
        this.currentTimeMs += dt;
      }
      this.lastTickAt = now;

      if (this.currentTimeMs >= this.clip.durationMs) {
        this.currentTimeMs = this.clip.durationMs;
        this.isPlaying = false;
        this.stopRaf();
        this.emit();
        return;
      }

      this.emit();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopRaf(): void {
    if (this.rafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private stopSpeech(): void {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore headless browser speechSynthesis quirks
      }
    }
  }

  private speakFromRatio(ratio: number): void {
    if (!this.clip || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const words = this.clip.transcript.words;
      const startIndex = Math.min(
        Math.max(0, words.length - 1),
        Math.floor(ratio * words.length)
      );
      const phrase =
        ratio <= 0.08
          ? this.clip.transcript.fullText
          : words
              .slice(startIndex)
              .map((w) => w.text)
              .join(" ");

      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.lang = this.clip.accent === "UK" ? "en-GB" : "en-US";
      utterance.rate = this.playbackRate;

      const voices = window.speechSynthesis.getVoices();
      const preferredPrefix = this.clip.accent === "UK" ? "en-gb" : "en-us";
      const match = voices.find((v) =>
        v.lang.toLowerCase().startsWith(preferredPrefix)
      );
      if (match) utterance.voice = match;

      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore if speech synthesis is unavailable
    }
  }
}
