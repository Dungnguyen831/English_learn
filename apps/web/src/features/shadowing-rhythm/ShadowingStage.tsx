"use client";

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  LoaderCircle,
  LogIn,
  Mic,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  Trophy,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  evaluateShadowingAttempt,
  getWaveformHighlightRanges,
  type MediaClip,
  type PhenomenonType,
  type ShadowingEvaluation,
  type ShadowingPaceZone,
} from "@english-learn/domain";
import { ClipAudioEngine, type PlaybackSnapshot } from "@/core/audio/clip-audio-engine";
import {
  ShadowingRecorder,
  type ShadowingRecordingResult,
} from "@/core/audio/shadowing-recorder";
import { soundFX } from "@/core/audio/sound-fx";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { useGameShortcuts } from "@/core/keyboard/use-game-shortcuts";
import { PHENOMENON_LABELS } from "@/core/lib/labels";
import { recordGameOutcomeFirestore } from "@/core/storage/firestore-store";
import {
  AudioPlayer,
  ComboBadge,
  ConnectedSpeechArc,
  IpaText,
  Keycap,
  SaveChunkButton,
} from "@/core/ui";
import styles from "./ShadowingStage.module.css";

interface ShadowingStageProps {
  clips: MediaClip[];
  sessionLabel?: string;
}

interface SessionSummary {
  totalScore: number;
  totalXp: number;
  maxCombo: number;
  wins: number;
  totalRounds: number;
  weakTags: PhenomenonType[];
}

const PACE_LABELS: Record<ShadowingPaceZone, { label: string; good: boolean }> = {
  too_slow: { label: "Quá chậm", good: false },
  slightly_slow: { label: "Hơi chậm", good: false },
  on_beat: { label: "Đúng nhịp", good: true },
  slightly_fast: { label: "Hơi nhanh", good: false },
  too_fast: { label: "Quá nhanh", good: false },
};

function paceRatioToPercent(paceRatio: number): number {
  // Maps 0.5x -> 0%, 1.0x -> 50%, 1.5x -> 100%
  return Math.max(4, Math.min(96, (paceRatio - 0.5) * 100));
}

