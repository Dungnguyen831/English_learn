"use client";

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  LoaderCircle,
  LogIn,
  Mic,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trophy,
  Volume2,
  VolumeX,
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
  analyzePlayerTurnRuleBased,
  applyNpcTurnResult,
  createNpcQuestState,
  getQuestSuggestionChips,
  type NpcMood,
  type NpcQuestDefinition,
  type NpcQuestState,
  type NpcTurnEvaluationInput,
} from "@english-learn/domain";
import { NpcVoicePlayer } from "@/core/audio/npc-voice-player";
import { ShadowingRecorder } from "@/core/audio/shadowing-recorder";
import { soundFX } from "@/core/audio/sound-fx";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { useGameShortcuts } from "@/core/keyboard/use-game-shortcuts";
import { recordGameOutcomeFirestore } from "@/core/storage/firestore-store";
import { Keycap, SaveChunkButton } from "@/core/ui";
import styles from "./NpcQuestStage.module.css";

interface NpcQuestStageProps {
  quest: NpcQuestDefinition;
}

const MOOD_META: Record<NpcMood, { label: string; cls?: string }> = {
  skeptical: { label: "Hoài nghi", cls: styles.moodSkeptical },
  neutral: { label: "Đang cân nhắc", cls: styles.moodNeutral },
  warming: { label: "Sắp đồng ý", cls: styles.moodWarming },
  convinced: { label: "Đã đồng ý", cls: styles.moodWon },
  rejected: { label: "Từ chối", cls: styles.moodLost },
};

