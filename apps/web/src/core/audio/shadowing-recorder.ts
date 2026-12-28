"use client";

import type { AccentType } from "@english-learn/domain";

export interface ShadowingRecordingResult {
  blob: Blob;
  audioUrl: string;
  mimeType: string;
  totalDurationMs: number;
  spokenDurationMs: number;
  userWaveformPeaks: number[];
  transcript: string;
  transcriptSource: "speech_recognition" | "server_stt" | "manual_needed";
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "";
}

function downsamplePeaks(samples: number[], targetCount = 48): number[] {
  if (samples.length === 0) {
    return Array.from({ length: targetCount }, () => 0.16);
  }
  const result: number[] = [];
  const step = samples.length / targetCount;
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.min(samples.length, Math.floor((i + 1) * step)));
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      maxVal = Math.max(maxVal, samples[j] ?? 0);
    }
    result.push(Math.round(Math.max(0.14, Math.min(0.98, maxVal)) * 100) / 100);
  }
  return result;
}

export interface RecorderCallbacks {
  onLevel: (level: number) => void;
  onElapsedMs: (ms: number) => void;
  onTranscript: (text: string) => void;
}

export class ShadowingRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private audioCtx: AudioContext | null = null;
  private recognition: SpeechRecognitionInstance | null = null;
  private rafId: number | null = null;
  private chunks: BlobPart[] = [];
  private energySamples: number[] = [];
  private startedAt = 0;
  private firstVoiceAt: number | null = null;
  private finalTranscript = "";
  private interimTranscript = "";
  private mimeType = "";
  private active = false;
  private hadSpeechRecognition = false;
  private stopPromiseResolver: ((result: ShadowingRecordingResult | null) => void) | null = null;

  isSupported(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined"
    );
  }

  hasSpeechRecognition(): boolean {
    return Boolean(getSpeechRecognitionCtor());
  }

  async start(accent: AccentType, callbacks: RecorderCallbacks): Promise<void> {
    this.cleanup();
    if (!this.isSupported()) {
      throw new Error("Trình duyệt chưa hỗ trợ thu âm micro.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.stream = stream;
    this.chunks = [];
    this.energySamples = [];
    this.finalTranscript = "";
    this.interimTranscript = "";
    this.startedAt = performance.now();
    this.firstVoiceAt = null;
    this.active = true;

    const mimeType = pickRecorderMimeType();
    this.mimeType = mimeType;
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    this.recorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };
    recorder.start(100);

    // Live RMS metering & waveform peak capture
    try {
      const audioCtx = new AudioContext();
      this.audioCtx = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!this.active) return;
        analyser.getByteFrequencyData(buffer);
        const avg =
          buffer.reduce((acc, v) => acc + v, 0) / Math.max(1, buffer.length);
        const normalized = Math.min(1, avg / 115);
        this.energySamples.push(normalized);
        if (this.firstVoiceAt === null && normalized > 0.08) {
          this.firstVoiceAt = performance.now();
        }
        callbacks.onLevel(normalized);
        callbacks.onElapsedMs(Math.round(performance.now() - this.startedAt));
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    } catch {
      // Fallback elapsed clock if AudioContext is blocked
      const tick = () => {
        if (!this.active) return;
        callbacks.onElapsedMs(Math.round(performance.now() - this.startedAt));
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    }

    // Parallel browser SpeechRecognition (zero-cost real-time STT)
    const SpeechCtor = getSpeechRecognitionCtor();
    this.hadSpeechRecognition = Boolean(SpeechCtor);
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        this.recognition = recognition;
        recognition.lang = accent === "UK" ? "en-GB" : "en-US";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onresult = (ev) => {
          let nextFinal = "";
          let nextInterim = "";
          for (let i = 0; i < ev.results.length; i++) {
            const res = ev.results[i];
            const phrase = res?.[0]?.transcript ?? "";
            if (res?.isFinal) {
              nextFinal += `${phrase} `;
            } else {
              nextInterim += `${phrase} `;
            }
          }
          this.finalTranscript = nextFinal.trim();
          this.interimTranscript = nextInterim.trim();
          const combined = `${this.finalTranscript} ${this.interimTranscript}`.trim();
          if (combined) callbacks.onTranscript(combined);
        };

        recognition.onerror = () => {
          // Graceful fallback handled on stop()
        };

        recognition.start();
      } catch {
        this.hadSpeechRecognition = false;
        this.recognition = null;
      }
    }
  }

  async stop(promptText?: string): Promise<ShadowingRecordingResult | null> {
    if (!this.active || !this.recorder) return null;
    this.active = false;

    const stoppedAt = performance.now();
    const totalDurationMs = Math.max(400, Math.round(stoppedAt - this.startedAt));
    const spokenDurationMs = Math.max(
      400,
      Math.round(
        this.firstVoiceAt !== null
          ? Math.max(400, stoppedAt - this.firstVoiceAt)
          : totalDurationMs
      )
    );

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const activeRecognition = this.recognition;
    if (activeRecognition) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timer = window.setTimeout(done, 450);
        activeRecognition.onend = () => {
          window.clearTimeout(timer);
          done();
        };
        try {
          activeRecognition.stop();
        } catch {
          window.clearTimeout(timer);
          done();
        }
      });
    }

    const activeRecorder = this.recorder;
    const blob = await new Promise<Blob>((resolve) => {
      activeRecorder.onstop = () => {
        resolve(
          new Blob(this.chunks, {
            type: this.mimeType || activeRecorder.mimeType || "audio/webm",
          })
        );
      };
      if (activeRecorder.state === "inactive") {
        resolve(
          new Blob(this.chunks, {
            type: this.mimeType || activeRecorder.mimeType || "audio/webm",
          })
        );
      } else {
        activeRecorder.stop();
      }
    });

    const userWaveformPeaks = downsamplePeaks(this.energySamples, 48);
    const audioUrl = URL.createObjectURL(blob);
    const liveTranscript = `${this.finalTranscript} ${this.interimTranscript}`.trim();

    this.releaseHardware();

    if (liveTranscript) {
      return {
        blob,
        audioUrl,
        mimeType: blob.type || "audio/webm",
        totalDurationMs,
        spokenDurationMs,
        userWaveformPeaks,
        transcript: liveTranscript,
        transcriptSource: "speech_recognition",
      };
    }

    // Try optional server STT endpoint (only active when API key is configured on server)
    try {
      const form = new FormData();
      const ext = blob.type.includes("mp4") ? "mp4" : "webm";
      form.append("audio", blob, `shadowing.${ext}`);
      if (promptText) form.append("prompt", promptText);

      const res = await fetch("/api/v1/stt/transcribe", {
        method: "POST",
        body: form,
      });
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        const serverText = (data.text ?? "").trim();
        if (serverText) {
          return {
            blob,
            audioUrl,
            mimeType: blob.type || "audio/webm",
            totalDurationMs,
            spokenDurationMs,
            userWaveformPeaks,
            transcript: serverText,
            transcriptSource: "server_stt",
          };
        }
      }
    } catch {
      // Fall through to manual confirmation
    }

    return {
      blob,
      audioUrl,
      mimeType: blob.type || "audio/webm",
      totalDurationMs,
      spokenDurationMs,
      userWaveformPeaks,
      transcript: "",
      transcriptSource: this.hadSpeechRecognition ? "manual_needed" : "manual_needed",
    };
  }

  private releaseHardware(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
    this.recorder = null;
    this.recognition = null;
  }

  cleanup(): void {
    this.active = false;
    if (this.rafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    try {
      this.recognition?.abort();
    } catch {
      // ignore
    }
    try {
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
    } catch {
      // ignore
    }
    this.releaseHardware();
    if (this.stopPromiseResolver) {
      this.stopPromiseResolver(null);
      this.stopPromiseResolver = null;
    }
  }
}
