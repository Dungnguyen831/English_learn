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

interface CachedMedia {
  blobUrl: string;
  audioBuffer: AudioBuffer | null;
  durationMs: number | null;
}

const mediaCache = new Map<string, Promise<CachedMedia | null>>();
let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

function decodeAudioBufferSafe(
  ctx: AudioContext,
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer | null> {
  // Always pass a sliced copy because decodeAudioData detaches the buffer
  const copy = arrayBuffer.slice(0);
  return new Promise((resolve) => {
    try {
      const maybePromise = ctx.decodeAudioData(
        copy,
        (decoded) => resolve(decoded),
        () => resolve(null)
      );
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(resolve).catch(() => resolve(null));
      }
    } catch {
      resolve(null);
    }
  });
}

function fetchAndCacheMedia(url: string): Promise<CachedMedia | null> {
  const existing = mediaCache.get(url);
  if (existing) return existing;

  const task = (async (): Promise<CachedMedia | null> => {
    try {
      const res = await fetch(url, { cache: "force-cache" });
      if (!res.ok) return null;
      const arrayBuffer = await res.arrayBuffer();
      const contentType = res.headers.get("content-type") || "audio/mpeg";
      const blob = new Blob([arrayBuffer], { type: contentType });
      const blobUrl = URL.createObjectURL(blob);

      let audioBuffer: AudioBuffer | null = null;
      let durationMs: number | null = null;
      const ctx = getSharedAudioContext();
      if (ctx) {
        audioBuffer = await decodeAudioBufferSafe(ctx, arrayBuffer);
        if (audioBuffer && Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
          durationMs = Math.round(audioBuffer.duration * 1000);
        }
      }

      return { blobUrl, audioBuffer, durationMs };
    } catch {
      return null;
    }
  })();

  mediaCache.set(url, task);
  return task;
}

/**
 * Studio-grade clip playback engine built for zero-latency rapid replay (Desktop + iOS Safari 4G):
 * - Caches each MP3 in RAM (both Web Audio AudioBuffer and local Blob URL) so rapid replays
 *   never re-hit the network or trigger iOS byte-range seek stutter.
 * - Uses Web Audio AudioBufferSourceNode at 1.0x for instant (<2ms) replay & exact range slicing
 *   with a micro anti-click fade.
 * - Uses pitch-preserved HTMLAudioElement (backed by RAM Blob URL) at 0.75x / 1.15x so voices stay natural.
 * - Guards every async play() / onended callback with a monotonic playSeq counter so rapid clicks
 *   never let a stale AbortError cancel the newest playback.
 */
export class ClipAudioEngine {
  private clip: MediaClip | null = null;
  private cachedMedia: CachedMedia | null = null;
  private isPlaying = false;
  private playbackRate: 0.75 | 1 | 1.15 = 1;
  private currentTimeMs = 0;
  private actualDurationMs: number | null = null;
  private stopAtMs: number | null = null;
  private mediaLoadFailed = false;

  // Monotonic sequence token to ignore stale async callbacks on rapid replay
  private playSeq = 0;
  private rafId: number | null = null;
  private lastTickAt = 0;

  // Active Web Audio source (used at 1.0x when AudioBuffer is cached)
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private webAudioStartCtxTime = 0;
  private webAudioStartOffsetMs = 0;

  // Pitch-preserved HTMLAudioElement (used at 0.75x / 1.15x or before decode finishes)
  private audioEl: HTMLAudioElement | null = null;
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  preload(audioUrl?: string): void {
    if (typeof window === "undefined" || !audioUrl) return;
    void fetchAndCacheMedia(audioUrl);
  }

