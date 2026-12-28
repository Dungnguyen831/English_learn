"use client";

import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { FsrsCard, GameSessionRecord } from "@english-learn/domain";
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from "./firebase";
import {
  createEmptyDisplayProfile,
  ensureUserSeededFirestore,
  type UserProgressProfile,
} from "../storage/firestore-store";

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  dataLoaded: boolean;
  profile: UserProgressProfile;
  sessions: GameSessionRecord[];
  fsrsCards: FsrsCard[];
  authError: string | null;
  externalSignInUrl: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

const EMBEDDED_OR_POPUP_ERRORS = new Set([
  "auth/popup-blocked",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/unauthorized-domain",
]);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [profile, setProfile] = useState<UserProgressProfile>(() =>
    createEmptyDisplayProfile()
  );
  const [sessions, setSessions] = useState<GameSessionRecord[]>([]);
  const [fsrsCards, setFsrsCards] = useState<FsrsCard[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [externalSignInUrl, setExternalSignInUrl] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Normalize 127.0.0.1 to localhost on load so Firebase Auth matches authorized domain
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.hostname === "127.0.0.1") {
      url.hostname = "localhost";
      window.location.replace(url.toString());
    }
  }, []);

  // Gate all Firestore listeners strictly inside onAuthStateChanged
  useEffect(() => {
    if (!auth || !db) {
      setAuthReady(true);
      setDataLoaded(true);
      return;
    }

    const activeAuth = auth;
    const activeDb = db;
    let unsubProfile: Unsubscribe | null = null;
    let unsubSessions: Unsubscribe | null = null;
    let unsubCards: Unsubscribe | null = null;

    const cleanupDataListeners = () => {
      unsubProfile?.();
      unsubSessions?.();
      unsubCards?.();
      unsubProfile = null;
      unsubSessions = null;
      unsubCards = null;
    };

    const unsubAuth = onAuthStateChanged(activeAuth, (nextUser) => {
      cleanupDataListeners();
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setProfile(createEmptyDisplayProfile());
        setSessions([]);
        setFsrsCards([]);
        setDataLoaded(true);
        return;
      }

      setAuthError(null);
      setExternalSignInUrl(null);
      setDataLoaded(false);

      void ensureUserSeededFirestore(nextUser).catch((err) => {
        console.error("Failed to seed initial user data:", err);
      });

      let gotProfile = false;
      let gotSessions = false;
      let gotCards = false;
      const markReady = () => {
        if (gotProfile && gotSessions && gotCards) {
          setDataLoaded(true);
        }
      };

      const userPath = `users/${nextUser.uid}`;
      unsubProfile = onSnapshot(
        doc(activeDb, "users", nextUser.uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProgressProfile);
          }
          gotProfile = true;
          markReady();
        },
        (err) => {
          gotProfile = true;
          markReady();
          handleFirestoreError(err, OperationType.GET, userPath);
        }
      );

      unsubSessions = onSnapshot(
        query(
          collection(activeDb, "game_sessions"),
          where("ownerId", "==", nextUser.uid)
        ),
        (snap) => {
          const rows = snap.docs
            .map((d) => d.data() as GameSessionRecord)
            .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
          setSessions(rows);
          gotSessions = true;
          markReady();
        },
        (err) => {
          gotSessions = true;
          markReady();
          handleFirestoreError(err, OperationType.LIST, "game_sessions");
        }
      );

      unsubCards = onSnapshot(
        query(
          collection(activeDb, "fsrs_cards"),
          where("ownerId", "==", nextUser.uid)
        ),
        (snap) => {
          setFsrsCards(snap.docs.map((d) => d.data() as FsrsCard));
          gotCards = true;
          markReady();
        },
        (err) => {
          gotCards = true;
          markReady();
          handleFirestoreError(err, OperationType.LIST, "fsrs_cards");
        }
      );
    });

    return () => {
      cleanupDataListeners();
      unsubAuth();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    if (typeof window === "undefined") return null;

    if (!auth) {
      setAuthError("Chưa cấu hình biến môi trường đăng nhập cho ứng dụng.");
      return null;
    }

    const standaloneUrl = new URL(window.location.href);
    if (standaloneUrl.hostname === "127.0.0.1") {
      standaloneUrl.hostname = "localhost";
      window.location.replace(standaloneUrl.toString());
      return null;
    }

    if (window.self !== window.top) {
      setExternalSignInUrl(standaloneUrl.toString());
      setAuthError("Trình xem nhúng không hỗ trợ cửa sổ đăng nhập Google.");
      return null;
    }

    setSigningIn(true);
    setAuthError(null);
    setExternalSignInUrl(null);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      return cred.user;
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code ?? "")
          : "";
      if (EMBEDDED_OR_POPUP_ERRORS.has(code)) {
        setExternalSignInUrl(standaloneUrl.toString());
        setAuthError(
          code === "auth/unauthorized-domain"
            ? "Tên miền đang đồng bộ quyền đăng nhập (chờ tối đa 60 giây rồi tải lại)."
            : "Cửa sổ đăng nhập Google bị chặn hoặc đã đóng."
        );
      } else {
        setAuthError("Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.");
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (!auth) return;
    await signOut(auth);
  }, []);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      dataLoaded,
      profile,
      sessions,
      fsrsCards,
      authError,
      externalSignInUrl,
      signingIn,
      signInWithGoogle,
      signOutUser,
    }),
    [
      user,
      authReady,
      dataLoaded,
      profile,
      sessions,
      fsrsCards,
      authError,
      externalSignInUrl,
      signingIn,
      signInWithGoogle,
      signOutUser,
    ]
  );

  return (
    <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error("useFirebase must be used inside FirebaseProvider");
  }
  return ctx;
}
