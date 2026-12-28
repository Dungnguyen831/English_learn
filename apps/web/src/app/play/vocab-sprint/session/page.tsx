"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import {
  selectVocabSprintSession,
  type VocabDrillTier,
  type VocabTopic,
} from "@english-learn/domain";
import { MOCK_VOCAB_CHUNKS } from "@english-learn/db/seed";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { VocabSprintStage } from "@/features/vocab/VocabSprintStage";

function VocabSessionContent() {
  const searchParams = useSearchParams();
  const topicParam = searchParams.get("topic") ?? (searchParams.get("source") === "boss" ? "BOSS" : "ALL");
  const tierParam = (searchParams.get("tier") ?? "auto") as VocabDrillTier | "auto";
  const slugParam = searchParams.get("slug") ?? undefined;
  const { user, dataLoaded, fsrsCards } = useFirebase();

  const entries = useMemo(() => {
    if (user && !dataLoaded) return null;
    const validTopics = new Set(["ALL", "SAVED", "BOSS", "everyday", "office", "travel", "phrasal_verbs"]);
    const topic = (validTopics.has(topicParam) ? topicParam : "ALL") as
      | VocabTopic
      | "ALL"
      | "SAVED"
      | "BOSS";
    return selectVocabSprintSession(MOCK_VOCAB_CHUNKS, fsrsCards, {
      topic,
      count: 8,
      slug: slugParam,
    });
  }, [dataLoaded, fsrsCards, slugParam, topicParam, user]);

  if (!entries) {
    return (
      <div
        style={{
          minBlockSize: "100dvh",
          display: "grid",
          placeItems: "center",
          color: "var(--text-secondary)",
          fontSize: 14,
        }}
      >
        Đang chuẩn bị phiên Vocab Sprint…
      </div>
    );
  }

  return (
    <VocabSprintStage
      entries={entries}
      forcedTier={tierParam}
      fsrsCards={fsrsCards}
      sessionLabel={topicParam === "BOSS" ? "Boss Từ vựng" : "Vocab Sprint"}
    />
  );
}

export default function VocabSprintSessionPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minBlockSize: "100dvh",
            display: "grid",
            placeItems: "center",
            color: "var(--text-secondary)",
          }}
        >
          Đang tải…
        </div>
      }
    >
      <VocabSessionContent />
    </Suspense>
  );
}
