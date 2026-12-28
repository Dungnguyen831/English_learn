"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Delete,
  ExternalLink,
  HelpCircle,
  Lightbulb,
  LogIn,
  RotateCcw,
  ShieldAlert,
  Trophy,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearSelectedTiles,
  createScrambleRound,
  evaluateScrambleSubmission,
  getWaveformHighlightRanges,
  recordReplay,
  removeLastTile,
  removeTileAt,
  revealHint,
  selectTile,
  tickScrambleTimer,
  type MediaClip,
  type PhenomenonType,
  type ScrambleRoundState,
} from "@english-learn/domain";
import { ClipAudioEngine, type PlaybackSnapshot } from "@/core/audio/clip-audio-engine";
import { soundFX } from "@/core/audio/sound-fx";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { useGameShortcuts } from "@/core/keyboard/use-game-shortcuts";
import { PHENOMENON_LABELS } from "@/core/lib/labels";
import { recordScrambleOutcomeFirestore } from "@/core/storage/firestore-store";
import {
  AudioPlayer,
  ComboBadge,
  ConnectedSpeechArc,
  IpaText,
  Keycap,
  SaveChunkButton,
  TimerBar,
  WordTile,
} from "@/core/ui";
import styles from "./ScrambleStage.module.css";

interface ScrambleStageProps {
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

export function ScrambleStage({
  clips,
  sessionLabel = "Subtitle Scramble",
  isBossMode = false,
}: ScrambleStageProps) {
  const router = useRouter();
  const { user, signInWithGoogle, signingIn, authError, externalSignInUrl } =
    useFirebase();
  const safeClips = clips.length > 0 ? clips : [];

  const [roundIndex, setRoundIndex] = useState(0);
  const [round, setRound] = useState<ScrambleRoundState | null>(() =>
    safeClips[0] ? createScrambleRound(safeClips[0], { seed: safeClips[0].id }) : null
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
  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false,
    progress: 0,
    currentTimeMs: 0,
    durationMs: safeClips[0]?.durationMs ?? 3600,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentClip?.id]);

  const highlightRanges = useMemo(
    () => (currentClip ? getWaveformHighlightRanges(currentClip) : []),
    [currentClip]
  );

  const tileById = useMemo(
    () => new Map((round?.bankTiles ?? []).map((t) => [t.id, t])),
    [round?.bankTiles]
  );

  const persistRoundToCloud = useCallback(
    async (
      targetUser: NonNullable<typeof user>,
      completedRound: ScrambleRoundState
    ) => {
      if (!completedRound.evaluation) return;
      const ev = completedRound.evaluation;
      const feature = completedRound.clip.transcript.connectedSpeechFeatures[0];
      setSavingRound(true);
      try {
        const res = await recordScrambleOutcomeFirestore(targetUser, {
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
          replayCount: completedRound.replayCount,
          hintUsed: completedRound.hintUsed,
          xpEarned: ev.xpDelta,
          isPerfect: ev.isPerfect,
          inferredRating: ev.inferredFsrsRating,
          weakPhenomena: ev.weakPhenomena,
          targetText: feature?.writtenForm ?? completedRound.clip.title,
          targetIpa: feature?.ipaSpoken ?? completedRound.clip.transcript.fullIpa,
          phenomenonTag:
            feature?.phenomenon ?? completedRound.clip.tags[0] ?? "reduction",
          contextVi:
            feature?.explanationVi ?? completedRound.clip.transcript.viMeaning,
        });
        setLastIntervalDays(res.nextCard.scheduledDays);
        setSavedCurrentRound(true);
      } catch (err) {
        console.error("Failed to save round:", err);
      } finally {
        setSavingRound(false);
      }
    },
    []
  );

