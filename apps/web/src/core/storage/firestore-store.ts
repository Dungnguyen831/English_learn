"use client";

import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  createInitialFsrsCard,
  scheduleFsrsCard,
  type FsrsCard,
  type FsrsRating,
  type GameMode,
  type GameSessionRecord,
  type PhenomenonType,
} from "@english-learn/domain";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import {
  handleFirestoreError,
  OperationType,
  requireDb,
} from "../firebase/firebase";
import { getTodayIsoDate } from "../lib/labels";

export interface UserProgressProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  dailyGoalXp: number;
  dailyXp: number;
  totalXp: number;
  streakCount: number;
  longestStreak: number;
  bestCombo: number;
  lastActiveDate: string;
  updatedAt: string;
}

export function createEmptyDisplayProfile(): UserProgressProfile {
  return {
    uid: "",
    displayName: "Khách",
    photoURL: "",
    dailyGoalXp: 120,
    dailyXp: 0,
    totalXp: 0,
    streakCount: 0,
    longestStreak: 0,
    bestCombo: 0,
    lastActiveDate: getTodayIsoDate(),
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeDisplayName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return (trimmed || "Người học").slice(0, 100);
}

function sanitizePhotoUrl(url: string | null | undefined): string {
  const trimmed = (url ?? "").trim();
  if (
    trimmed.length > 0 &&
    trimmed.length <= 2048 &&
    (trimmed.startsWith("https://") || trimmed.startsWith("http://"))
  ) {
    return trimmed;
  }
  return "";
}

function toFsrsDocId(uid: string, clipId: string): string {
  return `${uid}_${clipId}`;
}

function buildStarterFsrsCards(uid: string): Array<FsrsCard & { ownerId: string }> {
  const now = new Date();
  const past2h = new Date(now.getTime() - 2 * 3_600_000);
  const past1d = new Date(now.getTime() - 86_400_000);
  const starterClips = MOCK_MEDIA_CLIPS.slice(0, 3);

  return starterClips.map((clip, idx) => {
    const feature = clip.transcript.connectedSpeechFeatures[0];
    const docId = toFsrsDocId(uid, clip.id);
    const base = createInitialFsrsCard({
      id: docId,
      userId: uid,
      clipId: clip.id,
      clipSlug: clip.slug,
      targetText: (feature?.writtenForm ?? clip.title).slice(0, 200),
      targetIpa: (feature?.ipaSpoken ?? clip.transcript.fullIpa).slice(0, 200),
      phenomenonTag: feature?.phenomenon ?? clip.tags[0] ?? "reduction",
      contextVi: (feature?.explanationVi ?? clip.transcript.viMeaning).slice(0, 500),
      now: idx === 0 ? past1d : past2h,
    });
    const scheduled = scheduleFsrsCard(
      base,
      idx === 0 ? 1 : 2,
      idx === 0 ? past1d : past2h
    );
    return {
      ...scheduled.card,
      id: docId,
      ownerId: uid,
      userId: uid,
      dueAt: (idx === 0 ? past1d : past2h).toISOString(),
      weaknessScore: idx === 0 ? 84 : idx === 1 ? 68 : 59,
    };
  });
}

export async function ensureUserSeededFirestore(user: User): Promise<void> {
  const db = requireDb();
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, "users", user.uid);
  const today = getTodayIsoDate();
  const nowIso = new Date().toISOString();

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const initialProfile: UserProgressProfile = {
        uid: user.uid,
        displayName: sanitizeDisplayName(user.displayName),
        photoURL: sanitizePhotoUrl(user.photoURL),
        dailyGoalXp: 120,
        dailyXp: 0,
        totalXp: 0,
        streakCount: 1,
        longestStreak: 1,
        bestCombo: 0,
        lastActiveDate: today,
        updatedAt: nowIso,
      };
      await setDoc(userRef, initialProfile);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  try {
    const existingQ = query(
      collection(db, "fsrs_cards"),
      where("ownerId", "==", user.uid),
      limit(1)
    );
    const existingSnap = await getDocs(existingQ);
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const card of buildStarterFsrsCards(user.uid)) {
        const cardRef = doc(db, "fsrs_cards", card.id);
        batch.set(cardRef, card);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "fsrs_cards");
  }
}