export function NpcQuestStage({ quest }: NpcQuestStageProps) {
  const router = useRouter();
  const { user, signInWithGoogle, signingIn, authError, externalSignInUrl } =
    useFirebase();
  const accent = quest.accent ?? (quest.npcVoiceId.includes("en-GB") ? "UK" : "US");

  const [state, setState] = useState<NpcQuestState>(() => createNpcQuestState(quest));
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const [hideNpcText, setHideNpcText] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micElapsedMs, setMicElapsedMs] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);
  const [lastIntervalDays, setLastIntervalDays] = useState<number | null>(null);
  const [providerLabel, setProviderLabel] = useState<string>("adaptive-npc");
  const [announce, setAnnounce] = useState("");

  const voiceRef = useRef<NpcVoicePlayer | null>(null);
  const recorderRef = useRef<ShadowingRecorder | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const exitDialogRef = useRef<HTMLDialogElement>(null);
  const helpDialogRef = useRef<HTMLDialogElement>(null);
  const savedKeyRef = useRef<string>("");

  useEffect(() => {
    const voice = new NpcVoicePlayer();
    const recorder = new ShadowingRecorder();
    voiceRef.current = voice;
    recorderRef.current = recorder;
    const unsub = voice.subscribe(setPlayingId);
    if (quest.openingAudioUrl) {
      voice.preload(quest.openingAudioUrl);
    }
    return () => {
      unsub();
      voice.dispose();
      recorder.cleanup();
      voiceRef.current = null;
      recorderRef.current = null;
    };
  }, [quest.openingAudioUrl]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [state.messages.length, sending]);

  const persistSummaryToCloud = useCallback(
    async (
      targetUser: NonNullable<typeof user>,
      completed: NpcQuestState
    ) => {
      if (!completed.summary) return;
      const sum = completed.summary;
      setSavingSummary(true);
      try {
        const res = await recordGameOutcomeFirestore(targetUser, {
          mode: "npc_survival",
          cardType: "vocab_chunk",
          clipId: completed.quest.id,
          clipSlug: completed.quest.slug,
          clipTitle: completed.quest.title,
          score: sum.totalScore,
          comboAfter: sum.outcome === "win" ? sum.expressionsHitCount : 0,
          accuracyPct: sum.persuasionPct,
          responseMs: sum.turnsUsed * 6000,
          replayCount: 0,
          hintUsed: showHints,
          xpEarned: sum.xpDelta,
          isPerfect: sum.outcome === "win",
          inferredRating: sum.inferredFsrsRating,
          weakPhenomena: sum.weakPhenomena,
          targetText: completed.quest.targetExpressions[0] ?? completed.quest.title,
          targetIpa: `/${completed.quest.difficultyCefr} ${accent}/`,
          phenomenonTag: "linking",
          contextVi: completed.quest.playerGoal,
        });
        setLastIntervalDays(res.nextCard.scheduledDays);
        setSavedSummary(true);
      } catch (err) {
        console.error("Failed to save NPC quest:", err);
      } finally {
        setSavingSummary(false);
      }
    },
    [accent, showHints]
  );

  useEffect(() => {
    if (state.status === "active" || !state.summary) return;
    const key = `${quest.id}-${state.status}-${state.turnsUsed}`;
    if (savedKeyRef.current === key) return;
    savedKeyRef.current = key;

    if (state.status === "won") {
      soundFX.playCorrectChime(3);
      setAnnounce(`Thắng màn! Độ thuyết phục ${state.persuasionPct}%.`);
    } else {
      soundFX.playWrongThud();
      setAnnounce(state.failReasonVi ?? "Nhiệm vụ thất bại.");
    }

    if (user) {
      void persistSummaryToCloud(user, state);
    } else {
      setSavedSummary(false);
    }
  }, [persistSummaryToCloud, quest.id, state, user]);

  const handleReplayLastNpc = useCallback(() => {
    const lastNpc = [...state.messages].reverse().find((m) => m.role === "npc");
    if (!lastNpc || !voiceRef.current) return;
    void voiceRef.current.playMessage({
      id: lastNpc.id,
      text: lastNpc.text,
      accent,
      audioUrl: lastNpc.audioUrl,
    });
  }, [accent, state.messages]);

  const handleSubmitTurn = useCallback(
    async (rawText: string) => {
      const playerText = rawText.trim();
      if (!playerText || sending || state.status !== "active") return;

      if (recording && recorderRef.current) {
        setRecording(false);
        setMicLevel(0);
        recorderRef.current.cleanup();
      }

      setSending(true);
      setDraft("");
      setMicError(null);

      let evalResult: NpcTurnEvaluationInput;
      try {
        const res = await fetch("/api/v1/npc/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questSlug: state.quest.slug,
            playerText,
            turnsUsed: state.turnsUsed,
            persuasionPct: state.persuasionPct,
            usedExpressions: state.usedExpressions,
            rudeWarnings: state.rudeWarnings,
            history: state.messages.slice(-10).map((m) => ({
              role: m.role,
              text: m.text,
            })),
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as NpcTurnEvaluationInput & {
            provider?: string;
          };
          setProviderLabel(data.provider ?? "adaptive-npc");
          evalResult = data;
        } else {
          evalResult = analyzePlayerTurnRuleBased(state, playerText);
        }
      } catch {
        evalResult = analyzePlayerTurnRuleBased(state, playerText);
      }

      const nextState = applyNpcTurnResult(state, playerText, evalResult);
      setState(nextState);
      setSending(false);
      setShowHints(false);

      const newNpc = [...nextState.messages].reverse().find((m) => m.role === "npc");
      if (newNpc) {
        setAnnounce(`${quest.npcName}: ${newNpc.text}`);
        if (autoSpeak && voiceRef.current) {
          void voiceRef.current.playMessage({
            id: newNpc.id,
            text: newNpc.text,
            accent,
            audioUrl: newNpc.audioUrl,
          });
        }
      }
      inputRef.current?.focus();
    },
    [accent, autoSpeak, quest.npcName, recording, sending, state]
  );

  const handleToggleMic = useCallback(async () => {
    if (!recorderRef.current || state.status !== "active" || sending) return;

    if (recording) {
      setRecording(false);
      setMicLevel(0);
      const res = await recorderRef.current.stop(draft || quest.playerGoal);
      if (res?.transcript?.trim()) {
        setDraft(res.transcript.trim());
        inputRef.current?.focus();
      } else if (!draft.trim()) {
        setMicError(
          "Không bắt được chữ tự động. Bạn có thể gõ câu trả lời trực tiếp vào ô bên dưới."
        );
      }
      return;
    }

    voiceRef.current?.stop();
    setMicError(null);
    setMicElapsedMs(0);

    try {
      await recorderRef.current.start(accent, {
        onLevel: setMicLevel,
        onElapsedMs: setMicElapsedMs,
        onTranscript: (text) => setDraft(text),
      });
      setRecording(true);
      setAnnounce("Đang nghe micro — nhấn dừng khi nói xong.");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Chưa cấp quyền micro. Bạn vẫn có thể gõ trực tiếp để nhập vai.";
      setMicError(
        msg.toLowerCase().includes("denied") || msg.toLowerCase().includes("permission")
          ? "Chưa cấp quyền micro. Hãy mở quyền Micro trong trình duyệt hoặc gõ câu trả lời trực tiếp."
          : msg
      );
    }
  }, [accent, draft, quest.playerGoal, recording, sending, state.status]);

  const handleRestart = () => {
    voiceRef.current?.stop();
    recorderRef.current?.cleanup();
    savedKeyRef.current = "";
    setState(createNpcQuestState(quest));
    setDraft("");
    setSending(false);
    setRecording(false);
    setShowHints(false);
    setMicError(null);
    setSavedSummary(false);
    setLastIntervalDays(null);
  };

  const handleSignInAndSave = async () => {
    if (!state.summary || savedSummary) return;
    const signedInUser = user ?? (await signInWithGoogle());
    if (signedInUser) {
      await persistSummaryToCloud(signedInUser, state);
    }
  };

  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleSubmitTurn(draft);
  };

  const shortcutHandlers = useMemo(
    () => ({
      onTogglePlay: handleReplayLastNpc,
      onReplay: handleReplayLastNpc,
      onVoiceToggle: () => {
        void handleToggleMic();
      },
      onSlowDown: () => undefined,
      onSpeedUp: () => undefined,
      onSelectIndex: () => undefined,
      onBackspace: () => undefined,
      onHint: () => setShowHints((v) => !v),
      onEnter: () => undefined,
      onEscape: () => {
        if (state.status !== "active") {
          router.push("/play/npc-survival");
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
    [handleReplayLastNpc, handleToggleMic, router, state.status]
  );

  useGameShortcuts(shortcutHandlers, true);

  const suggestions = useMemo(
    () => getQuestSuggestionChips(quest, state.usedExpressions),
    [quest, state.usedExpressions]
  );

  if (state.status !== "active" && state.summary) {
    const sum = state.summary;
    const isWin = sum.outcome === "win";
    const ratingText =
      sum.inferredFsrsRating === 4
        ? "Easy"
        : sum.inferredFsrsRating === 3
          ? "Good"
          : sum.inferredFsrsRating === 2
            ? "Hard"
            : "Again";

    return (
      <div className={styles.summaryRoot}>
        <div className={styles.summaryWrap}>
          <div className={styles.summaryCard}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {isWin ? (
                <Trophy size={26} color="var(--state-combo)" aria-hidden="true" />
              ) : (
                <XCircle size={26} color="var(--state-wrong)" aria-hidden="true" />
              )}
              <div>
                <h1 className="font-display" style={{ fontSize: 24, fontWeight: 700 }}>
                  {isWin ? "Thuyết phục thành công!" : "Chưa thuyết phục được NPC"}
                </h1>
                <p style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                  {isWin
                    ? `${quest.npcName} đã đồng ý yêu cầu của bạn sau ${sum.turnsUsed} lượt nói.`
                    : state.failReasonVi}
                </p>
              </div>
            </div>

            <div className={styles.summaryStats}>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Tổng điểm</span>
                <span className={styles.sumVal}>{sum.totalScore}</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Thuyết phục</span>
                <span className={styles.sumVal}>{sum.persuasionPct}%</span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>Cụm mục tiêu</span>
                <span className={styles.sumVal}>
                  {sum.expressionsHitCount}/{sum.expressionsTotal}
                </span>
              </div>
              <div className={styles.sumBox}>
                <span className={styles.sumLabel}>XP nhận</span>
                <span className={styles.sumVal}>+{sum.xpDelta}</span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span className={styles.accentChip}>
                Lịch ôn: {ratingText}
                {lastIntervalDays !== null
                  ? lastIntervalDays === 0
                    ? " · ôn lại 10p"
                    : ` · ôn sau ${lastIntervalDays}d`
                  : ""}
              </span>
              {providerLabel !== "adaptive-npc" ? (
                <span className={styles.accentChip}>AI động</span>
              ) : null}
            </div>

            {!user && !savedSummary ? (
              <div className={styles.saveBanner}>
                <span>Đăng nhập Google để lưu XP &amp; lịch ôn tình huống này.</span>
                <button
                  type="button"
                  onClick={() => void handleSignInAndSave()}
                  disabled={signingIn || savingSummary}
                  className={styles.ghostBtn}
                  style={{ minBlockSize: 36, padding: "5px 12px" }}
                >
                  <LogIn size={14} aria-hidden="true" />
                  <span>{signingIn || savingSummary ? "Đang lưu…" : "Sign in with Google"}</span>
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

            {sum.nativeRewrites.length > 0 ? (
              <div className={styles.rewriteList}>
                <h2 style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                  <Sparkles size={16} color="var(--state-combo)" aria-hidden="true" />
                  <span>Gợi ý nói tự nhiên hơn (Native Rewrite)</span>
                </h2>
                {sum.nativeRewrites.map((item) => {
                  const id = `sum-rw-${item.turnNumber}`;
                  return (
                    <div key={id} className={styles.rewriteItem}>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        Lượt {item.turnNumber} · Bạn nói: &ldquo;{item.original}&rdquo;
                      </span>
                      <div className={styles.rewriteRow}>
                        <strong lang="en">&ldquo;{item.native}&rdquo;</strong>
                        <button
                          type="button"
                          onClick={() =>
                            void voiceRef.current?.playMessage({
                              id,
                              text: item.native,
                              accent,
                            })
                          }
                          className={`${styles.audioChipBtn} ${
                            playingId === id ? styles.audioChipPlaying : ""
                          }`.trim()}
                        >
                          <Volume2 size={12} aria-hidden="true" />
                          <span>{playingId === id ? "Dừng" : "Nghe"}</span>
                        </button>
                      </div>
                      <span className={styles.coachTip}>{item.tipVi}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {quest.targetExpressions.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ fontSize: 12.5, color: "var(--text-secondary)", fontWeight: 600 }}>
                  Lưu nhanh cụm mục tiêu vào Sổ từ:
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {quest.targetExpressions.map((expr) => (
                    <SaveChunkButton
                      key={expr}
                      chunk={expr}
                      meaningVi={quest.playerGoal}
                      phenomenonTag="linking"
                      label={expr}
                      compact
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button type="button" onClick={handleRestart} className={styles.primaryBtn}>
                <RotateCcw size={16} aria-hidden="true" />
                <span>Chơi lại tình huống</span>
              </button>
              <Link href="/play/npc-survival" className={styles.ghostBtn}>
                Chọn tình huống khác
              </Link>
              <Link href="/boss-fight" className={styles.ghostBtn}>
                <ShieldAlert size={16} aria-hidden="true" />
                <span>Hàng đợi Boss</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const moodMeta = MOOD_META[state.npcMood];
  const fillClass =
    state.persuasionPct >= 85
      ? styles.fillWin
      : state.persuasionPct >= 45
        ? styles.fillMid
        : styles.fillLow;
  const meterBars = Array.from({ length: 8 }, (_, idx) => {
    const wave = Math.sin(idx * 0.9 + micLevel * 7) * 0.35 + 0.65;
    return Math.round(Math.max(20, Math.min(100, micLevel * wave * 120)));
  });

  return (
    <div className={styles.stageRoot}>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announce}
      </div>

      <header className={styles.topBar}>
        <div className={styles.persuasionTrack} aria-hidden="true">
          <div
            className={`${styles.persuasionFill} ${fillClass}`}
            style={{ inlineSize: `${state.persuasionPct}%` }}
          />
        </div>
        <div className={styles.topInner}>
          <div className={styles.topLeft}>
            <button
              type="button"
              onClick={() => exitDialogRef.current?.showModal()}
              className={styles.exitBtn}
              aria-label="Thoát nhiệm vụ"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span className={styles.exitLabel}>Thoát</span>
              <span className={styles.keyWrap}>
                <Keycap subtle>Esc</Keycap>
              </span>
            </button>
            <span className={styles.turnCounter}>
              Lượt {state.turnsUsed}/{state.maxTurns}
            </span>
          </div>

          <div className={styles.topRight}>
            <span className={styles.pctPill} aria-label={`Độ thuyết phục ${state.persuasionPct} phần trăm`}>
              {state.persuasionPct}%
            </span>
            <button
              type="button"
              onClick={() => setAutoSpeak((v) => !v)}
              className={styles.iconGhostBtn}
              aria-label={autoSpeak ? "Tắt tự đọc giọng NPC" : "Bật tự đọc giọng NPC"}
              aria-pressed={autoSpeak}
            >
              {autoSpeak ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
            </button>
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

      <section className={styles.missionStrip} aria-label="Nhiệm vụ hiện tại">
        <div className={styles.missionInner}>
          <div className={styles.missionTop}>
            <div className={styles.npcInfo}>
              <span className={styles.npcName}>{quest.npcName}</span>
              <span className={styles.npcRole}>· {quest.npcRole}</span>
              <span className={styles.accentChip}>
                {quest.difficultyCefr} · {accent}
              </span>
            </div>
            <span className={`${styles.moodBadge} ${moodMeta.cls}`}>
              {state.npcMood === "skeptical" ? (
                <AlertTriangle size={12} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={12} aria-hidden="true" />
              )}
              <span>{moodMeta.label}</span>
            </span>
          </div>

          <p className={styles.goalText}>
            <strong>Mục tiêu:</strong> {quest.playerGoal}
          </p>

          <div className={styles.exprChips} aria-label="Cụm từ mục tiêu khuyến khích">
            {quest.targetExpressions.map((expr) => {
              const hit = state.usedExpressions.includes(expr);
              return (
                <span
                  key={expr}
                  className={`${styles.exprChip} ${hit ? styles.exprHit : ""}`.trim()}
                  lang="en"
                >
                  {hit ? <CheckCircle2 size={11} aria-hidden="true" /> : null}
                  <span>{expr}</span>
                </span>
              );
            })}
          </div>
        </div>
      </section>

      <div ref={scrollRef} className={styles.chatScroll}>
        <main className={styles.chatList} aria-label="Hội thoại nhập vai">
          {state.messages.map((msg) => {
            if (msg.role === "npc") {
              const isPlayingThis = playingId === msg.id;
              return (
                <div key={msg.id} className={`${styles.msgGroup} ${styles.msgNpc}`}>
                  <div className={`${styles.bubble} ${styles.bubbleNpc}`}>
                    <div className={styles.bubbleMeta}>
                      <span>{quest.npcName}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void voiceRef.current?.playMessage({
                            id: msg.id,
                            text: msg.text,
                            accent,
                            audioUrl: msg.audioUrl,
                          })
                        }
                        className={`${styles.audioChipBtn} ${
                          isPlayingThis ? styles.audioChipPlaying : ""
                        }`.trim()}
                      >
                        {isPlayingThis ? (
                          <Square size={11} fill="currentColor" aria-hidden="true" />
                        ) : (
                          <Volume2 size={12} aria-hidden="true" />
                        )}
                        <span>{isPlayingThis ? "Dừng" : "Nghe"}</span>
                      </button>
                    </div>
                    {hideNpcText ? (
                      <p className={styles.maskedLine}>
                        Lời thoại đang ẩn để luyện nghe — bấm &ldquo;Nghe&rdquo; hoặc mở chữ bên dưới.
                      </p>
                    ) : (
                      <p lang="en">{msg.text}</p>
                    )}
                  </div>
                </div>
              );
            }

            const fb = msg.feedback;
            const rwId = `rw-${msg.id}`;
            return (
              <div key={msg.id} className={`${styles.msgGroup} ${styles.msgPlayer}`}>
                <div className={`${styles.bubble} ${styles.bubblePlayer}`}>
                  <div className={styles.bubbleMeta}>
                    <span>Bạn · Lượt {msg.turnNumber}</span>
                  </div>
                  <p lang="en">{msg.text}</p>
                </div>

                {fb ? (
                  <div className={styles.coachCard}>
                    <div className={styles.coachHead}>
                      <span
                        className={
                          fb.progressDelta >= 0 ? styles.deltaPos : styles.deltaNeg
                        }
                      >
                        {fb.progressDelta >= 0
                          ? `+${fb.progressDelta}%`
                          : `${fb.progressDelta}%`}
                      </span>
                      {fb.matchedExpressions.length > 0 ? (
                        <span style={{ color: "var(--state-correct-fg)", fontWeight: 600 }}>
                          Trúng cụm: {fb.matchedExpressions.join(", ")}
                        </span>
                      ) : null}
                    </div>

                    <div className={styles.rewriteRow}>
                      <span lang="en">
                        <strong>Gợi ý bản xứ:</strong> &ldquo;{fb.nativeRewrite}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void voiceRef.current?.playMessage({
                            id: rwId,
                            text: fb.nativeRewrite,
                            accent,
                          })
                        }
                        className={`${styles.audioChipBtn} ${
                          playingId === rwId ? styles.audioChipPlaying : ""
                        }`.trim()}
                        aria-label="Nghe câu gợi ý bản xứ"
                      >
                        <Volume2 size={11} aria-hidden="true" />
                        <span>{playingId === rwId ? "Dừng" : "Nghe"}</span>
                      </button>
                    </div>

                    <span className={styles.coachTip}>{fb.coachingTipVi}</span>
                  </div>
                ) : null}
              </div>
            );
          })}

          {sending ? (
            <div className={`${styles.msgGroup} ${styles.msgNpc}`}>
              <div className={styles.typingBubble}>
                <LoaderCircle size={15} className={styles.spin} aria-hidden="true" />
                <span>{quest.npcName} đang phản hồi…</span>
              </div>
            </div>
          ) : null}
        </main>
      </div>

      <footer className={styles.composerDock}>
        <div className={styles.composerInner}>
          {showHints ? (
            <div className={styles.hintsWrap} aria-label="Câu mẫu gợi ý">
              {suggestions.map((line) => (
                <button
                  key={line}
                  type="button"
                  onClick={() => {
                    setDraft(line);
                    inputRef.current?.focus();
                  }}
                  className={styles.hintChip}
                  lang="en"
                >
                  {line}
                </button>
              ))}
            </div>
          ) : null}

          <div className={styles.inputToolsRow}>
            <div className={styles.toolGroup}>
              <button
                type="button"
                onClick={() => setShowHints((v) => !v)}
                className={styles.toolBtn}
              >
                <Lightbulb size={13} aria-hidden="true" />
                <span>{showHints ? "Ẩn gợi ý" : "Gợi ý câu mẫu"}</span>
                <span className={styles.keyWrap}>
                  <Keycap subtle>H</Keycap>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setHideNpcText((v) => !v)}
                className={styles.toolBtn}
              >
                {hideNpcText ? (
                  <Eye size={13} aria-hidden="true" />
                ) : (
                  <EyeOff size={13} aria-hidden="true" />
                )}
                <span>{hideNpcText ? "Hiện chữ NPC" : "Ẩn chữ luyện nghe"}</span>
              </button>
            </div>

            {recording ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <div className={styles.meter} aria-hidden="true">
                  {meterBars.map((h, i) => (
                    <span
                      key={i}
                      className={styles.meterBar}
                      style={{ blockSize: `${h}%` }}
                    />
                  ))}
                </div>
                <span className={styles.recText}>
                  {(micElapsedMs / 1000).toFixed(1)}s
                </span>
              </div>
            ) : null}
          </div>

          {micError ? <p className={styles.errorNote}>{micError}</p> : null}

          <form onSubmit={onFormSubmit} className={styles.formRow}>
            <button
              type="button"
              onClick={() => void handleToggleMic()}
              disabled={sending}
              className={`${styles.micBtn} ${
                recording ? styles.micBtnRecording : ""
              }`.trim()}
              aria-label={recording ? "Dừng thu âm" : "Nói bằng micro"}
              aria-pressed={recording}
            >
              {recording ? (
                <Square size={18} fill="currentColor" aria-hidden="true" />
              ) : (
                <Mic size={20} aria-hidden="true" />
              )}
            </button>

            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                recording
                  ? "Đang nghe giọng bạn…"
                  : "Nói bằng micro hoặc gõ câu tiếng Anh…"
              }
              disabled={sending}
              maxLength={500}
              className={styles.textInput}
              lang="en"
              aria-label="Câu thoại của bạn"
            />

            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className={styles.sendBtn}
              aria-label="Gửi câu thoại"
            >
              <Send size={16} aria-hidden="true" />
              <span className={styles.sendLabel}>Gửi</span>
            </button>
          </form>
        </div>
      </footer>

      <dialog ref={helpDialogRef} aria-labelledby="npc-shortcuts-title">
        <div className={styles.dialogBody}>
          <h2 id="npc-shortcuts-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Phím tắt NPC Survival Quest
          </h2>
          <div className={styles.dialogList}>
            <div className={styles.dialogRow}>
              <span>Nghe lại lời NPC gần nhất</span>
              <Keycap>R</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Bật / Dừng micro nói</span>
              <Keycap>V</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Ẩn / Hiện câu mẫu gợi ý</span>
              <Keycap>H</Keycap>
            </div>
            <div className={styles.dialogRow}>
              <span>Gửi câu khi đang nhập</span>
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

      <dialog ref={exitDialogRef} aria-labelledby="npc-exit-title">
        <div className={styles.dialogBody}>
          <h2 id="npc-exit-title" style={{ fontSize: 18, fontWeight: 700 }}>
            Thoát tình huống đang nhập vai?
          </h2>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>
            Cuộc trò chuyện hiện tại chưa hoàn tất nên sẽ không được lưu vào lịch sử.
          </p>
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => exitDialogRef.current?.close()}
            >
              Ở lại tiếp tục
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => {
                exitDialogRef.current?.close();
                router.push("/play/npc-survival");
              }}
            >
              Về danh sách quest
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
