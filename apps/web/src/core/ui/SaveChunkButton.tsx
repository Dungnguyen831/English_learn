"use client";

import type { PhenomenonType } from "@english-learn/domain";
import { BookmarkCheck, BookmarkPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { MOCK_VOCAB_CHUNKS } from "@english-learn/db/seed";
import { useFirebase } from "../firebase/FirebaseProvider";
import {
  removeVocabChunkFirestore,
  saveVocabChunkFirestore,
} from "../storage/firestore-store";
import styles from "./SaveChunkButton.module.css";

interface SaveChunkButtonProps {
  chunk: string;
  ipa?: string;
  meaningVi: string;
  phenomenonTag?: PhenomenonType;
  slugHint?: string;
  compact?: boolean;
  label?: string;
}

function normalizeChunk(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘'.,!?;:"()—–-]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toSafeSlug(text: string): string {
  const cleaned = normalizeChunk(text).replace(/\s+/g, "-").slice(0, 60);
  return cleaned || "saved-chunk";
}

export function SaveChunkButton({
  chunk,
  ipa = "",
  meaningVi,
  phenomenonTag = "linking",
  slugHint,
  compact = false,
  label,
}: SaveChunkButtonProps) {
  const { user, fsrsCards, signInWithGoogle } = useFirebase();
  const [pending, setPending] = useState(false);

  const resolved = useMemo(() => {
    const norm = normalizeChunk(chunk);
    const catalogMatch = MOCK_VOCAB_CHUNKS.find(
      (entry) =>
        normalizeChunk(entry.chunk) === norm ||
        norm.includes(normalizeChunk(entry.chunk)) ||
        normalizeChunk(entry.chunk).includes(norm)
    );
    if (catalogMatch) {
      return {
        id: catalogMatch.id,
        slug: catalogMatch.slug,
        chunk: catalogMatch.chunk,
        ipa: catalogMatch.ipa,
        phenomenonTag: catalogMatch.phenomenonTag,
        meaningVi: catalogMatch.meaningVi,
      };
    }
    const slug = toSafeSlug(slugHint || chunk);
    return {
      id: `chunk-${slug}`.slice(0, 72),
      slug: slug.slice(0, 100),
      chunk: chunk.trim().slice(0, 180),
      ipa: ipa.trim().slice(0, 180),
      phenomenonTag,
      meaningVi: meaningVi.trim().slice(0, 450),
    };
  }, [chunk, ipa, meaningVi, phenomenonTag, slugHint]);

  const isSaved = useMemo(
    () =>
      Boolean(user) &&
      fsrsCards.some(
        (c) =>
          c.clipId === resolved.id ||
          (c.cardType === "vocab_chunk" &&
            normalizeChunk(c.targetText) === normalizeChunk(resolved.chunk))
      ),
    [fsrsCards, resolved.chunk, resolved.id, user]
  );

  const handleToggle = async () => {
    if (pending) return;
    setPending(true);
    try {
      const activeUser = user ?? (await signInWithGoogle());
      if (!activeUser) return;
      if (isSaved) {
        await removeVocabChunkFirestore(activeUser, resolved.id);
      } else {
        await saveVocabChunkFirestore(activeUser, resolved);
      }
    } catch (err) {
      console.error("Failed to toggle vocab bookmark:", err);
    } finally {
      setPending(false);
    }
  };

  const buttonText = isSaved
    ? "Đã lưu Sổ từ"
    : (label ?? "Lưu vào Sổ từ");

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      disabled={pending}
      aria-pressed={isSaved}
      className={`${styles.btn} ${isSaved ? styles.saved : ""} ${
        compact ? styles.compact : ""
      }`.trim()}
    >
      {isSaved ? (
        <BookmarkCheck size={compact ? 13 : 14} aria-hidden="true" />
      ) : (
        <BookmarkPlus size={compact ? 13 : 14} aria-hidden="true" />
      )}
      <span>{pending ? "Đang lưu…" : buttonText}</span>
    </button>
  );
}