export interface RecordGameOutcomeInput {
  mode?: GameMode;
  cardType?: FsrsCard["cardType"];
  clipId: string;
  clipSlug: string;
  clipTitle: string;
  score: number;
  comboAfter: number;
  accuracyPct: number;
  responseMs: number;
  replayCount: number;
  hintUsed: boolean;
  xpEarned: number;
  isPerfect: boolean;
  inferredRating: FsrsRating;
  weakPhenomena: PhenomenonType[];
  targetText: string;
  targetIpa: string;
  phenomenonTag: PhenomenonType;
  contextVi: string;
}

export type RecordScrambleOutcomeInput = Omit<RecordGameOutcomeInput, "mode">;

export async function recordGameOutcomeFirestore(
  user: User,
  input: RecordGameOutcomeInput
): Promise<{ nextCard: FsrsCard; profile: UserProgressProfile }> {
  const db = requireDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const today = getTodayIsoDate();
  const sessionId = `${user.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cardDocId = toFsrsDocId(user.uid, input.clipId);

  const sessionDoc: GameSessionRecord & { ownerId: string } = {
    id: sessionId,
    clientEventId: sessionId,
    ownerId: user.uid,
    userId: user.uid,
    mode: input.mode ?? "subtitle_scramble",
    clipId: input.clipId.slice(0, 80),
    clipSlug: input.clipSlug.slice(0, 120),
    clipTitle: input.clipTitle.slice(0, 200),
    score: Math.max(0, Math.min(100_000, Math.round(input.score))),
    maxCombo: Math.max(0, Math.min(1000, Math.round(input.comboAfter))),
    accuracyPct: Math.max(0, Math.min(100, Math.round(input.accuracyPct))),
    avgResponseMs: Math.max(0, Math.min(600_000, Math.round(input.responseMs))),
    replayCount: Math.max(0, Math.min(500, Math.round(input.replayCount))),
    hintUsed: Boolean(input.hintUsed),
    xpEarned: Math.max(0, Math.min(10_000, Math.round(input.xpEarned))),
    outcome: input.isPerfect ? "win" : "loss",
    inferredRating: input.inferredRating,
    weakPhenomena: input.weakPhenomena.slice(0, 6),
    completedAt: nowIso,
  };

  // 1. Read existing card & profile
  let existingCard: FsrsCard | null = null;
  try {
    const cardSnap = await getDoc(doc(db, "fsrs_cards", cardDocId));
    if (cardSnap.exists()) {
      existingCard = cardSnap.data() as FsrsCard;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `fsrs_cards/${cardDocId}`);
  }

  let currentProfile: UserProgressProfile;
  try {
    const userSnap = await getDoc(doc(db, "users", user.uid));
    if (userSnap.exists()) {
      currentProfile = userSnap.data() as UserProgressProfile;
    } else {
      currentProfile = {
        uid: user.uid,
        displayName: sanitizeDisplayName(user.displayName),
        photoURL: sanitizePhotoUrl(user.photoURL),
        dailyGoalXp: 120,
        dailyXp: 0,
        totalXp: 0,
        streakCount: 1,
        longestStreak: 1,
        bestCombo: 0,
        lastActiveDate: today,
        updatedAt: nowIso,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  // 2. Schedule next FSRS-5 state
  const cardBase =
    existingCard ??
    createInitialFsrsCard({
      id: cardDocId,
      userId: user.uid,
      cardType: input.cardType,
      clipId: input.clipId,
      clipSlug: input.clipSlug,
      targetText: input.targetText.slice(0, 200),
      targetIpa: input.targetIpa.slice(0, 200),
      phenomenonTag: input.phenomenonTag,
      contextVi: input.contextVi.slice(0, 500),
      now,
    });

  const scheduled = scheduleFsrsCard(cardBase, input.inferredRating, now);
  const nextCardDoc: FsrsCard & { ownerId: string } = {
    ...scheduled.card,
    id: cardDocId,
    ownerId: user.uid,
    userId: user.uid,
    targetText: scheduled.card.targetText.slice(0, 200),
    targetIpa: scheduled.card.targetIpa.slice(0, 200),
    contextVi: scheduled.card.contextVi.slice(0, 500),
  };

  const nextDailyXp =
    currentProfile.lastActiveDate === today
      ? currentProfile.dailyXp + sessionDoc.xpEarned
      : sessionDoc.xpEarned;
  const nextStreak =
    currentProfile.lastActiveDate === today
      ? Math.max(1, currentProfile.streakCount)
      : currentProfile.streakCount + 1;

  const updatedProfile: UserProgressProfile = {
    uid: user.uid,
    displayName: sanitizeDisplayName(user.displayName || currentProfile.displayName),
    photoURL: sanitizePhotoUrl(user.photoURL || currentProfile.photoURL),
    dailyGoalXp: currentProfile.dailyGoalXp || 120,
    dailyXp: Math.min(1_000_000, nextDailyXp),
    totalXp: Math.min(10_000_000, currentProfile.totalXp + sessionDoc.xpEarned),
    streakCount: Math.min(100_000, nextStreak),
    longestStreak: Math.min(100_000, Math.max(currentProfile.longestStreak, nextStreak)),
    bestCombo: Math.min(1000, Math.max(currentProfile.bestCombo, sessionDoc.maxCombo)),
    lastActiveDate: today,
    updatedAt: nowIso,
  };

  // 3. Atomic batch commit for session + FSRS card + profile
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "game_sessions", sessionId), sessionDoc);
    batch.set(doc(db, "fsrs_cards", cardDocId), nextCardDoc);
    batch.set(doc(db, "users", user.uid), updatedProfile);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `game_sessions/${sessionId}`);
  }

  return { nextCard: nextCardDoc, profile: updatedProfile };
}

export async function recordScrambleOutcomeFirestore(
  user: User,
  input: RecordScrambleOutcomeInput
): Promise<{ nextCard: FsrsCard; profile: UserProgressProfile }> {
  return recordGameOutcomeFirestore(user, {
    ...input,
    mode: "subtitle_scramble",
  });
}

export async function saveVocabChunkFirestore(
  user: User,
  input: {
    id: string;
    slug: string;
    chunk: string;
    ipa: string;
    phenomenonTag: PhenomenonType;
    meaningVi: string;
  }
): Promise<FsrsCard> {
  const db = requireDb();
  const now = new Date();
  const safeClipId = input.id.slice(0, 80);
  const cardDocId = toFsrsDocId(user.uid, safeClipId);
  const cardRef = doc(db, "fsrs_cards", cardDocId);

  try {
    const existingSnap = await getDoc(cardRef);
    if (existingSnap.exists()) {
      return existingSnap.data() as FsrsCard;
    }

    const base = createInitialFsrsCard({
      id: cardDocId,
      userId: user.uid,
      cardType: "vocab_chunk",
      clipId: safeClipId,
      clipSlug: input.slug.slice(0, 120),
      targetText: input.chunk.slice(0, 200),
      targetIpa: input.ipa.slice(0, 200),
      phenomenonTag: input.phenomenonTag,
      contextVi: input.meaningVi.slice(0, 500),
      now,
    });
    const docPayload: FsrsCard & { ownerId: string } = {
      ...base,
      id: cardDocId,
      ownerId: user.uid,
      userId: user.uid,
      weaknessScore: 55,
      dueAt: now.toISOString(),
    };
    await setDoc(cardRef, docPayload);
    return docPayload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fsrs_cards/${cardDocId}`);
  }
}

