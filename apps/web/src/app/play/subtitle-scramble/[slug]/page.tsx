import { notFound } from "next/navigation";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import { ScrambleStage } from "@/features/subtitle-scramble/ScrambleStage";

export function generateStaticParams() {
  return MOCK_MEDIA_CLIPS.map((clip) => ({ slug: clip.slug }));
}

export default async function SingleClipScramblePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const clip = MOCK_MEDIA_CLIPS.find((c) => c.slug === slug);
  if (!clip) notFound();

  return <ScrambleStage clips={[clip]} sessionLabel="Luyện lẻ" />;
}
