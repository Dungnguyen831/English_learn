"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { sortDueBossCards, type MediaClip } from "@english-learn/domain";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import { useFirebase } from "@/core/firebase/FirebaseProvider";
import { SniperStage } from "@/features/connected-speech-sniper/SniperStage";

function SniperSessionContent() {
  const searchParams = useSearchParams();
  const isBoss = searchParams.get("source") === "boss";
  const { user, dataLoaded, fsrsCards } = useFirebase();

  const clips = useMemo<MediaClip[] | null>(() => {
    if (!isBoss) {
      return MOCK_MEDIA_CLIPS.slice(0, 5);
    }
    if (user && !dataLoaded) {
      return null;
    }
    const sortedDue = sortDueBossCards(fsrsCards, new Date(), true);
    const bySlug = new Map(MOCK_MEDIA_CLIPS.map((c) => [c.slug, c]));
    const selected = sortedDue
      .map((card) => bySlug.get(card.clipSlug))
      .filter((c): c is MediaClip => Boolean(c))
      .slice(0, 5);
    return selected.length > 0 ? selected : MOCK_MEDIA_CLIPS.slice(0, 3);
  }, [dataLoaded, fsrsCards, isBoss, user]);

  if (!clips) {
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
        Đang chuẩn bị phiên Sniper…
      </div>
    );
  }

  return (
    <SniperStage
      clips={clips}
      sessionLabel={isBoss ? "Boss Sniper" : "Sniper 5 câu"}
      isBossMode={isBoss}
    />
  );
}

export default function SniperSessionPage() {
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
      <SniperSessionContent />
    </Suspense>
  );
}
