"use client";

import { useMemo } from "react";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import { ShadowingStage } from "@/features/shadowing-rhythm/ShadowingStage";

export default function ShadowingSessionPage() {
  const clips = useMemo(() => MOCK_MEDIA_CLIPS.slice(0, 5), []);
  return <ShadowingStage clips={clips} sessionLabel="Shadowing 5 câu" />;
}
