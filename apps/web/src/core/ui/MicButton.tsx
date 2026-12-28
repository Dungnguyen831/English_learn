"use client";

import { Check, LoaderCircle, Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./MicButton.module.css";

export type MicState = "idle" | "recording" | "processing" | "scored";

interface MicButtonProps {
  externalState?: MicState;
  label?: string;
  onAudioCaptured?: (durationMs: number, peakLevel: number) => void;
}

export function MicButton({
  externalState,
  label = "Thử thu âm micro",
  onAudioCaptured,
}: MicButtonProps) {
  const [internalState, setInternalState] = useState<MicState>("idle");
  const [level, setLevel] = useState(0);
  const [notice, setNotice] = useState<string>("Nhấn để kiểm tra mức âm lượng micro");
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const startedAtRef = useRef(0);
  const peakRef = useRef(0);

  const state = externalState ?? internalState;

  const stopStream = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const handleToggle = async () => {
    if (state === "recording") {
      const durationMs = Date.now() - startedAtRef.current;
      stopStream();
      setLevel(0);
      setInternalState("processing");
      setNotice("Đang phân tích mức tín hiệu…");
      setTimeout(() => {
        setInternalState("scored");
        setNotice(`Thu tốt (${(durationMs / 1000).toFixed(1)}s) · sẵn sàng cho Shadowing`);
        onAudioCaptured?.(durationMs, peakRef.current);
        setTimeout(() => setInternalState("idle"), 2000);
      }, 450);
      return;
    }

    startedAtRef.current = Date.now();
    peakRef.current = 0;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setInternalState("recording");
      setNotice("Chế độ mô phỏng micro (trình duyệt không hỗ trợ mic)");
      let phase = 0;
      const simulate = () => {
        phase += 0.22;
        const sim = Math.max(0.15, Math.min(0.9, 0.45 + 0.35 * Math.sin(phase)));
        peakRef.current = Math.max(peakRef.current, sim);
        setLevel(sim);
        rafRef.current = requestAnimationFrame(simulate);
      };
      rafRef.current = requestAnimationFrame(simulate);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const audioCtx = new AudioContext();
      ctxRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      setInternalState("recording");
      setNotice("Đang thu âm — nhấn lại để dừng");

      const loop = () => {
        analyser.getByteFrequencyData(buffer);
        const avg = buffer.reduce((acc, v) => acc + v, 0) / Math.max(1, buffer.length);
        const normalized = Math.min(1, avg / 140);
        peakRef.current = Math.max(peakRef.current, normalized);
        setLevel(normalized);
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      setInternalState("idle");
      setNotice("Chưa cấp quyền micro — bạn vẫn chơi được Subtitle Scramble bình thường");
    }
  };

  const bars = Array.from({ length: 12 }, (_, idx) => {
    const wave = Math.sin(idx * 0.7 + level * 6) * 0.35 + 0.65;
    return Math.round(Math.max(18, Math.min(100, level * wave * 110)));
  });

  return (
    <div className={styles.container}>
      <div className={styles.micOuter}>
        <span
          className={styles.ring}
          style={{
            opacity: state === "recording" ? Math.min(0.85, 0.25 + level * 0.7) : 0,
            transform: `scale(${1 + level * 0.35})`,
          }}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => void handleToggle()}
          className={`${styles.btn} ${
            state === "recording"
              ? styles.recording
              : state === "processing"
                ? styles.processing
                : state === "scored"
                  ? styles.scored
                  : ""
          }`.trim()}
          aria-label={state === "recording" ? "Dừng thu âm" : label}
          aria-pressed={state === "recording"}
        >
          {state === "recording" ? (
            <Square size={18} fill="currentColor" aria-hidden="true" />
          ) : state === "processing" ? (
            <LoaderCircle size={20} className={styles.spin} aria-hidden="true" />
          ) : state === "scored" ? (
            <Check size={20} strokeWidth={2.5} aria-hidden="true" />
          ) : (
            <Mic size={20} aria-hidden="true" />
          )}
        </button>
      </div>

      <div className={styles.meta}>
        <span className={styles.statusText}>{label}</span>
        {state === "recording" ? (
          <div className={styles.meter} aria-hidden="true">
            {bars.map((h, i) => (
              <span
                key={i}
                className={styles.meterBar}
                style={{ blockSize: `${h}%` }}
              />
            ))}
          </div>
        ) : (
          <span className={styles.hintText}>{notice}</span>
        )}
      </div>
    </div>
  );
}