export async function removeVocabChunkFirestore(
  user: User,
  clipId: string
): Promise<void> {
  const db = requireDb();
  const safeClipId = clipId.slice(0, 80);
  const cardDocId = toFsrsDocId(user.uid, safeClipId);
  try {
    await deleteDoc(doc(db, "fsrs_cards", cardDocId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fsrs_cards/${cardDocId}`);
  }
}

export async function resetUserProgressFirestore(user: User): Promise<void> {
  const db = requireDb();
  const today = getTodayIsoDate();
  const nowIso = new Date().toISOString();

  try {
    const [sessionsSnap, cardsSnap] = await Promise.all([
      getDocs(query(collection(db, "game_sessions"), where("ownerId", "==", user.uid))),
      getDocs(query(collection(db, "fsrs_cards"), where("ownerId", "==", user.uid))),
    ]);

    for (const d of sessionsSnap.docs) {
      await deleteDoc(d.ref);
    }
    for (const d of cardsSnap.docs) {
      await deleteDoc(d.ref);
    }

    const batch = writeBatch(db);
    const resetProfile: UserProgressProfile = {
      uid: user.uid,
      displayName: sanitizeDisplayName(user.displayName),
      photoURL: sanitizePhotoUrl(user.photoURL),
      dailyGoalXp: 120,
      dailyXp: 0,
      totalXp: 0,
      streakCount: 1,
      longestStreak: 1,
      bestCombo: 0,
      lastActiveDate: today,
      updatedAt: nowIso,
    };
    batch.set(doc(db, "users", user.uid), resetProfile);
    for (const card of buildStarterFsrsCards(user.uid)) {
      batch.set(doc(db, "fsrs_cards", card.id), card);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}`);
  }
}
