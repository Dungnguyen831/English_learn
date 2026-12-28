"use client";

import type { AccentType } from "@english-learn/domain";

const blobCache = new Map<string, Promise<string | null>>();

function getCachedBlobUrl(url: string): Promise<string | null> {
  const existing = blobCache.get(url);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    try {
      const res = await fetch(url, { cache: "force-cache" });
      if (!res.ok) return null;
      const blob = await res.blob();
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  })();

  blobCache.set(url, task);
  return task;
}

/**
 * Lightweight voice player for NPC Survival Quest:
 * - Plays pre-generated neural MP3 opening lines from RAM Blob cache.
 * - Uses accent-matched Web Speech API for dynamic NPC replies & native rewrite playback.
 * - Guards rapid taps with a monotonic playSeq counter.
 */
export class NpcVoicePlayer {
  private audioEl: HTMLAudioElement | null = null;
  private playSeq = 0;
  private playingId: string | null = null;
  private listeners = new Set<(playingId: string | null) => void>();

  subscribe(listener: (playingId: string | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.playingId);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setPlayingId(id: string | null): void {
    if (this.playingId === id) return;
    this.playingId = id;
    for (const listener of this.listeners) {
      listener(id);
    }
  }

  preload(url?: string): void {
    if (typeof window === "undefined" || !url) return;
    void getCachedBlobUrl(url);
  }

  async playMessage(input: {
    id: string;
    text: string;
    accent: AccentType;
    audioUrl?: string;
    rate?: number;
  }): Promise<void> {
    if (typeof window === "undefined") return;

    // Toggle off if tapping the currently playing message
    if (this.playingId === input.id) {
      this.stop();
      return;
    }

    this.stop();
    const seq = ++this.playSeq;
    this.setPlayingId(input.id);

    if (input.audioUrl) {
      const cachedUrl = await getCachedBlobUrl(input.audioUrl);
      if (this.playSeq !== seq) return;
      const src = cachedUrl ?? input.audioUrl;
      const audio = new Audio(src);
      audio.preload = "auto";
      audio.preservesPitch = true;
      (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch =
        true;
      audio.playbackRate = input.rate ?? 1;
      this.audioEl = audio;

      audio.onended = () => {
        if (this.playSeq !== seq) return;
        this.audioEl = null;
        this.setPlayingId(null);
      };
      audio.onerror = () => {
        if (this.playSeq !== seq) return;
        this.audioEl = null;
        this.speakViaTts(seq, input.text, input.accent, input.rate ?? 1);
      };

      try {
        await audio.play();
        return;
      } catch (err) {
        if (this.playSeq !== seq) return;
        const name =
          err && typeof err === "object" && "name" in err
            ? String((err as { name: unknown }).name)
            : "";
        if (name === "NotAllowedError" || name === "AbortError") {
          this.audioEl = null;
          this.setPlayingId(null);
          return;
        }
        this.audioEl = null;
      }
    }

    this.speakViaTts(seq, input.text, input.accent, input.rate ?? 1);
  }

  private speakViaTts(
    seq: number,
    text: string,
    accent: AccentType,
    rate: number
  ): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      if (this.playSeq === seq) this.setPlayingId(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const preferredPrefix = accent === "UK" ? "en-gb" : "en-us";
      utterance.lang = accent === "UK" ? "en-GB" : "en-US";
      utterance.rate = rate;

      const voices = window.speechSynthesis.getVoices();
      const match = voices.find((v) =>
        v.lang.toLowerCase().startsWith(preferredPrefix)
      );
      if (match) utterance.voice = match;

      utterance.onend = () => {
        if (this.playSeq === seq) this.setPlayingId(null);
      };
      utterance.onerror = () => {
        if (this.playSeq === seq) this.setPlayingId(null);
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      if (this.playSeq === seq) this.setPlayingId(null);
    }
  }

  stop(): void {
    this.playSeq++;
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      this.audioEl.pause();
      this.audioEl = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore headless browser quirks
      }
    }
    this.setPlayingId(null);
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }
}