export function ShadowingStage({
  clips,
  sessionLabel = "Shadowing Rhythm",
}: ShadowingStageProps) {
  const router = useRouter();
  const { user, signInWithGoogle, signingIn, authError, externalSignInUrl } =
    useFirebase();
  const safeClips = clips.length > 0 ? clips : [];

  const [roundIndex, setRoundIndex] = useState(0);
  const [combo, setCombo] = useState(0);
  const [sessionScore, setSessionScore] = useState(0);
  const [replayCount, setReplayCount] = useState(0);
  const [showIpa, setShowIpa] = useState(true);
  const [muted, setMuted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [summary, setSummary] = useState<SessionSummary>({
    totalScore: 0,
    totalXp: 0,
    maxCombo: 0,
    wins: 0,
    totalRounds: safeClips.length,
    weakTags: [],
  });

  const [micPhase, setMicPhase] = useState<"idle" | "recording" | "processing" | "manual">("idle");
  const [level, setLevel] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [manualText, setManualText] = useState("");
  const [recording, setRecording] = useState<ShadowingRecordingResult | null>(null);
  const [evaluation, setEvaluation] = useState<ShadowingEvaluation | null>(null);
  const [isPlayingUser, setIsPlayingUser] = useState(false);
  const [lastIntervalDays, setLastIntervalDays] = useState<number | null>(null);
  const [savedCurrentRound, setSavedCurrentRound] = useState(false);
  const [savingRound, setSavingRound] = useState(false);
  const [announce, setAnnounce] = useState("");

  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false,
    progress: 0,
    currentTimeMs: 0,
    durationMs: safeClips[0]?.durationMs ?? 2000,
    playbackRate: 1,
  });

  const engineRef = useRef<ClipAudioEngine | null>(null);
  const recorderRef = useRef<ShadowingRecorder | null>(null);
  const userAudioRef = useRef<HTMLAudioElement | null>(null);
  const recordingUrlRef = useRef<string | null>(null);
  const exitDialogRef = useRef<HTMLDialogElement>(null);
  const helpDialogRef = useRef<HTMLDialogElement>(null);
  const comboRef = useRef(0);

  const currentClip = safeClips[roundIndex] ?? null;

  useEffect(() => {
    comboRef.current = combo;
  }, [combo]);

  const clearUserAudioUrl = useCallback(() => {
    if (userAudioRef.current) {
      userAudioRef.current.pause();
      userAudioRef.current = null;
    }
    setIsPlayingUser(false);
    if (recordingUrlRef.current) {
      URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    setMuted(soundFX.isMuted());
    const engine = new ClipAudioEngine();
    const recorder = new ShadowingRecorder();
    engineRef.current = engine;
    recorderRef.current = recorder;
    const unsub = engine.subscribe(setPlayback);
    return () => {
      unsub();
      engine.dispose();
      recorder.cleanup();
      clearUserAudioUrl();
      engineRef.current = null;
      recorderRef.current = null;
    };
  }, [clearUserAudioUrl]);

  useEffect(() => {
    if (!currentClip || !engineRef.current) return;
    engineRef.current.load(currentClip);
    const nextClip = safeClips[roundIndex + 1];
    if (nextClip?.audioUrl) {
      engineRef.current.preload(nextClip.audioUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentClip?.id]);

  const highlightRanges = useMemo(
    () => (currentClip ? getWaveformHighlightRanges(currentClip) : []),
    [currentClip]
  );

  const persistRoundToCloud = useCallback(
    async (
      targetUser: NonNullable<typeof user>,
      clip: MediaClip,
      ev: ShadowingEvaluation,
      replays: number
    ) => {
      const feature = clip.transcript.connectedSpeechFeatures[0];
      setSavingRound(true);
      try {
        const res = await recordGameOutcomeFirestore(targetUser, {
          mode: "shadowing_rhythm",
          clipId: clip.id,
          clipSlug: clip.slug,
          clipTitle: clip.title,
          score: ev.totalScore,
          comboAfter: ev.nextCombo,
          accuracyPct: ev.overallScore,
          responseMs: ev.spokenDurationMs,
          replayCount: replays,
          hintUsed: false,
          xpEarned: ev.xpDelta,
          isPerfect: ev.passed,
          inferredRating: ev.inferredFsrsRating,
          weakPhenomena: ev.weakPhenomena,
          targetText: feature?.writtenForm ?? clip.title,
          targetIpa: feature?.ipaSpoken ?? clip.transcript.fullIpa,
          phenomenonTag: feature?.phenomenon ?? clip.tags[0] ?? "reduction",
          contextVi: feature?.explanationVi ?? clip.transcript.viMeaning,
        });
        setLastIntervalDays(res.nextCard.scheduledDays);
        setSavedCurrentRound(true);
      } catch (err) {
        console.error("Failed to save shadowing round:", err);
      } finally {
        setSavingRound(false);
      }
    },
    []
  );

  const finalizeEvaluation = useCallback(
    (clip: MediaClip, spokenText: string, spokenDurationMs: number) => {
      const ev = evaluateShadowingAttempt({
        clip,
        spokenText,
        spokenDurationMs,
        replayCount,
        currentCombo: comboRef.current,
      });

      setEvaluation(ev);
      setMicPhase("idle");
      setCombo(ev.nextCombo);
      setSessionScore((prev) => prev + ev.totalScore);
      setSummary((prev) => ({
        ...prev,
        totalScore: prev.totalScore + ev.totalScore,
        totalXp: prev.totalXp + ev.xpDelta,
        maxCombo: Math.max(prev.maxCombo, ev.nextCombo),
        wins: prev.wins + (ev.passed ? 1 : 0),
        weakTags: Array.from(new Set([...prev.weakTags, ...ev.weakPhenomena])),
      }));

      if (ev.passed) {
        soundFX.playCorrectChime(ev.nextCombo);
        setAnnounce(`Đạt nhịp ${ev.overallScore} điểm! Tốc độ ${ev.userWpm} WPM.`);
      } else {
        soundFX.playWrongThud();
        setAnnounce(`Điểm ${ev.overallScore}. Hãy thử nói lại đuổi theo nhịp bản xứ.`);
      }

      if (user) {
        void persistRoundToCloud(user, clip, ev, replayCount);
      } else {
        setSavedCurrentRound(false);
      }
    },
    [persistRoundToCloud, replayCount, user]
  );

  const resetCurrentAttempt = useCallback(() => {
    clearUserAudioUrl();
    setEvaluation(null);
    setRecording(null);
    setLiveTranscript("");
    setManualText("");
    setMicError(null);
    setLevel(0);
    setElapsedMs(0);
    setMicPhase("idle");
    setLastIntervalDays(null);
    setSavedCurrentRound(false);
  }, [clearUserAudioUrl]);

  const handleToggleRecord = useCallback(async () => {
    if (!currentClip || !recorderRef.current) return;

    if (micPhase === "recording") {
      setMicPhase("processing");
      setLevel(0);
      const res = await recorderRef.current.stop(currentClip.transcript.fullText);
      if (!res) {
        setMicPhase("idle");
        return;
      }
      recordingUrlRef.current = res.audioUrl;
      setRecording(res);

      if (res.transcript.trim().length > 0) {
        finalizeEvaluation(currentClip, res.transcript, res.spokenDurationMs);
      } else {
        setManualText("");
        setMicPhase("manual");
        setAnnounce(
          "Không nhận diện được chữ tự động. Bạn có thể nghe lại giọng mình và nhập câu vừa đọc để chấm WPM."
        );
      }
      return;
    }

    if (micPhase === "processing") return;

    // Start fresh recording — stop native clip playback so audio doesn't bleed into mic
    engineRef.current?.stop();
    resetCurrentAttempt();

    try {
      await recorderRef.current.start(currentClip.accent, {
        onLevel: setLevel,
        onElapsedMs: setElapsedMs,
        onTranscript: setLiveTranscript,
      });
      setMicPhase("recording");
      setAnnounce("Đang thu âm Shadowing — nhấn V hoặc nút dừng khi đọc xong.");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Chưa cấp quyền micro. Vui lòng cho phép micro trong trình duyệt để luyện Shadowing.";
      setMicError(
        msg.toLowerCase().includes("denied") || msg.toLowerCase().includes("permission")
          ? "Chưa cấp quyền micro. Hãy mở quyền Micro trong cài đặt trình duyệt rồi thử lại."
          : msg
      );
      setMicPhase("idle");
    }
  }, [currentClip, finalizeEvaluation, micPhase, resetCurrentAttempt]);

  const handleManualScore = () => {
    if (!currentClip || !recording || !manualText.trim()) return;
    finalizeEvaluation(currentClip, manualText.trim(), recording.spokenDurationMs);
  };

  const handlePlayUserRecording = () => {
    if (!recording?.audioUrl) return;
    engineRef.current?.pause();

    if (userAudioRef.current && isPlayingUser) {
      userAudioRef.current.pause();
      setIsPlayingUser(false);
      return;
    }

    const audio = new Audio(recording.audioUrl);
    userAudioRef.current = audio;
    audio.onended = () => setIsPlayingUser(false);
    audio.onerror = () => setIsPlayingUser(false);
    setIsPlayingUser(true);
    void audio.play().catch(() => setIsPlayingUser(false));
  };

  const handleTogglePlay = useCallback(() => {
    if (userAudioRef.current) {
      userAudioRef.current.pause();
      setIsPlayingUser(false);
    }
    engineRef.current?.toggle();
  }, []);

  const handleReplay = useCallback(() => {
    if (userAudioRef.current) {
      userAudioRef.current.pause();
      setIsPlayingUser(false);
    }
    engineRef.current?.replay();
    setReplayCount((c) => c + 1);
  }, []);

  const handleSeek = useCallback((ratio: number) => {
    engineRef.current?.seekToRatio(ratio, true);
  }, []);

  const handleRateChange = useCallback((rate: 0.75 | 1 | 1.15) => {
    engineRef.current?.setRate(rate);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted(soundFX.toggleMute());
  }, []);

  const handleSignInAndSave = useCallback(async () => {
    if (!currentClip || !evaluation || savedCurrentRound) return;
    const signedInUser = user ?? (await signInWithGoogle());
    if (signedInUser) {
      await persistRoundToCloud(signedInUser, currentClip, evaluation, replayCount);
    }
  }, [currentClip, evaluation, persistRoundToCloud, replayCount, savedCurrentRound, signInWithGoogle, user]);

  const handleAdvance = useCallback(() => {
    engineRef.current?.stop();
    recorderRef.current?.cleanup();
    const nextIdx = roundIndex + 1;
    if (nextIdx >= safeClips.length) {
      clearUserAudioUrl();
      setFinished(true);
      return;
    }
    resetCurrentAttempt();
    setReplayCount(0);
    setRoundIndex(nextIdx);
  }, [clearUserAudioUrl, resetCurrentAttempt, roundIndex, safeClips.length]);

  const handleRestartSession = () => {
    resetCurrentAttempt();
    setReplayCount(0);
    setRoundIndex(0);
    setCombo(0);
    setSessionScore(0);
    setFinished(false);
    setSummary({
      totalScore: 0,
      totalXp: 0,
      maxCombo: 0,
      wins: 0,
      totalRounds: safeClips.length,
      weakTags: [],
    });
  };

  const shortcutHandlers = useMemo(
    () => ({
      onTogglePlay: handleTogglePlay,
      onReplay: handleReplay,
      onVoiceToggle: () => {
        void handleToggleRecord();
      },
      onSlowDown: () => {
        engineRef.current?.stepRate(-1);
      },
      onSpeedUp: () => {
        engineRef.current?.stepRate(1);
      },
      onSelectIndex: () => undefined,
      onBackspace: () => undefined,
      onHint: () => setShowIpa((v) => !v),
      onEnter: () => {
        if (evaluation) {
          handleAdvance();
        }
      },
      onEscape: () => {
        if (finished) {
          router.push("/");
        } else {
          exitDialogRef.current?.showModal();
        }
      },
      onToggleHelp: () => {
        if (helpDialogRef.current?.open) {
          helpDialogRef.current.close();
        } else {
          helpDialogRef.current?.showModal();
        }
      },
    }),
    [evaluation, finished, handleAdvance, handleReplay, handleTogglePlay, handleToggleRecord, router]
  );

  useGameShortcuts(shortcutHandlers, !finished);

  if (safeClips.length === 0 || !currentClip) {
    return (
      <div className={styles.summaryWrap}>
        <div className={styles.summaryCard}>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>Không tìm thấy màn chơi</h1>
          <Link href="/library" className={styles.primaryBtn}>
            Về kho màn chơi
          </Link>
        </div>
      </div>
    );
  }

  if (finished) {
    const winRate =
      summary.totalRounds === 0
        ? 0
        : Math.round((summary.wins / summary.totalRounds) * 100);
    return (
      <div className={styles.stageRoot}>
        <div className={styles.summaryWrap}>
          <div className={styles.summaryCard}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Trophy size={26} color="var(--state-combo)" aria-hidden="true" />
              <h1 className="font-display" style={{ fontSize: 26, fontWeight: 700 }}>
                Hoàn tất phiên Shadowing!
              </h1>
            </div>

            <div className={styles.summaryStats}>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Tổng điểm</span>
                <span className={styles.sumVal}>{summary.totalScore}</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Combo tối đa</span>
                <span className={styles.sumVal}>x{summary.maxCombo}</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Đạt nhịp</span>
                <span className={styles.sumVal}>{winRate}%</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>XP nhận</span>
                <span className={styles.sumVal}>+{summary.totalXp}</span>
              </div>
            </div>

            {summary.weakTags.length > 0 ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--state-combo-tint)",
                  fontSize: 13.5,
                }}
              >
                <strong>Nên luyện thêm nhịp:</strong>{" "}
                {summary.weakTags
                  .map((tag) => PHENOMENON_LABELS[tag]?.short ?? tag)
                  .join(", ")}
              </div>
            ) : (
              <div
                style={{
                  padding: 14,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--state-correct-tint)",
                  color: "var(--state-correct-fg)",
                  fontSize: 13.5,
                  fontWeight: 500,
                }}
              >
                Quá mượt! Tốc độ nói và phát âm của bạn khớp nhịp bản xứ cả phiên.
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button
                type="button"
                onClick={handleRestartSession}
                className={styles.primaryBtn}
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Chơi lại phiên</span>
              </button>
              <Link href="/boss-fight" className={styles.ghostBtn}>
                <ShieldAlert size={16} aria-hidden="true" />
                <span>Xem hàng đợi Boss</span>
              </Link>
              <Link href="/" className={styles.ghostBtn}>
                Về Hôm nay
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const progressPct = Math.round(((roundIndex + (evaluation ? 1 : 0)) / safeClips.length) * 100);
  const meterBars = Array.from({ length: 12 }, (_, idx) => {
    const wave = Math.sin(idx * 0.75 + level * 6) * 0.35 + 0.65;
    return Math.round(Math.max(18, Math.min(100, level * wave * 115)));
  });

  const paceMeta = evaluation ? PACE_LABELS[evaluation.paceZone] : null;
  const ratingText =
    evaluation?.inferredFsrsRating === 4
      ? "Easy"
      : evaluation?.inferredFsrsRating === 3
        ? "Good"
        : evaluation?.inferredFsrsRating === 2
          ? "Hard"
          : "Again";

  return (
    <div className={styles.stageRoot}>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announce}
      </div>

      <header className={styles.topBar}>
        <div className={styles.progressTrack} aria-hidden="true">
          <div className={styles.progressFill} style={{ inlineSize: `${progressPct}%` }} />
        </div>
        <div className={styles.topInner}>
          <div className={styles.topLeft}>
            <button
              type="button"
              onClick={() => exitDialogRef.current?.showModal()}
              className={styles.exitBtn}
              aria-label="Thoát màn chơi"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span className={styles.exitLabel}>Thoát</span>
              <Keycap subtle>Esc</Keycap>
            </button>
            <span className={styles.roundCounter}>
              Câu {roundIndex + 1} / {safeClips.length}
            </span>
          </div>

          <div className={styles.topRight}>
            <ComboBadge combo={combo} />
            <span className={styles.scorePill} aria-label={`Điểm phiên: ${sessionScore}`}>
              {sessionScore} đ
            </span>
            <button
              type="button"
              onClick={() => helpDialogRef.current?.showModal()}
              className={styles.iconGhostBtn}
              aria-label="Mở bảng phím tắt"
            >
              <HelpCircle size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className={styles.mainStage}>
        <div className={styles.upperZone}>
          <div className={styles.clipMeta}>
            <div className={styles.metaBadges}>
              <span className={styles.metaChip}>{sessionLabel}</span>
              <span className={styles.metaChip}>
                {currentClip.difficultyCefr} · {currentClip.accent}
              </span>
              <span className={`${styles.metaChip} ${styles.wpmTargetChip}`}>
                Mục tiêu: {currentClip.speechRateWpm} WPM
              </span>
              <span>{currentClip.sourceName}</span>
            </div>
          </div>

          <AudioPlayer
            peaks={currentClip.waveformPeaks}
            isPlaying={playback.isPlaying}
            progress={playback.progress}
            currentTimeMs={playback.currentTimeMs}
            durationMs={playback.durationMs}
            playbackRate={playback.playbackRate}
            replayCount={replayCount}
            muted={muted}
            highlights={highlightRanges}
            showHighlights={showIpa || Boolean(evaluation)}
            onTogglePlay={handleTogglePlay}
            onReplay={handleReplay}
            onSeek={handleSeek}
            onRateChange={handleRateChange}
            onToggleMute={handleToggleMute}
          />

          <section className={styles.scriptCard} aria-label="Câu thoại mẫu để nói đuổi">
            <div className={styles.scriptHeader}>
              <span>
                {evaluation
                  ? `Kết quả đối chiếu từng từ (${evaluation.matchedCount}/${evaluation.totalWords})`
                  : "Nghe mẫu rồi bấm micro đọc đuổi theo đúng nhịp nối âm:"}
              </span>
              <button
                type="button"
                onClick={() => setShowIpa((v) => !v)}
                className={styles.toggleIpaBtn}
              >
                {showIpa ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                <span>{showIpa ? "Ẩn IPA" : "Hiện IPA"}</span>
              </button>
            </div>

            {evaluation ? (
              <div className={styles.wordMatchGrid} lang="en">
                {evaluation.wordMatches.map((wm) => (
                  <span
                    key={wm.index}
                    className={`${styles.wordChip} ${
                      wm.matched ? styles.wordMatched : styles.wordMissed
                    }`}
                  >
                    <span className={styles.wordChipTop}>
                      {wm.matched ? (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      ) : (
                        <XCircle size={13} aria-hidden="true" />
                      )}
                      <span>{wm.text}</span>
                    </span>
                    {!wm.matched ? (
                      <span className={styles.wordChipIpa}>/{wm.ipa}/</span>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : (
              <p className={styles.scriptSentence} lang="en">
                {currentClip.transcript.fullText}
              </p>
            )}

            {showIpa || evaluation ? (
              <IpaText pill>{currentClip.transcript.fullIpa}</IpaText>
            ) : null}

            <p className={styles.scriptMeaning}>{currentClip.transcript.viMeaning}</p>
          </section>
        </div>

        <div className={styles.lowerZone}>
          {evaluation ? (
            <section
              className={`${styles.feedbackCard} ${
                evaluation.passed ? styles.feedbackWin : styles.feedbackLoss
              }`}
              aria-label="Kết quả chấm Shadowing và tốc độ nói"
            >
              <div className={styles.feedbackHeader}>
                {evaluation.passed ? (
                  <h2 className={styles.feedbackTitleWin}>
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>
                      Đạt nhịp! +{evaluation.totalScore} điểm · +{evaluation.xpDelta} XP
                    </span>
                  </h2>
                ) : (
                  <h2 className={styles.feedbackTitleLoss}>
                    <XCircle size={18} aria-hidden="true" />
                    <span>Chưa khớp nhịp — Thử nói lại thêm 1 lần</span>
                  </h2>
                )}

                <span className={styles.fsrsPill}>
                  {ratingText}
                  {lastIntervalDays !== null
                    ? lastIntervalDays === 0
                      ? " · ôn lại 10p"
                      : ` · ôn sau ${lastIntervalDays}d`
                    : ""}
                </span>
              </div>

              {!user && !savedCurrentRound ? (
                <div className={styles.saveBanner}>
                  <span>Đăng nhập Google để lưu XP &amp; lịch ôn câu này.</span>
                  <button
                    type="button"
                    onClick={() => void handleSignInAndSave()}
                    disabled={signingIn || savingRound}
                    className={styles.ghostBtn}
                    style={{ minBlockSize: 36, padding: "5px 12px" }}
                  >
                    <LogIn size={14} aria-hidden="true" />
                    <span>
                      {signingIn || savingRound ? "Đang lưu…" : "Sign in with Google"}
                    </span>
                  </button>
                  {authError && externalSignInUrl ? (
                    <a
                      href={externalSignInUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        color: "var(--accent-primary)",
                        textDecoration: "underline",
                        fontWeight: 600,
                      }}
                    >
                      <span>Open in Browser to Sign In</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              ) : null}

              <div className={styles.scoreGrid}>
                <div className={styles.metricTile}>
                  <span className={styles.metricLabel}>Tổng điểm nhịp</span>
                  <span className={styles.metricVal}>{evaluation.overallScore}/100</span>
                </div>
                <div className={styles.metricTile}>
                  <span className={styles.metricLabel}>Khớp từ khóa</span>
                  <span className={styles.metricVal}>{evaluation.keywordCoveragePct}%</span>
                </div>
                <div className={styles.metricTile}>
                  <span className={styles.metricLabel}>Nhịp tốc độ</span>
                  <span className={styles.metricVal}>{evaluation.rhythmScore}/100</span>
                </div>
              </div>

              <div className={styles.paceGauge}>
                <div className={styles.paceHead}>
                  <span className="tabular-nums">
                    Bạn: <strong>{evaluation.userWpm} WPM</strong> · Bản xứ:{" "}
                    <strong>{evaluation.targetWpm} WPM</strong>
                  </span>
                  {paceMeta ? (
                    <span
                      className={`${styles.paceBadge} ${
                        paceMeta.good ? styles.paceGood : styles.paceWarn
                      }`}
                    >
                      {paceMeta.label}
                    </span>
                  ) : null}
                </div>
                <div className={styles.paceTrack} aria-hidden="true">
                  <span className={styles.paceSweetSpot} />
                  <span
                    className={styles.paceMarker}
                    style={{
                      insetInlineStart: `${paceRatioToPercent(evaluation.paceRatio)}%`,
                    }}
                  />
                </div>
                <div className={styles.paceLegend}>
                  <span>Chậm (0.5x)</span>
                  <span>Vùng khớp nhịp (0.82–1.2x)</span>
                  <span>Nhanh (1.5x)</span>
                </div>
              </div>

              {recording ? (
                <div className={styles.compareStrip}>
                  <div className={styles.userWave} aria-hidden="true">
                    {recording.userWaveformPeaks.map((peak, idx) => (
                      <span
                        key={idx}
                        className={styles.userWaveBar}
                        style={{ blockSize: `${Math.round(peak * 100)}%` }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handlePlayUserRecording}
                    className={styles.ghostBtn}
                    style={{ minBlockSize: 38, padding: "6px 12px" }}
                  >
                    {isPlayingUser ? (
                      <Square size={13} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play size={13} fill="currentColor" aria-hidden="true" />
                    )}
                    <span>{isPlayingUser ? "Dừng" : "Nghe giọng bạn"}</span>
                  </button>
                </div>
              ) : null}

              {evaluation.spokenText ? (
                <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  Máy nghe bạn nói:{" "}
                  <em lang="en" style={{ color: "var(--text-primary)" }}>
                    &ldquo;{evaluation.spokenText}&rdquo;
                  </em>
                </div>
              ) : null}

              {currentClip.transcript.connectedSpeechFeatures[0] ? (
                <>
                  <ConnectedSpeechArc
                    feature={currentClip.transcript.connectedSpeechFeatures[0]}
                  />
                  <div>
                    <SaveChunkButton
                      chunk={currentClip.transcript.connectedSpeechFeatures[0].writtenForm}
                      ipa={currentClip.transcript.connectedSpeechFeatures[0].ipaSpoken}
                      meaningVi={currentClip.transcript.viMeaning}
                      phenomenonTag={currentClip.transcript.connectedSpeechFeatures[0].phenomenon}
                      compact
                    />
                  </div>
                </>
              ) : null}

              <div className={styles.actionRow}>
                <button
                  type="button"
                  onClick={() => void handleToggleRecord()}
                  className={styles.ghostBtn}
                >
                  <Mic size={15} aria-hidden="true" />
                  <span>Nói lại</span>
                  <Keycap subtle>V</Keycap>
                </button>

                <button
                  type="button"
                  onClick={handleAdvance}
                  className={styles.primaryBtn}
                >
                  <span>
                    {roundIndex + 1 >= safeClips.length
                      ? "Xem tổng kết phiên"
                      : "Câu tiếp theo"}
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          ) : (
            <section className={styles.recordDeck} aria-label="Bảng thu âm Shadowing">
              <div className={styles.micOuter}>
                <span
                  className={styles.micRing}
                  style={{
                    opacity:
                      micPhase === "recording" ? Math.min(0.85, 0.25 + level * 0.7) : 0,
                    transform: `scale(${1 + level * 0.34})`,
                  }}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => void handleToggleRecord()}
                  disabled={micPhase === "processing"}
                  className={`${styles.micTrigger} ${
                    micPhase === "recording"
                      ? styles.micRecording
                      : micPhase === "processing"
                        ? styles.micProcessing
                        : ""
                  }`.trim()}
                  aria-label={
                    micPhase === "recording"
                      ? "Dừng thu âm và chấm điểm"
                      : "Bắt đầu thu âm Shadowing"
                  }
                  aria-pressed={micPhase === "recording"}
                >
                  {micPhase === "recording" ? (
                    <Square size={24} fill="currentColor" aria-hidden="true" />
                  ) : micPhase === "processing" ? (
                    <LoaderCircle size={26} className={styles.spin} aria-hidden="true" />
                  ) : (
                    <Mic size={26} aria-hidden="true" />
                  )}
                </button>
              </div>

              {micPhase === "recording" ? (
                <div className={styles.meterRow}>
                  <div className={styles.meter} aria-hidden="true">
                    {meterBars.map((h, i) => (
                      <span
                        key={i}
                        className={styles.meterBar}
                        style={{ blockSize: `${h}%` }}
                      />
                    ))}
                  </div>
                  <span className={styles.recClock}>{(elapsedMs / 1000).toFixed(1)}s</span>
                </div>
              ) : null}

              <div className={styles.deckStatus}>
                <span>
                  {micPhase === "recording"
                    ? "Đang thu âm — nhấn dừng khi đọc xong"
                    : micPhase === "processing"
                      ? "Đang chấm độ khớp & tốc độ WPM…"
                      : micPhase === "manual"
                        ? "Xác nhận câu bạn vừa đọc"
                        : "Nhấn micro để bắt đầu nói đuổi"}
                </span>
                {micPhase === "idle" ? <Keycap subtle>V</Keycap> : null}
              </div>

              {micPhase === "recording" && liveTranscript ? (
                <div className={styles.liveTranscript} lang="en">
                  {liveTranscript}
                </div>
              ) : micPhase === "idle" ? (
                <p className={styles.deckHint}>
                  Mẹo: Bấm <strong>R</strong> nghe lại 1–2 lần rồi nói đuổi ngay theo
                  nhịp điệu (không tách từng chữ rời).
                </p>
              ) : null}

              {micError ? <div className={styles.noticeError}>{micError}</div> : null}

              {micPhase === "manual" && recording ? (
                <div className={styles.manualBox}>
                  <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    Trình duyệt này chưa trả về chữ tự động từ micro. Bạn có thể nghe lại
                    bản thu ({(recording.spokenDurationMs / 1000).toFixed(1)}s) và nhập
                    lại câu bạn vừa đọc để tính WPM:
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={handlePlayUserRecording}
                      className={styles.ghostBtn}
                      style={{ minBlockSize: 38, padding: "6px 12px" }}
                    >
                      <Play size={13} fill="currentColor" aria-hidden="true" />
                      <span>{isPlayingUser ? "Dừng phát" : "Nghe giọng bạn"}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Gõ câu tiếng Anh bạn vừa đọc…"
                    className={styles.manualInput}
                    lang="en"
                  />
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      onClick={resetCurrentAttempt}
                      className={styles.ghostBtn}
                    >
                      Thu lại
                    </button>
                    <button
                      type="button"
                      onClick={handleManualScore}
                      disabled={!manualText.trim()}
                      className={styles.primaryBtn}
                    >
                      Chấm điểm WPM
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          )}
        </div>
      </main>

      <footer className={styles.shortcutBar} aria-label="Gợi ý phím tắt">
        <span className={styles.shortcutItem}>
          <Keycap subtle>Space</Keycap> Nghe mẫu
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>R</Keycap> Nghe lại
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>[</Keycap>
          <Keycap subtle>]</Keycap> Tốc độ
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>V</Keycap> Thu âm / Dừng
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>H</Keycap> Ẩn/hiện IPA
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>Enter</Keycap> Câu tiếp
        </span>
      </footer>

      <dialog ref={helpDialogRef} aria-labelledby="shadowing-shortcuts-title">
        <div className={styles.dialogBody}>
          <h2 id="shadowing-shortcuts-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Phím tắt Shadowing Rhythm
          </h2>
          <div className={styles.dialogList}>
            <div className={styles.dialogRow}>
              <span>Phát / Tạm dừng câu mẫu</span>
              <Keycap>Space</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Nghe lại từ đầu</span>
              <Keycap>R</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Giảm / Tăng tốc độ (0.75x – 1.15x)</span>
              <span>
                <Keycap>[</Keycap> <Keycap>]</Keycap>
              </span>
            </div>
            <div className={styles.dialogRow}>
              <span>Bật / Dừng thu âm micro</span>
              <Keycap>V</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Ẩn / Hiện phiên âm IPA</span>
              <Keycap>H</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Sang câu tiếp theo sau khi chấm</span>
              <Keycap>Enter</Keycap>
            </div>
          </div>
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => helpDialogRef.current?.close()}
            >
              Đóng
            </button>
          </div>
        </div>
      </dialog>

      <dialog ref={exitDialogRef} aria-labelledby="shadowing-exit-title">
        <div className={styles.dialogBody}>
          <h2 id="shadowing-exit-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Tạm thoát phiên Shadowing?
          </h2>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>
            {user
              ? "Các câu đã chấm điểm đã được lưu vào tài khoản của bạn."
              : "Bạn có thể quay lại luyện tiếp bất cứ lúc nào."}
          </p>
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => exitDialogRef.current?.close()}
            >
              Tiếp tục luyện
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              style={{ flex: "0 0 auto" }}
              onClick={() => {
                exitDialogRef.current?.close();
                router.push("/");
              }}
            >
              Về Hôm nay
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
