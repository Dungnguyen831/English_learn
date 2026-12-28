import { notFound } from "next/navigation";
import { MOCK_NPC_QUESTS } from "@english-learn/db/seed";
import { NpcQuestStage } from "@/features/npc-survival/NpcQuestStage";

export function generateStaticParams() {
  return MOCK_NPC_QUESTS.map((quest) => ({ slug: quest.slug }));
}

export default async function SingleNpcQuestPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const quest = MOCK_NPC_QUESTS.find((q) => q.slug === slug);
  if (!quest) notFound();

  return <NpcQuestStage quest={quest} />;
}