  // Update score/SFX and auto-save if already signed in
  useEffect(() => {
    if (!round || round.status === "playing" || !round.evaluation) return;
    const key = `${roundIndex}-${round.clip.id}-${round.status}`;
    if (evaluatedRoundKeyRef.current === key) return;
    evaluatedRoundKeyRef.current = key;

    const ev = round.evaluation;
    if (ev.isPerfect) {
      soundFX.playCorrectChime(ev.nextCombo);
      setAnnounce(`Chính xác! +${ev.totalScore} điểm, combo x${ev.nextCombo}.`);
    } else {
      soundFX.playWrongThud();
      setAnnounce(
        ev.timedOut
          ? "Hết giờ. Hãy xem phần giải mã nối âm bên dưới."
          : `Chưa khớp (${ev.correctCount}/${ev.totalExpected} từ). Hãy xem bẫy đồng âm và nối âm bên dưới.`
      );
    }

    setCombo(ev.nextCombo);
    setSessionScore((prev) => prev + ev.totalScore);
    setSummary((prev) => ({
      ...prev,
      totalScore: prev.totalScore + ev.totalScore,
      totalXp: prev.totalXp + ev.xpDelta,
      maxCombo: Math.max(prev.maxCombo, ev.nextCombo),
      wins: prev.wins + (ev.isPerfect ? 1 : 0),
      weakTags: Array.from(new Set([...prev.weakTags, ...ev.weakPhenomena])),
    }));

    if (user) {
      void persistRoundToCloud(user, round);
    } else {
      setSavedCurrentRound(false);
    }
  }, [persistRoundToCloud, round, roundIndex, user]);