  private getDurationMs(): number {
    return this.actualDurationMs ?? this.clip?.durationMs ?? 3600;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  getSnapshot(): PlaybackSnapshot {
    const durationMs = this.getDurationMs();
    return {
      isPlaying: this.isPlaying,
      progress:
        durationMs > 0
          ? Math.min(1, Math.max(0, this.currentTimeMs / durationMs))
          : 0,
      currentTimeMs: this.currentTimeMs,
      durationMs,
      playbackRate: this.playbackRate,
    };
  }

  private createHtmlAudio(src: string): HTMLAudioElement {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.preservesPitch = true;
    (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch =
      true;
    audio.playbackRate = this.playbackRate;

    audio.onloadedmetadata = () => {
      if (this.audioEl !== audio) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.actualDurationMs = Math.round(audio.duration * 1000);
        this.emit();
      }
    };

    audio.onerror = () => {
      if (this.audioEl !== audio) return;
      this.mediaLoadFailed = true;
    };

    audio.onended = () => {
      if (this.audioEl !== audio || this.activeSource) return;
      this.isPlaying = false;
      this.stopAtMs = null;
      this.currentTimeMs = this.getDurationMs();
      this.stopRaf();
      this.emit();
    };

    return audio;
  }

  load(clip: MediaClip): void {
    this.stop();
    this.clip = clip;
    this.cachedMedia = null;
    this.currentTimeMs = 0;
    this.actualDurationMs = null;
    this.stopAtMs = null;
    this.mediaLoadFailed = false;

    if (typeof window !== "undefined" && clip.audioUrl) {
      const targetUrl = clip.audioUrl;
      this.audioEl = this.createHtmlAudio(targetUrl);

      void fetchAndCacheMedia(targetUrl).then((cached) => {
        if (!cached || this.clip?.audioUrl !== targetUrl) return;
        this.cachedMedia = cached;
        if (cached.durationMs && cached.durationMs > 0) {
          this.actualDurationMs = cached.durationMs;
        }
        // Swap HTMLAudioElement to local RAM blobUrl when idle so 0.75x/1.15x seeks are 0ms
        if (!this.isPlaying) {
          if (this.audioEl) {
            this.audioEl.onloadedmetadata = null;
            this.audioEl.onerror = null;
            this.audioEl.onended = null;
          }
          this.audioEl = this.createHtmlAudio(cached.blobUrl);
        }
        this.emit();
      });
    } else {
      this.audioEl = null;
    }
    this.emit();
  }

  setRate(rate: 0.75 | 1 | 1.15): void {
    const prevRate = this.playbackRate;
    this.playbackRate = rate;
    if (this.audioEl) {
      this.audioEl.playbackRate = rate;
    }
    if (this.isPlaying && prevRate !== rate) {
      const resumeMs = this.currentTimeMs;
      const resumeStopAt = this.stopAtMs ?? undefined;
      this.play(resumeMs, resumeStopAt);
      return;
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

  private stopWebAudioNode(): void {
    const src = this.activeSource;
    const gain = this.activeGain;
    this.activeSource = null;
    this.activeGain = null;
    if (src) {
      src.onended = null;
      try {
        if (gain && sharedAudioCtx) {
          const now = sharedAudioCtx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0, now + 0.005);
          src.stop(now + 0.006);
        } else {
          src.stop();
        }
      } catch {
        // already stopped
      }
    }
  }

  private tryPlayWebAudio(seq: number, startMs: number, stopAtMs: number | null): boolean {
    if (this.playbackRate !== 1) return false;
    const buffer = this.cachedMedia?.audioBuffer;
    if (!buffer) return false;
    const ctx = getSharedAudioContext();
    if (!ctx) return false;

    this.stopWebAudioNode();
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }

    const startSec = Math.max(0, Math.min(buffer.duration - 0.01, startMs / 1000));
    const rangeDurSec =
      stopAtMs !== null
        ? Math.max(0.08, (stopAtMs - startMs) / 1000)
        : Math.max(0.08, buffer.duration - startSec);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.005);

    source.connect(gain);
    gain.connect(ctx.destination);

    this.activeSource = source;
    this.activeGain = gain;
    this.webAudioStartCtxTime = now;
    this.webAudioStartOffsetMs = startSec * 1000;

    source.onended = () => {
      if (this.playSeq !== seq || this.activeSource !== source) return;
      this.activeSource = null;
      this.activeGain = null;
      this.isPlaying = false;
      this.currentTimeMs = stopAtMs !== null ? stopAtMs : this.getDurationMs();
      this.stopAtMs = null;
      this.stopRaf();
      this.emit();
    };

    try {
      source.start(0, startSec, rangeDurSec);
      return true;
    } catch {
      this.activeSource = null;
      this.activeGain = null;
      return false;
    }
  }

