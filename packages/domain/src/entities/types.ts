export type CefrLevel = "B1" | "B2" | "C1";

export type GameMode =
  | "subtitle_scramble"
  | "connected_speech_sniper"
  | "shadowing_rhythm"
  | "npc_survival"
  | "boss_fight"
  | "vocab_sprint";

export type AccentType = "US" | "UK";

export type PhenomenonType =
  | "flap_t"
  | "reduction"
  | "linking"
  | "elision"
  | "assimilation"
  | "contraction";

export interface WordToken {
  index: number;
  text: string;
  normalized: string;
  startMs: number;
  endMs: number;
  ipa: string;
  isFunctionWord: boolean;
}

export interface ConnectedSpeechFeature {
  id: string;
  spanWordIndices: number[];
  writtenForm: string;
  spokenApprox: string;
  ipaSpoken: string;
  phenomenon: PhenomenonType;
  explanationVi: string;
  sniperDistractors?: string[];
}

export interface DistractorOption {
  targetWordIndex: number;
  text: string;
  ipa: string;
  reasonVi: string;
}

export interface Transcript {
  fullText: string;
  fullIpa: string;
  viMeaning: string;
  words: WordToken[];
  connectedSpeechFeatures: ConnectedSpeechFeature[];
  distractors: DistractorOption[];
  keyChunks: string[];
}

export interface MediaClip {
  id: string;
  slug: string;
  title: string;
  sourceType: "movie" | "series" | "podcast" | "everyday";
  sourceName: string;
  sceneTimestamp: string;
  accent: AccentType;
  difficultyCefr: CefrLevel;
  speechRateWpm: number;
  durationMs: number;
  audioUrl?: string;
  waveformPeaks: number[];
  tags: PhenomenonType[];
  isPremium: boolean;
  transcript: Transcript;
}

export type FsrsRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export type FsrsState = "new" | "learning" | "review" | "relearning";

export interface FsrsCard {
  id: string;
  userId: string;
  cardType: "clip_listening" | "connected_speech" | "vocab_chunk";
  clipId: string;
  clipSlug: string;
  targetText: string;
  targetIpa: string;
  phenomenonTag: PhenomenonType;
  contextVi: string;
  fsrsState: FsrsState;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  weaknessScore: number; // 0..100 higher means weaker
  dueAt: string; // ISO 8601
  lastReviewAt: string | null;
  updatedAt: string;
}

export interface FsrsReviewLog {
  id: string;
  clientEventId: string;
  cardId: string;
  userId: string;
  sessionId: string;
  rating: FsrsRating;
  responseMs: number;
  stabilityBefore: number;
  stabilityAfter: number;
  difficultyBefore: number;
  difficultyAfter: number;
  reviewedAt: string;
}

export type GameOutcome = "win" | "loss" | "abandoned";

export interface GameSessionRecord {
  id: string;
  clientEventId: string;
  userId: string;
  mode: GameMode;
  clipId: string;
  clipSlug: string;
  clipTitle: string;
  score: number;
  maxCombo: number;
  accuracyPct: number;
  avgResponseMs: number;
  replayCount: number;
  hintUsed: boolean;
  xpEarned: number;
  outcome: GameOutcome;
  inferredRating: FsrsRating;
  weakPhenomena: PhenomenonType[];
  completedAt: string;
}

export interface NpcQuestDefinition {
  id: string;
  slug: string;
  title: string;
  settingTitle: string;
  difficultyCefr: CefrLevel;
  accent?: AccentType;
  npcName: string;
  npcRole: string;
  npcVoiceId: string;
  playerGoal: string;
  failConditions: string[];
  maxTurns: number;
  openingLine: string;
  openingAudioUrl?: string;
  targetExpressions: string[];
  isPremium: boolean;
}

export type VocabTopic =
  | "everyday"
  | "office"
  | "travel"
  | "phrasal_verbs";

export interface VocabChunkEntry {
  id: string;
  slug: string;
  chunk: string;
  ipa: string;
  connectedSpeechNoteVi: string;
  meaningVi: string;
  nuanceVi: string;
  exampleEn: string;
  exampleVi: string;
  exampleBlanked: string;
  audioUrl?: string;
  exampleAudioUrl?: string;
  accent: AccentType;
  difficultyCefr: CefrLevel;
  topic: VocabTopic;
  phenomenonTag: PhenomenonType;
  distractorChunks: string[];
  distractorMeaningsVi: string[];
  relatedClipSlug?: string;
  relatedQuestSlug?: string;
}
