"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Lightbulb,
  LogIn,
  Mic,
  RotateCcw,
  ShieldAlert,
  Square,
  Trophy,
  Volume2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  createVocabRound,
  evaluateVocabSubmission,
  recordVocabReplay,
  revealVocabHint,
  selectVocabChoice,
  setVocabRecallInput,
  tickVocabTimer,
  type FsrsCard,
  type VocabChunkEntry,
  type VocabDrillTier,
  type VocabRoundState,
} from "@english-learn/domain";
import { NpcVoicePlayer } from "@/core/audio/npc-voice-player";
import { ShadowingRecorder } from "@/core/audio/shadowing-recorder";
import { soundFX } from "@/core/audio/sound-fx";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { useGameShortcuts } from "@/core/keyboard/use-game-shortcuts";
import { VOCAB_TIER_LABELS, VOCAB_TOPIC_LABELS } from "@/core/lib/labels";
import { recordGameOutcomeFirestore } from "@/core/storage/firestore-store";
import {
  ComboBadge,
  IpaText,
  Keycap,
  SaveChunkButton,
  TimerBar,
} from "@/core/ui";
import styles from "./VocabSprintStage.module.css";

interface VocabSprintStageProps {
  entries: VocabChunkEntry[];
  forcedTier?: VocabDrillTier | "auto";
  fsrsCards?: FsrsCard[];
  sessionLabel?: string;
}

interface RecapEntry {
  entry: VocabChunkEntry;
  isCorrect: boolean;
  tier: VocabDrillTier;
}

