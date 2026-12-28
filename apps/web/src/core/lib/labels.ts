import type {
  GameMode,
  PhenomenonType,
  VocabDrillTier,
  VocabTopic,
} from "@english-learn/domain";

export const GAME_MODE_LABELS: Record<
  GameMode,
  { label: string; short: string; routeSlug: string }
> = {
  subtitle_scramble: {
    label: "Subtitle Scramble",
    short: "Scramble",
    routeSlug: "subtitle-scramble",
  },
  connected_speech_sniper: {
    label: "Connected Speech Sniper",
    short: "Sniper",
    routeSlug: "connected-speech-sniper",
  },
  shadowing_rhythm: {
    label: "Shadowing Rhythm",
    short: "Shadowing",
    routeSlug: "shadowing-rhythm",
  },
  npc_survival: {
    label: "NPC Survival Quest",
    short: "NPC Quest",
    routeSlug: "npc-survival",
  },
  boss_fight: {
    label: "Boss Fight",
    short: "Boss",
    routeSlug: "boss-fight",
  },
  vocab_sprint: {
    label: "Vocab Sprint",
    short: "Từ vựng",
    routeSlug: "vocab-sprint",
  },
};

export const VOCAB_TOPIC_LABELS: Record<
  VocabTopic,
  { label: string; short: string }
> = {
  everyday: { label: "Đời sống & Phim", short: "Đời sống" },
  office: { label: "Công sở & Họp", short: "Công sở" },
  travel: { label: "Du lịch & Sân bay", short: "Du lịch" },
  phrasal_verbs: { label: "Phrasal Verbs", short: "Phrasal Verbs" },
};

export const VOCAB_TIER_LABELS: Record<
  VocabDrillTier,
  { label: string; short: string; desc: string }
> = {
  audio_blitz: {
    label: "Cấp 1 · Nghe bắt nghĩa",
    short: "Nghe nghĩa",
    desc: "Nghe câu ví dụ và chọn đúng nghĩa tiếng Việt",
  },
  context_cloze: {
    label: "Cấp 2 · Điền ngữ cảnh",
    short: "Ngữ cảnh",
    desc: "Chọn đúng cụm giao tiếp để lắp vào câu",
  },
  active_recall: {
    label: "Cấp 3 · Bật miệng chủ động",
    short: "Bật miệng",
    desc: "Nói bằng Micro hoặc gõ cụm từ theo gợi ý tiếng Việt",
  },
};

export const PHENOMENON_LABELS: Record<PhenomenonType, { label: string; short: string; tip: string }> = {
  flap_t: {
    label: "Flap-T (/ɾ/)",
    short: "Flap-T",
    tip: "Âm /t/ kẹp giữa 2 nguyên âm đọc lướt nhẹ như 'đ'.",
  },
  reduction: {
    label: "Giảm âm (Reduction)",
    short: "Giảm âm",
    tip: "Từ chức năng (are, you, to, of) rút về âm schwa /ə/ cực ngắn.",
  },
  linking: {
    label: "Nối âm (Linking)",
    short: "Nối âm",
    tip: "Phụ âm cuối dính liền sang nguyên âm đầu từ kế tiếp.",
  },
  elision: {
    label: "Nuốt âm (Elision)",
    short: "Nuốt âm",
    tip: "Phụ âm yếu (/t/, /d/, /v/) rơi mất khi đứng giữa các phụ âm.",
  },
  assimilation: {
    label: "Đồng hóa (Assimilation)",
    short: "Đồng hóa",
    tip: "/d/ + /j/ -> /dʒ/ (did you -> didja).",
  },
  contraction: {
    label: "Rút gọn (Contraction)",
    short: "Rút gọn",
    tip: "Gộp cụm từ phụ (would've, gonna, wanna) thành 1 nhịp.",
  },
};

export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = safe / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${secs < 10 ? "0" : ""}${secs.toFixed(1)}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}
