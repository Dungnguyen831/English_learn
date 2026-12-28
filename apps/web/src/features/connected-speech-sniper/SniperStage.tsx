"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  HelpCircle,
  Lightbulb,
  LogIn,
  RotateCcw,
  ShieldAlert,
  Trophy,
  Volume2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createSniperRound,
  evaluateSniperSubmission,
  recordSniperReplay,
  revealSniperHint,
  selectSniperChoice,
  tickSniperTimer,
  type MediaClip,
  type PhenomenonType,
  type SniperRoundState,
  type WaveformHighlightRange,
} from "@english-learn/domain";
import { ClipAudioEngine, type PlaybackSnapshot } from "@/core/audio/clip-audio-engine";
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
  TimerBar,
} from "@/core/ui";
import styles from "./SniperStage.module.css";

interface SniperStageProps {
  clips: MediaClip[];
  sessionLabel?: string;
  isBossMode?: boolean;
}

interface SessionSummary {
  totalScore: number;
  totalXp: number;
  maxCombo: number;
  wins: number;
  totalRounds: number;
  weakTags: PhenomenonType[];
}

export function SniperStage({
  clips,
  sessionLabel = "Connected Speech Sniper",
  isBossMode = false,
}: SniperStageProps) {
  const router = useRouter();
  const { user, signInWithGoogle, signingIn, authError, externalSignInUrl } =
    useFirebase();
  const safeClips = clips.length > 0 ? clips : [];

  const [roundIndex, setRoundIndex] = useState(0);
  const [round, setRound] = useState<SniperRoundState | null>(() =>
    safeClips[0] ? createSniperRound(safeClips[0], { seed: safeClips[0].id }) : null
  );
  const [combo, setCombo] = useState(0);
  const [sessionScore, setSessionScore] = useState(0);
  const [summary, setSummary] = useState<SessionSummary>({
    totalScore: 0,
    totalXp: 0,
    maxCombo: 0,
    wins: 0,
    totalRounds: safeClips.length,
    weakTags: [],
  });
  const [finished, setFinished] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [muted, setMuted] = useState(false);
  const [showWindowHighlight, setShowWindowHighlight] = useState(false);
  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false,
    progress: 0,
    currentTimeMs: 0,
    durationMs: safeClips[0]?.durationMs ?? 2000,
    playbackRate: 1,
  });
  const [lastIntervalDays, setLastIntervalDays] = useState<number | null>(null);
  const [savedCurrentRound, setSavedCurrentRound] = useState(false);
  const [savingRound, setSavingRound] = useState(false);

  const engineRef = useRef<ClipAudioEngine | null>(null);
  const exitDialogRef = useRef<HTMLDialogElement>(null);
  const helpDialogRef = useRef<HTMLDialogElement>(null);
  const evaluatedRoundKeyRef = useRef<string>("");
  const warningBeepedRef = useRef(false);

  const currentClip = round?.clip ?? null;

  useEffect(() => {
    setMuted(soundFX.isMuted());
    const engine = new ClipAudioEngine();
    engineRef.current = engine;
    const unsub = engine.subscribe(setPlayback);
    return () => {
      unsub();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!currentClip || !engineRef.current) return;
    engineRef.current.load(currentClip);
    const nextClip = safeClips[roundIndex + 1];
    if (nextClip?.audioUrl) {
      engineRef.current.preload(nextClip.audioUrl);
    }
    warningBeepedRef.current = false;
    setShowWindowHighlight(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentClip?.id]);

  const highlightRanges = useMemo<WaveformHighlightRange[]>(() => {
    if (!round) return [];
    return [
      {
        id: round.targetFeature.id,
        startRatio: round.focusWindow.startRatio,
        endRatio: round.focusWindow.endRatio,
        label: `${round.targetFeature.spokenApprox} → ${round.targetFeature.ipaSpoken}`,
        phenomenon: round.targetFeature.phenomenon,
      },
    ];
  }, [round]);

  const persistRoundToCloud = useCallback(
    async (
      targetUser: NonNullable<typeof user>,
      completedRound: SniperRoundState
    ) => {
      if (!completedRound.evaluation) return;
      const ev = completedRound.evaluation;
      setSavingRound(true);
      try {
        const res = await recordGameOutcomeFirestore(targetUser, {
          mode: "connected_speech_sniper",
          clipId: completedRound.clip.id,
          clipSlug: completedRound.clip.slug,
          clipTitle: completedRound.clip.title,
          score: ev.totalScore,
          comboAfter: ev.nextCombo,
          accuracyPct: ev.accuracyPct,
          responseMs: Math.max(
            0,
            completedRound.timeLimitMs - completedRound.remainingMs
          ),
          replayCount: completedRound.replayCount + completedRound.focusReplayCount,
          hintUsed: completedRound.hintUsed,
          xpEarned: ev.xpDelta,
          isPerfect: ev.isCorrect,
          inferredRating: ev.inferredFsrsRating,
          weakPhenomena: ev.weakPhenomena,
          targetText: completedRound.targetFeature.writtenForm,
          targetIpa: completedRound.targetFeature.ipaSpoken,
          phenomenonTag: completedRound.targetFeature.phenomenon,
          contextVi: completedRound.targetFeature.explanationVi,
        });
        setLastIntervalDays(res.nextCard.scheduledDays);
        setSavedCurrentRound(true);
      } catch (err) {
        console.error("Failed to save sniper round:", err);
      } finally {
        setSavingRound(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!round || round.status === "playing" || !round.evaluation) return;
    const key = `${roundIndex}-${round.clip.id}-${round.status}`;
    if (evaluatedRoundKeyRef.current === key) return;
    evaluatedRoundKeyRef.current = key;

    const ev = round.evaluation;
    if (ev.isCorrect) {
      soundFX.playCorrectChime(ev.nextCombo);
      setAnnounce(`Bắt trúng âm! +${ev.totalScore} điểm, combo x${ev.nextCombo}.`);
    } else {
      soundFX.playWrongThud();
      setAnnounce(
        ev.timedOut
          ? `Hết giờ. Đáp án đúng là ${ev.correctText}.`
          : `Chưa trúng. Đáp án đúng là ${ev.correctText}.`
      );
    }

    setCombo(ev.nextCombo);
    setSessionScore((prev) => prev + ev.totalScore);
    setSummary((prev) => ({
      ...prev,
      totalScore: prev.totalScore + ev.totalScore,
      totalXp: prev.totalXp + ev.xpDelta,
      maxCombo: Math.max(prev.maxCombo, ev.nextCombo),
      wins: prev.wins + (ev.isCorrect ? 1 : 0),
      weakTags: Array.from(new Set([...prev.weakTags, ...ev.weakPhenomena])),
    }));

    if (user) {
      void persistRoundToCloud(user, round);
    } else {
      setSavedCurrentRound(false);
    }
  }, [persistRoundToCloud, round, roundIndex, user]);

  useEffect(() => {
    if (finished || !round || round.status !== "playing") return;
    const id = window.setInterval(() => {
      if (document.querySelector("dialog[open]")) return;
      setRound((prev) => {
        if (!prev || prev.status !== "playing") return prev;
        const ticked = tickSniperTimer(prev, 100);
        if (
          ticked.remainingMs <= 4500 &&
          !warningBeepedRef.current &&
          ticked.remainingMs > 0
        ) {
          warningBeepedRef.current = true;
          soundFX.playTickWarning();
        }
        if (ticked.remainingMs === 0) {
          return evaluateSniperSubmission(ticked, combo, { timedOut: true });
        }
        return ticked;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [combo, finished, round?.status]);

  const handleTogglePlay = useCallback(() => {
    engineRef.current?.toggle();
  }, []);

  const handleReplay = useCallback(() => {
    engineRef.current?.replay();
    setRound((prev) => (prev ? recordSniperReplay(prev, false) : prev));
  }, []);

  const handleFocusLoop = useCallback(() => {
    if (!round) return;
    setShowWindowHighlight(true);
    engineRef.current?.playRange(round.focusWindow.startMs, round.focusWindow.endMs);
    setRound((prev) => (prev ? recordSniperReplay(prev, true) : prev));
  }, [round]);

  const handleSeek = useCallback((ratio: number) => {
    engineRef.current?.seekToRatio(ratio, true);
  }, []);

  const handleRateChange = useCallback((rate: 0.75 | 1 | 1.15) => {
    engineRef.current?.setRate(rate);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted(soundFX.toggleMute());
  }, []);

  const handleSelectChoice = useCallback(
    (choiceId: string) => {
      setRound((prev) => {
        if (!prev || prev.status !== "playing") return prev;
        if (prev.selectedChoiceId === choiceId) {
          return evaluateSniperSubmission(prev, combo);
        }
        soundFX.playTileClick();
        return selectSniperChoice(prev, choiceId);
      });
    },
    [combo]
  );

  const handleHint = useCallback(() => {
    setShowWindowHighlight(true);
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      if (!prev.hintUsed) {
        setAnnounce("Đã bật gợi ý cách phát âm lướt và IPA cụm nối âm.");
      }
      return revealSniperHint(prev);
    });
  }, []);

  const handleSubmit = useCallback(() => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing" || !prev.selectedChoiceId) return prev;
      return evaluateSniperSubmission(prev, combo);
    });
  }, [combo]);

  const handleSignInAndSave = useCallback(async () => {
    if (!round || !round.evaluation || savedCurrentRound) return;
    const signedInUser = user ?? (await signInWithGoogle());
    if (signedInUser) {
      await persistRoundToCloud(signedInUser, round);
    }
  }, [persistRoundToCloud, round, savedCurrentRound, signInWithGoogle, user]);

  const handleAdvance = useCallback(() => {
    engineRef.current?.stop();
    const nextIdx = roundIndex + 1;
    if (nextIdx >= safeClips.length) {
      setFinished(true);
      return;
    }
    const nextClip = safeClips[nextIdx]!;
    setRoundIndex(nextIdx);
    setLastIntervalDays(null);
    setSavedCurrentRound(false);
    setRound(
      createSniperRound(nextClip, { seed: `${nextClip.id}-${Date.now()}` })
    );
  }, [roundIndex, safeClips]);

  const handleRestartSession = () => {
    if (!safeClips[0]) return;
    evaluatedRoundKeyRef.current = "";
    setRoundIndex(0);
    setCombo(0);
    setSessionScore(0);
    setFinished(false);
    setLastIntervalDays(null);
    setSavedCurrentRound(false);
    setSummary({
      totalScore: 0,
      totalXp: 0,
      maxCombo: 0,
      wins: 0,
      totalRounds: safeClips.length,
      weakTags: [],
    });
    setRound(
      createSniperRound(safeClips[0], {
        seed: `${safeClips[0].id}-${Date.now()}`,
      })
    );
  };

  const shortcutHandlers = useMemo(
    () => ({
      onTogglePlay: handleTogglePlay,
      onReplay: handleReplay,
      onFocusWindow: handleFocusLoop,
      onSlowDown: () => {
        engineRef.current?.stepRate(-1);
      },
      onSpeedUp: () => {
        engineRef.current?.stepRate(1);
      },
      onSelectIndex: (idx: number) => {
        if (!round || round.status !== "playing") return;
        const choice = round.choices[idx - 1];
        if (choice) handleSelectChoice(choice.id);
      },
      onBackspace: () => undefined,
      onHint: handleHint,
      onEnter: () => {
        if (!round) return;
        if (round.status === "playing") {
          handleSubmit();
        } else {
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
    [
      finished,
      handleAdvance,
      handleFocusLoop,
      handleHint,
      handleReplay,
      handleSelectChoice,
      handleSubmit,
      handleTogglePlay,
      round,
      router,
    ]
  );

  useGameShortcuts(shortcutHandlers, !finished);

  if (safeClips.length === 0 || !round) {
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
                {isBossMode ? "Hoàn tất trận Boss Sniper!" : "Hoàn tất phiên Sniper!"}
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
                <span className={styles.sumLabel}>Trúng đích</span>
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
                <strong>Hiện tượng cần bắn lại:</strong>{" "}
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
                Tuyệt đỉnh! Bạn bắt chuẩn toàn bộ cụm nối âm trong phiên này.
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

  const isPlayingState = round.status === "playing";
  const remainingSec = (round.remainingMs / 1000).toFixed(1);
  const timerDanger = round.remainingMs / Math.max(1, round.timeLimitMs) <= 0.25;
  const selectedChoice = round.selectedChoiceId
    ? (round.choices.find((c) => c.id === round.selectedChoiceId) ?? null)
    : null;
  const phenMeta = PHENOMENON_LABELS[round.targetFeature.phenomenon];
  const ratingText =
    round.evaluation?.inferredFsrsRating === 4
      ? "Easy"
      : round.evaluation?.inferredFsrsRating === 3
        ? "Good"
        : round.evaluation?.inferredFsrsRating === 2
          ? "Hard"
          : "Again";

  return (
    <div className={styles.stageRoot}>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announce}
      </div>

      <header className={styles.topBar}>
        <TimerBar remainingMs={round.remainingMs} timeLimitMs={round.timeLimitMs} />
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
              <span className={`${styles.metaChip} ${isBossMode ? styles.bossTag : ""}`}>
                {isBossMode ? "BOSS SNIPER" : sessionLabel}
              </span>
              <span className={styles.metaChip}>
                {round.clip.difficultyCefr} · {round.clip.accent}
              </span>
              <span className={styles.metaChip}>{round.clip.speechRateWpm} WPM</span>
              <span>{round.clip.sourceName}</span>
            </div>
            <span
              className={`${styles.timerText} ${timerDanger ? styles.timerDanger : ""}`}
            >
              {remainingSec}s
            </span>
          </div>

          <AudioPlayer
            peaks={round.clip.waveformPeaks}
            isPlaying={playback.isPlaying}
            progress={playback.progress}
            currentTimeMs={playback.currentTimeMs}
            durationMs={playback.durationMs}
            playbackRate={playback.playbackRate}
            replayCount={round.replayCount}
            muted={muted}
            highlights={highlightRanges}
            showHighlights={showWindowHighlight || round.hintUsed || !isPlayingState}
            onTogglePlay={handleTogglePlay}
            onReplay={handleReplay}
            onSeek={handleSeek}
            onRateChange={handleRateChange}
            onToggleMute={handleToggleMute}
          />

          <div className={styles.focusLoopRow}>
            <button
              type="button"
              onClick={handleFocusLoop}
              className={styles.focusBtn}
            >
              <Volume2 size={15} aria-hidden="true" />
              <span>
                Nghe riêng cụm nối âm
                {round.focusReplayCount > 0 ? ` (${round.focusReplayCount})` : ""}
              </span>
              <Keycap subtle>F</Keycap>
            </button>

            <span className={styles.phenomenonTag}>
              <Crosshair size={13} color="var(--state-combo)" aria-hidden="true" />
              <span>{phenMeta?.label ?? round.targetFeature.phenomenon}</span>
            </span>
          </div>

          <section className={styles.targetCard} aria-label="Câu cần điền cụm nối âm">
            <div className={styles.targetPrompt}>
              <span>Chọn đúng cụm {round.blankWordCount} từ bị nối/nuốt âm trong câu:</span>
              <span className="font-mono tabular-nums">
                {(round.focusWindow.startMs / 1000).toFixed(1)}s–
                {(round.focusWindow.endMs / 1000).toFixed(1)}s
              </span>
            </div>

            <div className={styles.sentenceDisplay} lang="en">
              {round.beforeWords.map((w, idx) => (
                <span key={`b-${idx}`}>{w}</span>
              ))}

              {!isPlayingState && round.evaluation ? (
                round.evaluation.isCorrect ? (
                  <span className={`${styles.blankSlot} ${styles.blankCorrect}`}>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>{round.evaluation.correctText}</span>
                  </span>
                ) : (
                  <>
                    <span className={`${styles.blankSlot} ${styles.blankWrong}`}>
                      <XCircle size={16} aria-hidden="true" />
                      <span className={styles.blankStrike}>
                        {round.evaluation.selectedText ?? "Hết giờ"}
                      </span>
                    </span>
                    <span className={`${styles.blankSlot} ${styles.blankCorrect}`}>
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>{round.evaluation.correctText}</span>
                    </span>
                  </>
                )
              ) : (
                <span
                  className={`${styles.blankSlot} ${
                    selectedChoice ? styles.blankFilled : ""
                  }`.trim()}
                >
                  {selectedChoice ? selectedChoice.text : "___"}
                </span>
              )}

              {round.afterWords.map((w, idx) => (
                <span key={`a-${idx}`}>{w}</span>
              ))}
            </div>

            {round.hintUsed && isPlayingState ? (
              <div className={styles.hintBanner}>
                <Lightbulb size={15} color="var(--accent-primary)" aria-hidden="true" />
                <span>Tai nghe giống:</span>
                <strong lang="en">&ldquo;{round.targetFeature.spokenApprox}&rdquo;</strong>
                <IpaText pill>{round.targetFeature.ipaSpoken}</IpaText>
              </div>
            ) : null}
          </section>
        </div>

        <div className={styles.lowerZone}>
          {isPlayingState ? (
            <>
              <div
                className={styles.choicesGrid}
                role="radiogroup"
                aria-label="4 lựa chọn cụm nối âm"
              >
                {round.choices.map((choice, idx) => {
                  const isSelected = round.selectedChoiceId === choice.id;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectChoice(choice.id)}
                      className={`${styles.choiceBtn} ${
                        isSelected ? styles.choiceSelected : ""
                      }`.trim()}
                    >
                      <span className={styles.choiceLeft}>
                        <span className={styles.choiceKeyWrap}>
                          <Keycap subtle>{String(idx + 1)}</Keycap>
                        </span>
                        <span className={styles.choiceText} lang="en">
                          {choice.text}
                        </span>
                      </span>
                      {isSelected ? (
                        <Check
                          size={18}
                          color="var(--accent-primary)"
                          strokeWidth={2.5}
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className={styles.actionRow}>
                <button
                  type="button"
                  onClick={handleHint}
                  disabled={round.hintUsed}
                  className={styles.ghostBtn}
                >
                  <Lightbulb size={15} aria-hidden="true" />
                  <span>{round.hintUsed ? "Đã hiện gợi ý" : "Gợi ý IPA"}</span>
                  <Keycap subtle>H</Keycap>
                </button>

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!round.selectedChoiceId}
                  className={styles.primaryBtn}
                >
                  <Crosshair size={16} aria-hidden="true" />
                  <span>Bắn đáp án</span>
                  <Keycap onPrimary>Enter</Keycap>
                </button>
              </div>
            </>
          ) : round.evaluation ? (
            <section
              className={`${styles.feedbackCard} ${
                round.evaluation.isCorrect ? styles.feedbackWin : styles.feedbackLoss
              }`}
              aria-label="Kết quả và giải mã nối âm"
            >
              <div className={styles.feedbackHeader}>
                {round.evaluation.isCorrect ? (
                  <h2 className={styles.feedbackTitleWin}>
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>
                      Trúng đích! +{round.evaluation.totalScore} điểm · +
                      {round.evaluation.xpDelta} XP
                    </span>
                  </h2>
                ) : (
                  <h2 className={styles.feedbackTitleLoss}>
                    <XCircle size={18} aria-hidden="true" />
                    <span>
                      {round.evaluation.timedOut
                        ? `Hết giờ! Đáp án: "${round.evaluation.correctText}"`
                        : `Trượt rồi — Đúng là "${round.evaluation.correctText}"`}
                    </span>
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
                  <span>Đăng nhập Google để lưu XP &amp; tự lên lịch ôn cụm này.</span>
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

              <div className={styles.solutionBox}>
                <span className={styles.solutionText} lang="en">
                  {round.clip.transcript.fullText}
                </span>
                <IpaText>{round.clip.transcript.fullIpa}</IpaText>
                <span className={styles.solutionMeaning}>
                  {round.clip.transcript.viMeaning}
                </span>
              </div>

              <ConnectedSpeechArc feature={round.targetFeature} />

              <div>
                <SaveChunkButton
                  chunk={round.targetFeature.writtenForm}
                  ipa={round.targetFeature.ipaSpoken}
                  meaningVi={round.clip.transcript.viMeaning}
                  phenomenonTag={round.targetFeature.phenomenon}
                  compact
                />
              </div>

              <div className={styles.actionRow}>
                <button
                  type="button"
                  onClick={handleFocusLoop}
                  className={styles.ghostBtn}
                >
                  <Volume2 size={15} aria-hidden="true" />
                  <span>Nghe lại cụm này</span>
                  <Keycap subtle>F</Keycap>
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
          ) : null}
        </div>
      </main>

      <footer className={styles.shortcutBar} aria-label="Gợi ý phím tắt">
        <span className={styles.shortcutItem}>
          <Keycap subtle>Space</Keycap> Phát / dừng
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>R</Keycap> Nghe cả câu
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>F</Keycap> Nghe cụm nối âm
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>1–4</Keycap> Chọn đáp án
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>H</Keycap> Gợi ý IPA
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>Enter</Keycap> Bắn / Tiếp
        </span>
      </footer>

      <dialog ref={helpDialogRef} aria-labelledby="sniper-shortcuts-title">
        <div className={styles.dialogBody}>
          <h2 id="sniper-shortcuts-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Phím tắt Connected Speech Sniper
          </h2>
          <div className={styles.dialogList}>
            <div className={styles.dialogRow}>
              <span>Phát / Tạm dừng câu thoại</span>
              <Keycap>Space</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Nghe lại cả câu</span>
              <Keycap>R</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Nghe lặp riêng cụm nối âm</span>
              <Keycap>F</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Giảm / Tăng tốc độ (0.75x – 1.15x)</span>
              <span>
                <Keycap>[</Keycap> <Keycap>]</Keycap>
              </span>
            </div>
            <div className={styles.dialogRow}>
              <span>Chọn nhanh phương án</span>
              <Keycap>1–4</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Bật gợi ý âm lướt &amp; IPA</span>
              <Keycap>H</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Chốt đáp án / Câu kế tiếp</span>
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

      <dialog ref={exitDialogRef} aria-labelledby="sniper-exit-title">
        <div className={styles.dialogBody}>
          <h2 id="sniper-exit-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Tạm thoát phiên Sniper?
          </h2>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>
            {user
              ? "Các câu đã hoàn thành đã được lưu vào tài khoản của bạn."
              : "Bạn có thể quay lại luyện tiếp bất cứ lúc nào."}
          </p>
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => exitDialogRef.current?.close()}
            >
              Tiếp tục chơi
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