export function VocabSprintStage({
  entries,
  forcedTier = "auto",
  fsrsCards = [],
  sessionLabel = "Vocab Sprint",
}: VocabSprintStageProps) {
  const router = useRouter();
  const { user, signInWithGoogle, signingIn, authError, externalSignInUrl } =
    useFirebase();
  const safeEntries = entries.length > 0 ? entries : [];

  const cardByClipId = useMemo(
    () => new Map(fsrsCards.map((c) => [c.clipId, c])),
    [fsrsCards]
  );

  const [roundIndex, setRoundIndex] = useState(0);
  const [round, setRound] = useState<VocabRoundState | null>(() =>
    safeEntries[0]
      ? createVocabRound(safeEntries[0], {
          tier: forcedTier,
          card: cardByClipId.get(safeEntries[0].id),
          seed: `${safeEntries[0].id}-init`,
        })
      : null
  );
  const [combo, setCombo] = useState(0);
  const [sessionScore, setSessionScore] = useState(0);
  const [totalXp, setTotalXp] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [recap, setRecap] = useState<RecapEntry[]>([]);
  const [finished, setFinished] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [lastIntervalDays, setLastIntervalDays] = useState<number | null>(null);
  const [savedCurrentRound, setSavedCurrentRound] = useState(false);
  const [savingRound, setSavingRound] = useState(false);
  const [announce, setAnnounce] = useState("");

  const voiceRef = useRef<NpcVoicePlayer | null>(null);
  const recorderRef = useRef<ShadowingRecorder | null>(null);
  const recallInputRef = useRef<HTMLInputElement>(null);
  const exitDialogRef = useRef<HTMLDialogElement>(null);
  const helpDialogRef = useRef<HTMLDialogElement>(null);
  const evaluatedKeyRef = useRef("");
  const warningBeepedRef = useRef(false);

  const currentEntry = round?.entry ?? null;

  useEffect(() => {
    const voice = new NpcVoicePlayer();
    const recorder = new ShadowingRecorder();
    voiceRef.current = voice;
    recorderRef.current = recorder;
    const unsub = voice.subscribe(setPlayingId);
    return () => {
      unsub();
      voice.dispose();
      recorder.cleanup();
      voiceRef.current = null;
      recorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!currentEntry || !voiceRef.current) return;
    voiceRef.current.preload(currentEntry.exampleAudioUrl);
    voiceRef.current.preload(currentEntry.audioUrl);
    const nextEntry = safeEntries[roundIndex + 1];
    if (nextEntry) {
      voiceRef.current.preload(nextEntry.exampleAudioUrl);
      voiceRef.current.preload(nextEntry.audioUrl);
    }
    warningBeepedRef.current = false;
    setMicError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEntry?.id]);

  const persistRound = useCallback(
    async (
      targetUser: NonNullable<typeof user>,
      completed: VocabRoundState
    ) => {
      if (!completed.evaluation) return;
      const ev = completed.evaluation;
      setSavingRound(true);
      try {
        const res = await recordGameOutcomeFirestore(targetUser, {
          mode: "vocab_sprint",
          cardType: "vocab_chunk",
          clipId: completed.entry.id,
          clipSlug: completed.entry.slug,
          clipTitle: completed.entry.chunk,
          score: ev.totalScore,
          comboAfter: ev.nextCombo,
          accuracyPct: ev.accuracyPct,
          responseMs: Math.max(0, completed.timeLimitMs - completed.remainingMs),
          replayCount: completed.replayCount,
          hintUsed: completed.hintUsed,
          xpEarned: ev.xpDelta,
          isPerfect: ev.isCorrect,
          inferredRating: ev.inferredFsrsRating,
          weakPhenomena: ev.weakPhenomena,
          targetText: completed.entry.chunk,
          targetIpa: completed.entry.ipa,
          phenomenonTag: completed.entry.phenomenonTag,
          contextVi: completed.entry.meaningVi,
        });
        setLastIntervalDays(res.nextCard.scheduledDays);
        setSavedCurrentRound(true);
      } catch (err) {
        console.error("Failed to save vocab sprint round:", err);
      } finally {
        setSavingRound(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!round || round.status === "playing" || !round.evaluation) return;
    const key = `${roundIndex}-${round.entry.id}-${round.status}`;
    if (evaluatedKeyRef.current === key) return;
    evaluatedKeyRef.current = key;

    const ev = round.evaluation;
    if (ev.isCorrect) {
      soundFX.playCorrectChime(ev.nextCombo);
      setAnnounce(`Chính xác! +${ev.totalScore} điểm, combo x${ev.nextCombo}.`);
    } else {
      soundFX.playWrongThud();
      setAnnounce(`Chưa khớp. Đáp án đúng là ${ev.correctText}.`);
    }

    setCombo(ev.nextCombo);
    setSessionScore((s) => s + ev.totalScore);
    setTotalXp((x) => x + ev.xpDelta);
    setMaxCombo((m) => Math.max(m, ev.nextCombo));
    setRecap((prev) => [
      ...prev,
      { entry: round.entry, isCorrect: ev.isCorrect, tier: round.tier },
    ]);

    if (user) {
      void persistRound(user, round);
    } else {
      setSavedCurrentRound(false);
    }
  }, [persistRound, round, roundIndex, user]);

  useEffect(() => {
    if (finished || !round || round.status !== "playing") return;
    const id = window.setInterval(() => {
      if (document.querySelector("dialog[open]")) return;
      setRound((prev) => {
        if (!prev || prev.status !== "playing") return prev;
        const ticked = tickVocabTimer(prev, 100);
        if (
          ticked.remainingMs <= 4500 &&
          !warningBeepedRef.current &&
          ticked.remainingMs > 0
        ) {
          warningBeepedRef.current = true;
          soundFX.playTickWarning();
        }
        if (ticked.remainingMs === 0) {
          return evaluateVocabSubmission(ticked, combo, { timedOut: true });
        }
        return ticked;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [combo, finished, round?.status]);

  const playExample = useCallback(() => {
    if (!currentEntry || !voiceRef.current) return;
    void voiceRef.current.playMessage({
      id: `ex-${currentEntry.id}`,
      text: currentEntry.exampleEn,
      accent: currentEntry.accent,
      audioUrl: currentEntry.exampleAudioUrl ?? currentEntry.audioUrl,
    });
    setRound((prev) => (prev ? recordVocabReplay(prev) : prev));
  }, [currentEntry]);

  const playChunk = useCallback(() => {
    if (!currentEntry || !voiceRef.current) return;
    void voiceRef.current.playMessage({
      id: `chk-${currentEntry.id}`,
      text: currentEntry.chunk,
      accent: currentEntry.accent,
      audioUrl: currentEntry.audioUrl ?? currentEntry.exampleAudioUrl,
    });
    setRound((prev) => (prev ? recordVocabReplay(prev) : prev));
  }, [currentEntry]);

  const handleSelectChoice = useCallback(
    (choiceId: string) => {
      setRound((prev) => {
        if (!prev || prev.status !== "playing") return prev;
        if (prev.selectedChoiceId === choiceId) {
          return evaluateVocabSubmission(prev, combo);
        }
        soundFX.playTileClick();
        return selectVocabChoice(prev, choiceId);
      });
    },
    [combo]
  );

  const handleSubmit = useCallback(() => {
    if (recording && recorderRef.current) {
      setRecording(false);
      setMicLevel(0);
      recorderRef.current.cleanup();
    }
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      if (prev.tier === "active_recall") {
        if (!prev.recallInput.trim()) return prev;
        return evaluateVocabSubmission(prev, combo);
      }
      if (!prev.selectedChoiceId) return prev;
      return evaluateVocabSubmission(prev, combo);
    });
  }, [combo, recording]);

  const handleHint = useCallback(() => {
    setRound((prev) => {
      if (!prev || prev.status !== "playing") return prev;
      return revealVocabHint(prev);
    });
  }, []);

  const handleToggleMic = useCallback(async () => {
    if (!round || round.status !== "playing" || round.tier !== "active_recall") return;
    if (!recorderRef.current) return;

    if (recording) {
      setRecording(false);
      setMicLevel(0);
      const res = await recorderRef.current.stop(round.entry.chunk);
      if (res?.transcript?.trim()) {
        setRound((prev) => (prev ? setVocabRecallInput(prev, res.transcript.trim()) : prev));
        recallInputRef.current?.focus();
      } else {
        setMicError("Không nhận diện được chữ tự động — bạn có thể gõ trực tiếp.");
      }
      return;
    }

    voiceRef.current?.stop();
    setMicError(null);
    try {
      await recorderRef.current.start(round.entry.accent, {
        onLevel: setMicLevel,
        onElapsedMs: () => undefined,
        onTranscript: (text) => {
          setRound((prev) => (prev ? setVocabRecallInput(prev, text) : prev));
        },
      });
      setRecording(true);
    } catch {
      setMicError("Chưa cấp quyền micro — bạn vẫn có thể gõ cụm từ vào ô bên dưới.");
    }
  }, [recording, round]);

  const handleAdvance = useCallback(() => {
    voiceRef.current?.stop();
    recorderRef.current?.cleanup();
    setRecording(false);
    const nextIdx = roundIndex + 1;
    if (nextIdx >= safeEntries.length) {
      setFinished(true);
      return;
    }
    const nextEntry = safeEntries[nextIdx]!;
    setRoundIndex(nextIdx);
    setLastIntervalDays(null);
    setSavedCurrentRound(false);
    setRound(
      createVocabRound(nextEntry, {
        tier: forcedTier,
        card: cardByClipId.get(nextEntry.id),
        seed: `${nextEntry.id}-${Date.now()}`,
      })
    );
  }, [cardByClipId, forcedTier, roundIndex, safeEntries]);

  const handleRestart = () => {
    if (!safeEntries[0]) return;
    evaluatedKeyRef.current = "";
    setRoundIndex(0);
    setCombo(0);
    setSessionScore(0);
    setTotalXp(0);
    setMaxCombo(0);
    setRecap([]);
    setFinished(false);
    setLastIntervalDays(null);
    setSavedCurrentRound(false);
    setRound(
      createVocabRound(safeEntries[0], {
        tier: forcedTier,
        card: cardByClipId.get(safeEntries[0].id),
        seed: `${safeEntries[0].id}-${Date.now()}`,
      })
    );
  };

  const handleSignInAndSave = async () => {
    if (!round?.evaluation || savedCurrentRound) return;
    const activeUser = user ?? (await signInWithGoogle());
    if (activeUser) {
      await persistRound(activeUser, round);
    }
  };

  const shortcutHandlers = useMemo(
    () => ({
      onTogglePlay: playExample,
      onReplay: playExample,
      onFocusWindow: playChunk,
      onVoiceToggle: () => {
        void handleToggleMic();
      },
      onSlowDown: () => undefined,
      onSpeedUp: () => undefined,
      onSelectIndex: (idx: number) => {
        if (!round || round.status !== "playing" || round.tier === "active_recall") return;
        const choice = round.choices[idx - 1];
        if (choice) handleSelectChoice(choice.id);
      },
      onBackspace: () => undefined,
      onHint: handleHint,
      onEnter: () => {
        if (!round) return;
        if (round.status === "playing") handleSubmit();
        else handleAdvance();
      },
      onEscape: () => {
        if (finished) router.push("/vocab");
        else exitDialogRef.current?.showModal();
      },
      onToggleHelp: () => {
        if (helpDialogRef.current?.open) helpDialogRef.current.close();
        else helpDialogRef.current?.showModal();
      },
    }),
    [
      finished,
      handleAdvance,
      handleHint,
      handleSelectChoice,
      handleSubmit,
      handleToggleMic,
      playChunk,
      playExample,
      round,
      router,
    ]
  );

  useGameShortcuts(shortcutHandlers, !finished);

  if (safeEntries.length === 0 || !round) {
    return (
      <div className={styles.summaryWrap}>
        <div className={styles.summaryCard}>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>Không tìm thấy cụm từ</h1>
          <Link href="/vocab" className={styles.primaryBtn}>
            Về Sổ từ
          </Link>
        </div>
      </div>
    );
  }

  if (finished) {
    const wins = recap.filter((r) => r.isCorrect).length;
    const acc = recap.length === 0 ? 0 : Math.round((wins / recap.length) * 100);
    return (
      <div className={styles.stageRoot}>
        <div className={styles.summaryWrap}>
          <div className={styles.summaryCard}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Trophy size={26} color="var(--state-combo)" aria-hidden="true" />
              <h1 className="font-display" style={{ fontSize: 24, fontWeight: 700 }}>
                Hoàn tất Vocab Sprint!
              </h1>
            </div>

            <div className={styles.summaryStats}>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Tổng điểm</span>
                <span className={styles.sumVal}>{sessionScore}</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Combo tối đa</span>
                <span className={styles.sumVal}>x{maxCombo}</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Chính xác</span>
                <span className={styles.sumVal}>{acc}%</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>XP nhận</span>
                <span className={styles.sumVal}>+{totalXp}</span>
              </div>
            </div>

            <div className={styles.recapList}>
              {recap.map((item) => (
                <div key={item.entry.id} className={styles.recapItem}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {item.isCorrect ? (
                      <CheckCircle2 size={16} color="var(--state-correct)" aria-hidden="true" />
                    ) : (
                      <XCircle size={16} color="var(--state-wrong)" aria-hidden="true" />
                    )}
                    <strong lang="en">{item.entry.chunk}</strong>
                    <span style={{ color: "var(--text-secondary)", fontSize: 12.5 }}>
                      — {item.entry.meaningVi}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void voiceRef.current?.playMessage({
                        id: `recap-${item.entry.id}`,
                        text: item.entry.chunk,
                        accent: item.entry.accent,
                        audioUrl: item.entry.audioUrl,
                      })
                    }
                    className={styles.audioBtnSecondary}
                    style={{ minBlockSize: 32, padding: "4px 10px" }}
                  >
                    <Volume2 size={12} aria-hidden="true" />
                    <span>Nghe</span>
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button type="button" onClick={handleRestart} className={styles.primaryBtn}>
                <RotateCcw size={16} aria-hidden="true" />
                <span>Luyện lại phiên này</span>
              </button>
              <Link href="/vocab" className={styles.ghostBtn}>
                <BookOpen size={15} aria-hidden="true" />
                <span>Về Sổ từ</span>
              </Link>
              <Link href="/boss-fight" className={styles.ghostBtn}>
                <ShieldAlert size={15} aria-hidden="true" />
                <span>Boss Fight</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isPlaying = round.status === "playing";
  const tierMeta = VOCAB_TIER_LABELS[round.tier];
  const topicMeta = VOCAB_TOPIC_LABELS[round.entry.topic];
  const remainingSec = (round.remainingMs / 1000).toFixed(1);
  const timerDanger = round.remainingMs / Math.max(1, round.timeLimitMs) <= 0.25;
  const selectedChoice = round.selectedChoiceId
    ? (round.choices.find((c) => c.id === round.selectedChoiceId) ?? null)
    : null;
  const blankParts = round.entry.exampleBlanked.split("___");
  const meterBars = Array.from({ length: 8 }, (_, idx) => {
    const wave = Math.sin(idx * 0.8 + micLevel * 7) * 0.35 + 0.65;
    return Math.round(Math.max(20, Math.min(100, micLevel * wave * 120)));
  });

  const ratingText =
    round.evaluation?.inferredFsrsRating === 4
      ? "Easy"
      : round.evaluation?.inferredFsrsRating === 3
        ? "Good"
        : round.evaluation?.inferredFsrsRating === 2
          ? "Hard"
          : "Again";

  const onRecallSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSubmit();
  };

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
              aria-label="Thoát phiên Vocab Sprint"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span className={styles.exitLabel}>Thoát</span>
              <span className={styles.keyWrap}>
                <Keycap subtle>Esc</Keycap>
              </span>
            </button>
            <span className={styles.roundCounter}>
              Cụm {roundIndex + 1} / {safeEntries.length}
            </span>
          </div>

          <div className={styles.topRight}>
            <ComboBadge combo={combo} />
            <span className={styles.scorePill}>{sessionScore} đ</span>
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
              <span className={`${styles.metaChip} ${styles.tierChip}`}>
                {tierMeta.label}
              </span>
              <span className={styles.metaChip}>
                {round.entry.difficultyCefr} · {round.entry.accent}
              </span>
              <span className={styles.metaChip}>{topicMeta?.short ?? sessionLabel}</span>
            </div>
            <span
              className={`${styles.timerText} ${timerDanger ? styles.timerDanger : ""}`}
            >
              {remainingSec}s
            </span>
          </div>

          <div className={styles.audioDeck}>
            <button
              type="button"
              onClick={playExample}
              className={styles.audioBtnPrimary}
            >
              {playingId === `ex-${round.entry.id}` ? (
                <Square size={14} fill="currentColor" aria-hidden="true" />
              ) : (
                <Volume2 size={15} aria-hidden="true" />
              )}
              <span>Nghe câu ví dụ</span>
              <span className={styles.keyWrap}>
                <Keycap onPrimary>Space</Keycap>
              </span>
            </button>

            <button
              type="button"
              onClick={playChunk}
              className={`${styles.audioBtnSecondary} ${
                playingId === `chk-${round.entry.id}` ? styles.audioBtnActive : ""
              }`.trim()}
            >
              <Volume2 size={14} aria-hidden="true" />
              <span>Nghe riêng cụm</span>
              <span className={styles.keyWrap}>
                <Keycap subtle>F</Keycap>
              </span>
            </button>
          </div>

          <section className={styles.promptCard} aria-label="Câu hỏi từ vựng">
            <span className={styles.promptLabel}>{tierMeta.desc}</span>

            {round.tier === "audio_blitz" ? (
              <>
                <p className={styles.promptMain} lang="en">
                  {!isPlaying || round.hintUsed
                    ? round.entry.exampleEn
                    : "Lắng nghe câu thoại và chọn nghĩa tiếng Việt chuẩn nhất của cụm nổi bật."}
                </p>
                {round.hintUsed && isPlaying ? (
                  <div className={styles.hintBanner}>
                    <Lightbulb size={14} color="var(--accent-primary)" aria-hidden="true" />
                    <span>Cụm cần bắt:</span>
                    <strong lang="en">{round.entry.chunk}</strong>
                    <IpaText pill>{round.entry.ipa}</IpaText>
                  </div>
                ) : null}
              </>
            ) : round.tier === "context_cloze" ? (
              <>
                <div className={styles.promptMain} lang="en">
                  <span>{blankParts[0]}</span>
                  {!isPlaying && round.evaluation ? (
                    round.evaluation.isCorrect ? (
                      <span className={`${styles.blankLine} ${styles.blankCorrect}`}>
                        <CheckCircle2 size={15} aria-hidden="true" />
                        <span>{round.entry.chunk}</span>
                      </span>
                    ) : (
                      <>
                        <span className={`${styles.blankLine} ${styles.blankWrong}`}>
                          <XCircle size={15} aria-hidden="true" />
                          <span>{round.evaluation.selectedText ?? "Hết giờ"}</span>
                        </span>{" "}
                        <span className={`${styles.blankLine} ${styles.blankCorrect}`}>
                          <CheckCircle2 size={15} aria-hidden="true" />
                          <span>{round.entry.chunk}</span>
                        </span>
                      </>
                    )
                  ) : (
                    <span
                      className={`${styles.blankLine} ${
                        selectedChoice ? styles.blankFilled : ""
                      }`.trim()}
                    >
                      {selectedChoice ? selectedChoice.text : "___"}
                    </span>
                  )}
                  <span>{blankParts[1] ?? ""}</span>
                </div>
                <p className={styles.subMeaning}>{round.entry.exampleVi}</p>
                {round.hintUsed && isPlaying ? (
                  <div className={styles.hintBanner}>
                    <Lightbulb size={14} color="var(--accent-primary)" aria-hidden="true" />
                    <span>Gợi ý chữ đầu &amp; IPA:</span>
                    <span className="font-mono">{round.maskedPrompt}</span>
                    <IpaText pill>{round.entry.ipa}</IpaText>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <p className={styles.promptMain}>{round.entry.meaningVi}</p>
                <p className={styles.subMeaning} lang="en">
                  Ngữ cảnh: {round.entry.exampleBlanked}
                </p>
                <span className={styles.maskedHint}>{round.maskedPrompt}</span>
                {round.hintUsed && isPlaying ? (
                  <div className={styles.hintBanner}>
                    <Lightbulb size={14} color="var(--accent-primary)" aria-hidden="true" />
                    <span>Phiên âm nối âm:</span>
                    <IpaText pill>{round.entry.ipa}</IpaText>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </div>

        <div className={styles.lowerZone}>
          {isPlaying ? (
            round.tier === "active_recall" ? (
              <form onSubmit={onRecallSubmit} className={styles.recallBox}>
                <div className={styles.recallRow}>
                  <button
                    type="button"
                    onClick={() => void handleToggleMic()}
                    className={`${styles.micBtn} ${
                      recording ? styles.micBtnRecording : ""
                    }`.trim()}
                    aria-label={recording ? "Dừng thu âm" : "Nói cụm từ bằng micro"}
                    aria-pressed={recording}
                  >
                    {recording ? (
                      <Square size={18} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Mic size={21} aria-hidden="true" />
                    )}
                  </button>

                  <input
                    ref={recallInputRef}
                    type="text"
                    value={round.recallInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRound((prev) => (prev ? setVocabRecallInput(prev, val) : prev));
                    }}
                    placeholder={
                      recording ? "Đang nghe giọng bạn…" : "Nói micro (V) hoặc gõ cụm từ…"
                    }
                    className={styles.recallInput}
                    lang="en"
                    aria-label="Nhập cụm từ tiếng Anh"
                  />
                </div>

                {recording ? (
                  <div className={styles.meterRow} aria-hidden="true">
                    {meterBars.map((h, i) => (
                      <span
                        key={i}
                        className={styles.meterBar}
                        style={{ blockSize: `${Math.round(h * 0.24)}px` }}
                      />
                    ))}
                  </div>
                ) : null}

                {micError ? (
                  <p style={{ fontSize: 12.5, color: "var(--state-wrong-fg)" }}>{micError}</p>
                ) : null}

                <div className={styles.actionRow}>
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={round.hintUsed}
                    className={styles.ghostBtn}
                  >
                    <Lightbulb size={15} aria-hidden="true" />
                    <span>{round.hintUsed ? "Đã hiện IPA" : "Gợi ý IPA"}</span>
                    <span className={styles.keyWrap}>
                      <Keycap subtle>H</Keycap>
                    </span>
                  </button>

                  <button
                    type="submit"
                    disabled={!round.recallInput.trim()}
                    className={styles.primaryBtn}
                  >
                    <span>Kiểm tra</span>
                    <span className={styles.keyWrap}>
                      <Keycap onPrimary>Enter</Keycap>
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div
                  className={
                    round.tier === "audio_blitz" ? styles.choicesStack : styles.choicesGrid
                  }
                  role="radiogroup"
                  aria-label="4 lựa chọn đáp án"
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
                          <span className={styles.keyWrap}>
                            <Keycap subtle>{String(idx + 1)}</Keycap>
                          </span>
                          <span lang={round.tier === "context_cloze" ? "en" : "vi"}>
                            {choice.text}
                          </span>
                        </span>
                        {isSelected ? (
                          <Check
                            size={17}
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
                    <span>{round.hintUsed ? "Đã gợi ý" : "Gợi ý"}</span>
                    <span className={styles.keyWrap}>
                      <Keycap subtle>H</Keycap>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!round.selectedChoiceId}
                    className={styles.primaryBtn}
                  >
                    <span>Chốt đáp án</span>
                    <span className={styles.keyWrap}>
                      <Keycap onPrimary>Enter</Keycap>
                    </span>
                  </button>
                </div>
              </>
            )
          ) : round.evaluation ? (
            <section
              className={`${styles.feedbackCard} ${
                round.evaluation.isCorrect ? styles.feedbackWin : styles.feedbackLoss
              }`}
              aria-label="Kết quả và giải thích cụm từ"
            >
              <div className={styles.feedbackHeader}>
                {round.evaluation.isCorrect ? (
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
                        ? `Hết giờ — Đáp án: "${round.evaluation.correctText}"`
                        : `Chưa đúng — Đáp án: "${round.evaluation.correctText}"`}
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
                  <span>Đăng nhập Google để lưu cụm từ &amp; lịch ôn tập.</span>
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
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span className={styles.solutionChunk} lang="en">
                    {round.entry.chunk}
                  </span>
                  <SaveChunkButton
                    chunk={round.entry.chunk}
                    ipa={round.entry.ipa}
                    meaningVi={round.entry.meaningVi}
                    phenomenonTag={round.entry.phenomenonTag}
                    slugHint={round.entry.slug}
                    compact
                  />
                </div>
                <IpaText pill>{round.entry.ipa}</IpaText>
                <p style={{ fontSize: 14.5, fontWeight: 600 }}>{round.entry.meaningVi}</p>
                <p className={styles.solutionMeta}>
                  <strong>Sắc thái:</strong> {round.entry.nuanceVi}
                </p>
                <p className={styles.solutionMeta}>
                  <strong>Nối âm:</strong> {round.entry.connectedSpeechNoteVi}
                </p>
                <p className={styles.solutionMeta} lang="en">
                  &ldquo;{round.entry.exampleEn}&rdquo; — {round.entry.exampleVi}
                </p>
              </div>

              <div className={styles.actionRow}>
                <button type="button" onClick={playExample} className={styles.ghostBtn}>
                  <Volume2 size={15} aria-hidden="true" />
                  <span>Nghe lại câu ví dụ</span>
                </button>
                <button
                  type="button"
                  onClick={handleAdvance}
                  className={styles.primaryBtn}
                >
                  <span>
                    {roundIndex + 1 >= safeEntries.length
                      ? "Xem tổng kết phiên"
                      : "Cụm tiếp theo"}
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
          <Keycap subtle>Space</Keycap> Nghe câu ví dụ
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>F</Keycap> Nghe riêng cụm
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>1–4</Keycap> Chọn đáp án
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>V</Keycap> Micro (Cấp 3)
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>H</Keycap> Gợi ý
        </span>
        <span className={styles.shortcutItem}>
          <Keycap subtle>Enter</Keycap> Chốt / Tiếp
        </span>
      </footer>

      <dialog ref={helpDialogRef} aria-labelledby="vocab-shortcuts-title">
        <div className={styles.dialogBody}>
          <h2 id="vocab-shortcuts-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Phím tắt Vocab Sprint
          </h2>
          <div className={styles.dialogList}>
            <div className={styles.dialogRow}>
              <span>Nghe câu ví dụ</span>
              <Keycap>Space</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Nghe riêng cụm từ</span>
              <Keycap>F</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Chọn đáp án (Cấp 1 &amp; 2)</span>
              <Keycap>1–4</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Bật / Dừng micro nói (Cấp 3)</span>
              <Keycap>V</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Hiện gợi ý IPA / chữ đầu</span>
              <Keycap>H</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Chốt đáp án / Cụm tiếp</span>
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

      <dialog ref={exitDialogRef} aria-labelledby="vocab-exit-title">
        <div className={styles.dialogBody}>
          <h2 id="vocab-exit-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Tạm thoát Vocab Sprint?
          </h2>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>
            Các cụm đã hoàn thành sẽ tự động được lưu vào Sổ từ của bạn.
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
                router.push("/vocab");
              }}
            >
              Về Sổ từ
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