  play(fromMs?: number, stopAtMs?: number): void {
    if (!this.clip) return;
    const seq = ++this.playSeq;
    const durationMs = this.getDurationMs();

    this.stopAtMs =
      stopAtMs !== undefined
        ? Math.max(0, Math.min(durationMs, stopAtMs))
        : null;

    if (fromMs !== undefined) {
      this.currentTimeMs = Math.max(0, Math.min(durationMs, fromMs));
    } else if (this.currentTimeMs >= durationMs - 60) {
      this.currentTimeMs = 0;
    }

    this.stopSpeech();
    this.isPlaying = true;
    this.lastTickAt = performance.now();

    // Fast path: 0ms RAM Web Audio buffer at 1.0x (immune to iOS Safari rapid-replay lag)
    if (this.tryPlayWebAudio(seq, this.currentTimeMs, this.stopAtMs)) {
      this.startRaf();
      this.emit();
      return;
    }

    // Ensure Web Audio node is stopped when switching to HTMLAudioElement
    this.stopWebAudioNode();

    if (this.audioEl && !this.mediaLoadFailed) {
      // Upgrade to RAM blobUrl if cached and not yet swapped
      if (
        this.cachedMedia?.blobUrl &&
        this.audioEl.src !== this.cachedMedia.blobUrl
      ) {
        this.audioEl.pause();
        this.audioEl.onloadedmetadata = null;
        this.audioEl.onerror = null;
        this.audioEl.onended = null;
        this.audioEl = this.createHtmlAudio(this.cachedMedia.blobUrl);
      }

      const activeAudio = this.audioEl;
      activeAudio.playbackRate = this.playbackRate;
      try {
        activeAudio.currentTime = this.currentTimeMs / 1000;
      } catch {
        // Ignore seek errors before metadata is ready
      }

      void activeAudio.play().catch((err: unknown) => {
        // Ignore stale rejections from an older rapid click!
        if (this.playSeq !== seq || this.audioEl !== activeAudio) return;
        const errName =
          err && typeof err === "object" && "name" in err
            ? String((err as { name: unknown }).name)
            : "";
        if (errName === "AbortError") {
          return;
        }
        if (errName === "NotAllowedError") {
          this.isPlaying = false;
          this.stopAtMs = null;
          this.stopRaf();
          this.emit();
          return;
        }
        this.mediaLoadFailed = true;
        if (this.isPlaying) {
          this.speakFromRatio(this.currentTimeMs / Math.max(1, this.getDurationMs()));
        }
      });
    } else {
      this.speakFromRatio(this.currentTimeMs / Math.max(1, durationMs));
    }

    this.startRaf();
    this.emit();
  }

  playRange(startMs: number, endMs: number): void {
    if (!this.clip) return;
    const durationMs = this.getDurationMs();
    const safeStart = Math.max(0, Math.min(durationMs, startMs));
    const safeEnd = Math.max(safeStart + 250, Math.min(durationMs, endMs));
    this.play(safeStart, safeEnd);
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.playSeq++;
    this.isPlaying = false;
    this.stopAtMs = null;
    this.stopRaf();
    this.stopWebAudioNode();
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
    this.currentTimeMs = clamped * this.getDurationMs();
    this.stopAtMs = null;
    if (autoPlay) {
      this.play(this.currentTimeMs);
    } else {
      this.playSeq++;
      this.isPlaying = false;
      this.stopRaf();
      this.stopWebAudioNode();
      if (this.audioEl && !this.mediaLoadFailed) {
        this.audioEl.pause();
        try {
          this.audioEl.currentTime = this.currentTimeMs / 1000;
        } catch {
          // Ignore seek errors before metadata is ready
        }
      }
      this.stopSpeech();
      this.emit();
    }
  }

  stop(): void {
    this.playSeq++;
    this.isPlaying = false;
    this.stopAtMs = null;
    this.stopRaf();
    this.stopWebAudioNode();
    if (this.audioEl) {
      this.audioEl.pause();
      try {
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore reset error
      }
    }
    this.stopSpeech();
    this.currentTimeMs = 0;
    this.emit();
  }

  dispose(): void {
    this.stop();
    if (this.audioEl) {
      this.audioEl.onloadedmetadata = null;
      this.audioEl.onerror = null;
      this.audioEl.onended = null;
      this.audioEl = null;
    }
    this.listeners.clear();
  }

  private startRaf(): void {
    this.stopRaf();
    const tick = (now: number) => {
      if (!this.isPlaying || !this.clip) return;
      if (this.activeSource && sharedAudioCtx) {
        const elapsedSec = Math.max(
          0,
          sharedAudioCtx.currentTime - this.webAudioStartCtxTime
        );
        this.currentTimeMs = this.webAudioStartOffsetMs + elapsedSec * 1000;
      } else if (this.audioEl && !this.mediaLoadFailed && !this.audioEl.paused) {
        this.currentTimeMs = this.audioEl.currentTime * 1000;
      } else {
        const dt = (now - this.lastTickAt) * this.playbackRate;
        this.currentTimeMs += dt;
      }
      this.lastTickAt = now;

      if (this.stopAtMs !== null && this.currentTimeMs >= this.stopAtMs) {
        this.currentTimeMs = this.stopAtMs;
        this.isPlaying = false;
        this.stopAtMs = null;
        this.stopWebAudioNode();
        if (this.audioEl) {
          this.audioEl.pause();
        }
        this.stopSpeech();
        this.stopRaf();
        this.emit();
        return;
      }

      const durationMs = this.getDurationMs();
      if (this.currentTimeMs >= durationMs) {
        this.currentTimeMs = durationMs;
        this.isPlaying = false;
        this.stopAtMs = null;
        this.stopWebAudioNode();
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