  // Timer tick (paused after submit/finish or while dialog open)
  useEffect(() => {
    if (finished || !round || round.status !== "playing") return;
    const id = window.setInterval(() => {
      if (document.querySelector("dialog[open]")) return;
      setRound((prev) => {
        if (!prev || prev.status !== "playing") return prev;
        const ticked = tickScrambleTimer(prev, 100);
        if (
          ticked.remainingMs <= 5000 &&
          !warningBeepedRef.current &&
          ticked.remainingMs > 0
        ) {
          warningBeepedRef.current = true;
          soundFX.playTickWarning();
        }
        if (ticked.remainingMs === 0) {
          return evaluateScrambleSubmission(ticked, combo, { timedOut: true });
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
    setRound((prev) => (prev ? recordReplay(prev) : prev));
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

  const handleSelectTile = useCallback((tileId: string) => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      const next = selectTile(prev, tileId);
      if (next !== prev) soundFX.playTileClick();
      return next;
    });
  }, []);

  const handleRemoveAt = useCallback((pos: number) => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      const next = removeTileAt(prev, pos);
      if (next !== prev) soundFX.playTileRemove();
      return next;
    });
  }, []);

  const handleBackspace = useCallback((clearAll: boolean) => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      const next = clearAll ? clearSelectedTiles(prev) : removeLastTile(prev);
      if (next !== prev) soundFX.playTileRemove();
      return next;
    });
  }, []);

  const handleHint = useCallback(() => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      if (!prev.hintUsed) {
        setAnnounce("Đã bật gợi ý IPA và đánh dấu vùng nối âm trên sóng âm.");
      }
      return revealHint(prev);
    });
  }, []);

  const handleSubmit = useCallback(() => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      if (prev.selectedTileIds.length === 0) return prev;
      return evaluateScrambleSubmission(prev, combo);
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
      createScrambleRound(nextClip, { seed: `${nextClip.id}-${Date.now()}` })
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
      createScrambleRound(safeClips[0], {
        seed: `${safeClips[0].id}-${Date.now()}`,
      })
    );
  };

  const shortcutHandlers = useMemo(
    () => ({
      onTogglePlay: handleTogglePlay,
      onReplay: handleReplay,
      onSlowDown: () => {
        engineRef.current?.stepRate(-1);
      },
      onSpeedUp: () => {
        engineRef.current?.stepRate(1);
      },
      onSelectIndex: (idx: number) => {
        if (!round || round.status !== "playing") return;
        const tile = round.bankTiles[idx - 1];
        if (tile && !round.selectedTileIds.includes(tile.id)) {
          handleSelectTile(tile.id);
        }
      },
      onBackspace: handleBackspace,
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
      handleBackspace,
      handleHint,
      handleReplay,
      handleSelectTile,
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
                {isBossMode ? "Hoàn tất trận Boss!" : "Hoàn tất phiên luyện!"}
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
                <span className={styles.sumLabel}>Chính xác</span>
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
                <strong>Điểm cần ôn tiếp:</strong>{" "}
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
                Xuất sắc! Bạn bắt trọn nối âm toàn bộ phiên này.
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
  const slotsCount = round.expectedTexts.length;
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
                {isBossMode ? "BOSS FIGHT" : sessionLabel}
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
            showHighlights={round.hintUsed || !isPlayingState}
            onTogglePlay={handleTogglePlay}
            onReplay={handleReplay}
            onSeek={handleSeek}
            onRateChange={handleRateChange}
            onToggleMute={handleToggleMute}
          />

          <section className={styles.answerBoard} aria-label="Câu bạn đang ghép">
            <div className={styles.answerBoardLabel}>
              <span>
                Ghép đúng <strong>{slotsCount}</strong> từ theo thứ tự nghe được (nhấn
                thẻ đã ghép để trả lại)
              </span>
              <span className="font-mono tabular-nums">
                {round.selectedTileIds.length}/{slotsCount}
              </span>
            </div>

            <div className={styles.slotsWrap}>
              {Array.from({ length: slotsCount }, (_, slotIdx) => {
                if (!isPlayingState && round.evaluation) {
                  const evSlot = round.evaluation.slotResults[slotIdx]!;
                  if (evSlot.tile) {
                    return (
                      <WordTile
                        key={`ev-${slotIdx}`}
                        text={evSlot.tile.text}
                        variant={evSlot.isCorrect ? "correct" : "wrong"}
                        disabled
                      />
                    );
                  }
                  return (
                    <span key={`ev-empty-${slotIdx}`} className={styles.emptySlot}>
                      —
                    </span>
                  );
                }

                const tileId = round.selectedTileIds[slotIdx];
                if (!tileId) {
                  return (
                    <span key={`empty-${slotIdx}`} className={styles.emptySlot}>
                      {slotIdx + 1}
                    </span>
                  );
                }
                const tile = tileById.get(tileId);
                if (!tile) return null;
                return (
                  <WordTile
                    key={`sel-${tileId}`}
                    text={tile.text}
                    variant="selected"
                    onClick={() => handleRemoveAt(slotIdx)}
                    ariaLabel={`Bỏ từ ${tile.text}`}
                  />
                );
              })}
            </div>

            {round.hintUsed && isPlayingState ? (
              <div className={styles.hintBanner}>
                <Lightbulb size={15} color="var(--accent-primary)" aria-hidden="true" />
                <span>Gợi ý phiên âm thật:</span>
                <IpaText pill>{round.clip.transcript.fullIpa}</IpaText>
              </div>
            ) : null}
          </section>
        </div>

        <div className={styles.lowerZone}>
          {isPlayingState ? (
            <>
              <section className={styles.bankWrap} aria-label="Khay chọn từ (có từ nhiễu)">
                {round.bankTiles.map((tile, idx) => {
                  const isUsed = round.selectedTileIds.includes(tile.id);
                  return (
                    <WordTile
                      key={tile.id}
                      text={tile.text}
                      variant={isUsed ? "ghost" : "bank"}
                      shortcutNumber={idx < 9 ? idx + 1 : undefined}
                      onClick={() => handleSelectTile(tile.id)}
                    />
                  );
                })}
              </section>

              <div className={styles.actionRow}>
                <div className={styles.actionLeft}>
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={round.hintUsed}
                    className={styles.ghostBtn}
                  >
                    <Lightbulb size={15} aria-hidden="true" />
                    <span>{round.hintUsed ? "Đã gợi ý" : "Gợi ý IPA"}</span>
                    <Keycap subtle>H</Keycap>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleBackspace(false)}
                    disabled={round.selectedTileIds.length === 0}
                    className={styles.ghostBtn}
                    aria-label="Xóa từ cuối"
                  >
                    <Delete size={15} aria-hidden="true" />
                    <span>Xóa lùi</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={round.selectedTileIds.length === 0}
                  className={styles.primaryBtn}
                >
                  <span>Kiểm tra đáp án</span>
                  <Keycap onPrimary>Enter</Keycap>
                </button>
              </div>
            </>
          ) : round.evaluation ? (
            <section
              className={`${styles.feedbackCard} ${
                round.evaluation.isPerfect ? styles.feedbackWin : styles.feedbackLoss
              }`}
              aria-label="Kết quả và giải mã nối âm"
            >
              <div className={styles.feedbackHeader}>
                {round.evaluation.isPerfect ? (
                  <h2 className={styles.feedbackTitleWin}>
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>
                      Chuẩn xác! +{round.evaluation.totalScore} điểm · +
                      {round.evaluation.xpDelta} XP
                    </span>
                  </h2>
                ) : (
                  <h2 className={styles.feedbackTitleLoss}>
                    <XCircle size={18} aria-hidden="true" />
                    <span>
                      {round.evaluation.timedOut
                        ? "Hết giờ rồi!"
                        : `Đúng ${round.evaluation.correctCount}/${round.evaluation.totalExpected} từ — Combo đã reset`}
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
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "10px 12px",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--accent-primary-tint)",
                    border: "1px solid color-mix(in oklab, var(--accent-primary) 28%, transparent)",
                    fontSize: 13,
                  }}
                >
                  <span>Đăng nhập Google để lưu XP &amp; tự lên lịch ôn câu này.</span>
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

              {round.evaluation.distractorsPicked.length > 0 ? (
                <div className={styles.trapBox}>
                  <strong
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      color: "var(--state-wrong-fg)",
                    }}
                  >
                    <AlertTriangle size={14} aria-hidden="true" />
                    Bạn vừa mắc bẫy từ nhiễu:
                  </strong>
                  {round.evaluation.distractorsPicked.map((trap) => (
                    <div key={trap.id} className={styles.trapItem}>
                      <span className="font-mono" lang="en" style={{ fontWeight: 700 }}>
                        &ldquo;{trap.text}&rdquo; /{trap.ipa}/
                      </span>
                      <span style={{ color: "var(--text-secondary)" }}>
                        — {trap.distractorReasonVi}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className={styles.connectedList}>
                {round.clip.transcript.connectedSpeechFeatures.map((feat) => (
                  <ConnectedSpeechArc key={feat.id} feature={feat} />
                ))}
              </div>

              {round.clip.transcript.connectedSpeechFeatures[0] ? (
                <div>
                  <SaveChunkButton
                    chunk={round.clip.transcript.connectedSpeechFeatures[0].writtenForm}
                    ipa={round.clip.transcript.connectedSpeechFeatures[0].ipaSpoken}
                    meaningVi={round.clip.transcript.viMeaning}
                    phenomenonTag={round.clip.transcript.connectedSpeechFeatures[0].phenomenon}
                    compact
                  />
                </div>
              ) : null}

              <div className={styles.actionRow}>
                <button
                  type="button"
                  onClick={handleReplay}
                  className={styles.ghostBtn}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Nghe lại nối âm</span>
                  <Keycap subtle>R</Keycap>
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
          <Keycap subtle>R</Keycap> Nghe lại
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>[</Keycap>
          <Keycap subtle>]</Keycap> Tốc độ
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>1–9</Keycap> Chọn từ
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>Backspace</Keycap> Xóa lùi
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>H</Keycap> Gợi ý IPA
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>Enter</Keycap> Kiểm tra / Tiếp
        </span>
      </footer>

      <dialog ref={helpDialogRef} aria-labelledby="shortcuts-title">
        <div className={styles.dialogBody}>
          <h2 id="shortcuts-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Phím tắt Zero-Friction
          </h2>
          <div className={styles.dialogList}>
            <div className={styles.dialogRow}>
              <span>Phát / Tạm dừng câu thoại</span>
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
              <span>Chọn nhanh thẻ từ trên khay</span>
              <Keycap>1–9</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Xóa từ cuối / Xóa toàn bộ</span>
              <span>
                <Keycap>Backspace</Keycap> / <Keycap>Shift+⌫</Keycap>
              </span>
            </div>
            <div className={styles.dialogRow}>
              <span>Bật gợi ý IPA &amp; tô vùng nối âm</span>
              <Keycap>H</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Kiểm tra đáp án / Câu kế tiếp</span>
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

      <dialog ref={exitDialogRef} aria-labelledby="exit-title">
        <div className={styles.dialogBody}>
          <h2 id="exit-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Tạm thoát phiên luyện?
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
