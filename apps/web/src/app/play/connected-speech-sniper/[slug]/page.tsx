import { notFound } from "next/navigation";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";
import { SniperStage } from "@/features/connected-speech-sniper/SniperStage";

export function generateStaticParams() {
  return MOCK_MEDIA_CLIPS.map((clip) => ({ slug: clip.slug }));
}

export default async function SingleClipSniperPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const clip = MOCK_MEDIA_CLIPS.find((c) => c.slug === slug);
  if (!clip) notFound();

  return <SniperStage clips={[clip]} sessionLabel="Sniper lẻ" />;
}
