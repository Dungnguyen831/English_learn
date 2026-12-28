import { notFound } from "next/navigation";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import { ShadowingStage } from "@/features/shadowing-rhythm/ShadowingStage";

export function generateStaticParams() {
  return MOCK_MEDIA_CLIPS.map((clip) => ({ slug: clip.slug }));
}

export default async function SingleClipShadowingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const clip = MOCK_MEDIA_CLIPS.find((c) => c.slug === slug);
  if (!clip) notFound();

  return <ShadowingStage clips={[clip]} sessionLabel="Shadowing lẻ" />;
}
