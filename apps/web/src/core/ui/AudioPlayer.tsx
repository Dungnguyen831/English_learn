"use client";

import type { WaveformHighlightRange } from "@english-learn/domain";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { formatClock } from "../lib/labels";
import { AudioWaveform } from "./AudioWaveform";
import { Keycap } from "./Keycap";
import styles from "./AudioPlayer.module.css";

interface AudioPlayerProps {
  peaks: number[];
  isPlaying: boolean;
  progress: number;
  currentTimeMs: number;
  durationMs: number;
  playbackRate: 0.75 | 1 | 1.15;
  replayCount: number;
  muted: boolean;
  highlights?: WaveformHighlightRange[];
  showHighlights?: boolean;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSeek: (ratio: number) => void;
  onRateChange: (rate: 0.75 | 1 | 1.15) => void;
  onToggleMute: () => void;
}

const RATES: Array<0.75 | 1 | 1.15> = [0.75, 1, 1.15];

export function AudioPlayer({
  peaks,
  isPlaying,
  progress,
  currentTimeMs,
  durationMs,
  playbackRate,
  replayCount,
  muted,
  highlights,
  showHighlights = false,
  onTogglePlay,
  onReplay,
  onSeek,
  onRateChange,
  onToggleMute,
}: AudioPlayerProps) {
  return (
    <section className={styles.player} aria-label="Trình phát câu thoại">
      <div className={styles.mainRow}>
        <button
          type="button"
          onClick={onTogglePlay}
          className={styles.playBtn}
          aria-label={isPlaying ? "Tạm dừng âm thanh" : "Phát âm thanh"}
        >
          {isPlaying ? (
            <Pause size={20} fill="currentColor" aria-hidden="true" />
          ) : (
            <Play size={20} fill="currentColor" style={{ marginInlineStart: 2 }} aria-hidden="true" />
          )}
        </button>

        <div className={styles.waveArea}>
          <AudioWaveform
            peaks={peaks}
            progress={progress}
            highlights={highlights}
            showHighlights={showHighlights}
            onSeek={onSeek}
          />
        </div>
      </div>

      <div className={styles.controlsRow}>
        <div className={styles.leftControls}>
          <button
            type="button"
            onClick={onReplay}
            className={styles.iconBtn}
            aria-label="Nghe lại từ đầu"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Nghe lại</span>
            <Keycap subtle>R</Keycap>
            {replayCount > 0 ? (
              <span className="tabular-nums" style={{ color: "var(--text-muted)" }}>
                ({replayCount})
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className={styles.iconBtn}
            aria-label={muted ? "Bật hiệu ứng âm thanh" : "Tắt hiệu ứng âm thanh"}
          >
            {muted ? (
              <VolumeX size={13} aria-hidden="true" />
            ) : (
              <Volume2 size={13} aria-hidden="true" />
            )}
            <span>SFX</span>
          </button>
        </div>

        <div className={styles.rightControls}>
          <div className={styles.speedGroup} role="group" aria-label="Tốc độ phát">
            {RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onRateChange(rate)}
                className={`${styles.speedBtn} ${
                  playbackRate === rate ? styles.speedActive : ""
                }`.trim()}
                aria-pressed={playbackRate === rate}
              >
                {rate === 1 ? "1.0x" : `${rate}x`}
              </button>
            ))}
          </div>

          <span className={styles.clock}>
            {formatClock(currentTimeMs)} / {formatClock(durationMs)}
          </span>
        </div>
      </div>
    </section>
  );
}
