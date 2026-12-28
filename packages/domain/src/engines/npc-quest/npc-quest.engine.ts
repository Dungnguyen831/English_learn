import type {
  FsrsRating,
  NpcQuestDefinition,
  PhenomenonType,
} from "../../entities/types";

export type NpcMood =
  | "skeptical"
  | "neutral"
  | "warming"
  | "convinced"
  | "rejected";

export type NpcToneStatus =
  | "polite_effective"
  | "neutral"
  | "weak_vague"
  | "rude";

export interface NpcTurnFeedback {
  progressDelta: number;
  matchedExpressions: string[];
  toneStatus: NpcToneStatus;
  nativeRewrite: string;
  coachingTipVi: string;
}

export interface NpcDialogueMessage {
  id: string;
  role: "npc" | "player";
  text: string;
  audioUrl?: string;
  turnNumber: number;
  feedback?: NpcTurnFeedback;
}

export interface NpcTurnEvaluationInput {
  npcReplyText: string;
  progressDelta: number;
  toneStatus: NpcToneStatus;
  nativeRewrite: string;
  coachingTipVi: string;
  forceFail?: boolean;
  audioUrl?: string;
}

export interface NpcQuestSummary {
  outcome: "win" | "loss";
  totalScore: number;
  xpDelta: number;
  turnsUsed: number;
  maxTurns: number;
  persuasionPct: number;
  expressionsHitCount: number;
  expressionsTotal: number;
  inferredFsrsRating: FsrsRating;
  weakPhenomena: PhenomenonType[];
  nativeRewrites: Array<{
    turnNumber: number;
    original: string;
    native: string;
    tipVi: string;
  }>;
}

export interface NpcQuestState {
  quest: NpcQuestDefinition;
  turnsUsed: number;
  maxTurns: number;
  persuasionPct: number;
  npcMood: NpcMood;
  usedExpressions: string[];
  rudeWarnings: number;
  messages: NpcDialogueMessage[];
  status: "active" | "won" | "lost";
  failReasonVi: string | null;
  summary: NpcQuestSummary | null;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "am",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "my",
  "your",
  "i",
  "me",
  "you",
  "it",
  "a",
  "bit",
]);

const RUDE_PATTERNS = [
  /\bshut up\b/i,
  /\bstupid\b/i,
  /\bidiot\b/i,
  /\buseless\b/i,
  /\bdon'?t care\b/i,
  /\bwhatever\b/i,
  /\bfuck/i,
  /\bshit\b/i,
  /\basshole\b/i,
  /\bdumb\b/i,
  /\bterrible service\b/i,
];

const POLITE_PATTERNS = [
  /\bplease\b/i,
  /\bcould you\b/i,
  /\bwould you\b/i,
  /\bmind\b/i,
  /\bsorry\b/i,
  /\bexcuse me\b/i,
  /\bappreciate\b/i,
  /\bthank/i,
  /\bany way\b/i,
  /\bunderstand\b/i,
  /\bhonest\b/i,
  /\bupfront\b/i,
  /\bhappily\b/i,
  /\bwondering if\b/i,
];

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"()—–-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getContentTokens(raw: string): string[] {
  return normalizeText(raw)
    .split(" ")
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w));
}

export function deriveNpcMood(
  persuasionPct: number,
  status: "active" | "won" | "lost"
): NpcMood {
  if (status === "won") return "convinced";
  if (status === "lost") return "rejected";
  if (persuasionPct >= 62) return "warming";
  if (persuasionPct >= 35) return "neutral";
  return "skeptical";
}

export function createNpcQuestState(quest: NpcQuestDefinition): NpcQuestState {
  return {
    quest,
    turnsUsed: 0,
    maxTurns: quest.maxTurns,
    persuasionPct: 15,
    npcMood: "skeptical",
    usedExpressions: [],
    rudeWarnings: 0,
    messages: [
      {
        id: `npc-open-${quest.id}`,
        role: "npc",
        text: quest.openingLine,
        audioUrl: quest.openingAudioUrl,
        turnNumber: 0,
      },
    ],
    status: "active",
    failReasonVi: null,
    summary: null,
  };
}

export function detectUsedExpressions(
  text: string,
  targetExpressions: string[]
): string[] {
  const norm = normalizeText(text);
  if (!norm) return [];
  const words = new Set(norm.split(" "));

  return targetExpressions.filter((expr) => {
    const normExpr = normalizeText(expr);
    if (!normExpr) return false;
    if (norm.includes(normExpr)) return true;

    const contentTokens = getContentTokens(expr);
    if (contentTokens.length === 0) return false;

    let hits = 0;
    for (const token of contentTokens) {
      if (words.has(token)) {
        hits++;
      } else if (token.length >= 4) {
        for (const w of words) {
          if (w.startsWith(token.slice(0, 4)) || token.startsWith(w.slice(0, 4))) {
            hits++;
            break;
          }
        }
      }
    }

    return hits / contentTokens.length >= 0.7;
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function buildAirportReply(
  lower: string,
  wordCount: number,
  isPolite: boolean,
  matchedExprs: string[],
  projected: number,
  nextTurn: number,
  maxTurns: number
): { reply: string; rewrite: string; tipVi: string } {
  const hasReason =
    /miss|connect|delay|late|cancel|previous|traffic|weather|gate/.test(lower);
  const hasFlightAsk =
    /8\s*:?\s*15|eight fifteen|tonight|evening|next flight|rebook|move|switch|standby|seat/.test(
      lower
    );
  const hasFeeAsk =
    /fee|waive|charge|free|extra|no cost|without paying|pay/.test(lower);

  if (projected >= 85) {
    return {
      reply:
        "Alright, I can see it wasn't your fault. I'll waive the change fee and put you straight on the 8:15 tonight — here's your new boarding pass.",
      rewrite:
        "I really appreciate it — I missed my connection because of a delay. Is there any way you could put me on the 8:15 standby list without a fee?",
      tipVi:
        "Xuất sắc! Bạn đã nêu lý do rõ ràng, giữ giọng lịch sự và chốt đúng yêu cầu thực tế nên nhân viên đồng ý ngay.",
    };
  }

  if (nextTurn >= maxTurns) {
    return {
      reply:
        "I'm really sorry, but boarding is closed now and I still don't have enough details to waive the change fee. You'll need to speak with the service desk downstairs.",
      rewrite:
        "Sorry to rush you — I missed my connection from the last flight. Could you possibly move me to the 8:15 tonight and waive the fee?",
      tipVi:
        "Hết lượt! Lần sau hãy gộp ngay 3 ý: (1) lý do trễ chuyến, (2) xin chuyến 8:15 / standby list, (3) đề nghị miễn phí đổi vé.",
    };
  }

  if (wordCount < 4) {
    return {
      reply:
        "I need a bit more to go on — why did you miss your flight, and which one are you hoping to catch tonight?",
      rewrite:
        "I just missed my connection from a delayed flight. Is there any way you could get me onto the 8:15 tonight?",
      tipVi:
        "Câu trả lời hơi ngắn. Hãy nói trọn câu gồm lý do + đề nghị cụ thể để tăng thanh thuyết phục nhanh hơn.",
    };
  }

  if (hasReason && !hasFlightAsk) {
    return {
      reply:
        "Got it, those tight connections are rough. Are you asking to get on the 8:15 tonight, or go on the standby list?",
      rewrite:
        "I missed my connection due to a late arrival. Is there any way you could get me on the 8:15 or put me on the standby list?",
      tipVi:
        "Bạn đã nêu lý do tốt rồi! Lượt tiếp theo hãy chốt rõ chuyến 8:15 và nhắc cụm 'standby list' hoặc miễn phí đổi vé.",
    };
  }

  if (hasFlightAsk && !hasReason) {
    return {
      reply:
        "The 8:15 is almost full and usually has a change fee. Tell me what happened with your original flight so I know if I can waive it.",
      rewrite:
        "Since I missed my connection because of the airline delay, is there any way you could waive the fee for the 8:15 tonight?",
      tipVi:
        "Khách hàng có yêu cầu rõ rồi, giờ cần thêm lý do ('missed my connection' / 'delayed flight') để NPC miễn phí đổi vé.",
    };
  }

  if (hasReason && hasFlightAsk && !hasFeeAsk) {
    return {
      reply:
        "I can look at the 8:15 standby list for you. Were you hoping to avoid the change fee since it was a delayed connection?",
      rewrite:
        "Is there any way you could waive the change fee since I missed my connection? I'd be happy to take the standby list for 8:15.",
      tipVi:
        "Rất sát đích! Nhắc thêm việc miễn phí đổi vé (waive the fee) với giọng lịch sự là thắng ngay.",
    };
  }

  return {
    reply: isPolite
      ? "Okay, I'm listening — walk me through why you missed your original gate and what flight works best for you."
      : "Listen, I have a long line behind you. Please clearly explain the issue and how you'd like me to help.",
    rewrite:
      matchedExprs.length > 0
        ? "Thanks for hearing me out — I missed my connection. Is there any way you could put me on the 8:15 tonight?"
        : "Excuse me, I missed my connection. Is there any way you could move me to the 8:15 flight on the standby list?",
    tipVi:
      "Thử mở câu bằng lời xin lỗi nhẹ rồi dùng cụm mục tiêu 'missed my connection' hoặc 'is there any way you could...'.",
  };
}

function buildCoffeeReply(
  lower: string,
  wordCount: number,
  matchedExprs: string[],
  projected: number,
  nextTurn: number,
  maxTurns: number
): { reply: string; rewrite: string; tipVi: string } {
  const hasOat = /\boat\b|oatmilk|dairy|almond|soy|whole milk/.test(lower);
  const hasIce = /\bless ice\b|\blight ice\b|\bno ice\b|ice/.test(lower);
  const hasRush = /\btrain\b|\brush\b|\bhurry\b|\blate\b|quick|catch/.test(lower);

  if (projected >= 85) {
    return {
      reply:
        "Oh my bad, totally missed that! Let me remake that oat milk latte with light ice right now — you'll make your train with time to spare.",
      rewrite:
        "Hey, sorry to bother you — I actually asked for oat milk with light ice. Would you mind remaking it real quick? I'm in a bit of a rush for my train.",
      tipVi:
        "Quá chuẩn! Giọng điệu tự nhiên, lịch sự và nói rõ sữa yến mạch + ít đá + đang gấp giờ tàu.",
    };
  }

  if (nextTurn >= maxTurns) {
    return {
      reply:
        "Ah, I'm so sorry — the morning queue just piled up and I still wasn't totally sure what milk or ice level you wanted. Let me hand you a refund voucher instead.",
      rewrite:
        "I actually asked for oat milk and light ice — mind remaking it real quick? I'm in a bit of a rush to catch my train.",
      tipVi:
        "Hết lượt! Lần sau nhớ nói đủ 2 chi tiết quan trọng: 'oat milk' (sữa yến mạch) và 'light ice' (ít đá).",
    };
  }

  if (wordCount < 4) {
    return {
      reply:
        "Oh no, what did I get wrong on the drink? Just tell me the milk and ice you wanted.",
      rewrite:
        "I actually asked for oat milk with light ice — would you mind remaking it real quick?",
      tipVi:
        "Hãy nói chi tiết món bạn gọi ('oat milk', 'light ice') thay vì chỉ bảo làm sai.",
    };
  }

  if (hasOat && !hasIce) {
    return {
      reply:
        "Got it, oat milk — got that! Was the ice level okay, or did you want less ice too?",
      rewrite:
        "Thanks so much! I actually asked for oat milk with light ice — I'm in a bit of a rush for my train.",
      tipVi:
        "Đã rõ sữa yến mạch! Bổ sung thêm yêu cầu 'light ice' (ít đá) và 'in a bit of a rush' là xong.",
    };
  }

  if (!hasOat && hasIce) {
    return {
      reply:
        "Oh sure, I can do light ice! And should I keep regular milk or switch it to something else?",
      rewrite:
        "I actually asked for oat milk and light ice. Mind remaking it real quick?",
      tipVi:
        "Đã rõ phần ít đá! Đừng quên nhắc đổi sang sữa yến mạch ('oat milk').",
    };
  }

  if (hasOat && hasIce && !hasRush) {
    return {
      reply:
        "Oat milk, light ice — totally my mistake! Are you in a hurry or okay waiting a couple minutes?",
      rewrite:
        "Mind remaking it real quick? I'm in a bit of a rush to catch my train.",
      tipVi:
        "Chỉ thiếu một câu khéo báo bạn đang gấp giờ tàu ('in a bit of a rush') là barista ưu tiên làm ngay!",
    };
  }

  return {
    reply:
      matchedExprs.length > 0
        ? "Oh sorry about that! Just double-checking — oat milk and light ice, right?"
        : "I hear you — tell me exactly how you ordered it so I can fix it straight away.",
    rewrite:
      "I actually asked for an iced oat latte with light ice. Mind remaking it real quick? I'm in a bit of a rush.",
    tipVi:
      "Dùng cụm 'I actually asked for...' nghe mềm mỏng và tự nhiên hơn hẳn 'You made it wrong'.",
  };
}

function buildDeadlineReply(
  lower: string,
  wordCount: number,
  matchedExprs: string[],
  projected: number,
  nextTurn: number,
  maxTurns: number
): { reply: string; rewrite: string; tipVi: string } {
  const hasNewTime =
    /24\s*h|tomorrow|afternoon|thursday|friday|next day|one day|morning|pm|am|hour|day/.test(
      lower
    );
  const hasPreview =
    /preview|core|prototype|video|walk|recording|draft|scope|mvp|send|show|share|loom|staging/.test(
      lower
    );
  const hasQuality =
    /quality|bug|polish|test|stable|cut corner|rush|reliable|break|solid|ready/.test(
      lower
    );

  if (projected >= 85) {
    return {
      reply:
        "Appreciate the honesty — I'd rather not cut corners before the board sees it. Send me the core preview today so I can walk through it, and we'll lock the full demo 24 hours later.",
      rewrite:
        "To be completely upfront, we need 24 extra hours so we don't cut corners on stability. I can send a core preview today and walk you through it first.",
      tipVi:
        "Rất chuyên nghiệp! Bạn nói thẳng vấn đề, cam kết mốc thời gian mới rõ ràng và đưa giải pháp preview để giữ niềm tin.",
    };
  }

  if (nextTurn >= maxTurns) {
    return {
      reply:
        "I can't walk into my board sync with vague promises. Without a firm new slot and a preview build in hand, we'll have to stick to tomorrow's original demo.",
      rewrite:
        "To be completely upfront, I'd like to push the full demo by 24 hours rather than cut corners. I'll send the core scope today and walk you through it.",
      tipVi:
        "Hết lượt! Khi đàm phán deadline với khách hàng C1, luôn phải có: (1) lý do chất lượng, (2) mốc giờ mới cụ thể, (3) bản preview giảm rủi ro.",
    };
  }

  if (wordCount < 5) {
    return {
      reply:
        "Be straight with me — are you asking for a delay, and if so, what do I get to see before the board sync?",
      rewrite:
        "To be completely upfront, we need an extra 24 hours for the full demo so we don't cut corners.",
      tipVi:
        "Đừng trả lời quá ngắn. Khách hàng cấp Product Lead cần sự thẳng thắn và giải pháp rõ ràng ngay.",
    };
  }

  if (hasNewTime && !hasPreview) {
    return {
      reply:
        "Pushing it 24 hours is tight for my stakeholders. Can you send me a stripped-down preview or walk me through the core flow earlier?",
      rewrite:
        "If we move the full demo by 24 hours, I can send a core preview today and walk you through the key flows ahead of your board sync.",
      tipVi:
        "Đã chốt mốc thời gian mới! Giờ hãy đề xuất gửi 'core preview' hoặc 'walk you through' luồng chính để khách yên tâm.",
    };
  }

  if (!hasNewTime && hasPreview) {
    return {
      reply:
        "A core preview helps, yes. Give me an exact commitment though — when do we hold the full demo?",
      rewrite:
        "To be completely upfront, could we lock the full demo 24 hours later? I'll share the core preview today so you're covered.",
      tipVi:
        "Đề xuất preview rất hay, nhớ chốt thêm mốc thời gian cụ thể ('24 hours later' / 'tomorrow afternoon').",
    };
  }

  if (hasNewTime && hasPreview && !hasQuality) {
    return {
      reply:
        "Fair plan — just tell me plainly why you need those extra 24 hours. Are we fixing stability so we don't cut corners?",
      rewrite:
        "I don't want to cut corners on reliability before your board sees it — that's why pushing 24 hours while sending a preview today makes the most sense.",
      tipVi:
        "Rất gần thắng lợi! Nhấn mạnh yếu tố chất lượng ('don't cut corners') để khách thấy bạn bảo vệ uy tín cho họ.",
    };
  }

  return {
    reply:
      matchedExprs.length > 0
        ? "Right, I appreciate the transparency. Now nail down the exact new time and what core preview I'll have before then."
        : "I'm pressed for time — cut to the chase. Do we have the demo tomorrow, or what's your concrete alternative?",
    rewrite:
      "To be completely upfront, pushing by 24 hours lets us avoid cutting corners. Meanwhile, I can walk you through the core preview today.",
    tipVi:
      "Thử mở đầu bằng 'To be completely upfront...' và kèm ngay mốc dời + bản preview cốt lõi.",
  };
}

export function analyzePlayerTurnRuleBased(
  state: NpcQuestState,
  playerText: string
): NpcTurnEvaluationInput {
  const trimmed = playerText.trim();
  const lower = trimmed.toLowerCase();
  const wordCount = normalizeText(trimmed).split(" ").filter(Boolean).length;
  const nextTurn = state.turnsUsed + 1;

  const isRude = RUDE_PATTERNS.some((re) => re.test(trimmed));
  if (isRude) {
    const willFail = state.rudeWarnings >= 1;
    return {
      npcReplyText: willFail
        ? "That's completely uncalled for. I can't assist you if you're going to speak to me like that — please step aside."
        : "Whoa, please watch your tone — I'm trying to help you here. Take a breath and tell me calmly what you need.",
      progressDelta: -25,
      toneStatus: "rude",
      nativeRewrite:
        "I understand you're busy, and I really apologize for the trouble. Could we figure out a quick solution together?",
      coachingTipVi: willFail
        ? "Nhiệm vụ thất bại do lặp lại giọng điệu thiếu lịch sự khiến NPC từ chối hỗ trợ."
        : "Cảnh báo! Giọng điệu gay gắt làm giảm mạnh thanh thuyết phục (-25%). Lần tới NPC sẽ từ chối hẳn.",
      forceFail: willFail,
    };
  }

  const isPolite = POLITE_PATTERNS.some((re) => re.test(trimmed));
  const newlyMatched = detectUsedExpressions(
    trimmed,
    state.quest.targetExpressions
  ).filter((e) => !state.usedExpressions.includes(e));

  let substanceHits = 0;
  let delta = 4;

  // Quest-specific substance bonus
  if (state.quest.slug === "airport-gate-rebooking") {
    if (/miss|connect|delay|late|cancel|weather|previous/.test(lower)) {
      delta += 14;
      substanceHits++;
    }
    if (/8\s*:?\s*15|eight fifteen|tonight|evening|next flight|rebook|move|switch|standby/.test(lower)) {
      delta += 14;
      substanceHits++;
    }
    if (/fee|waive|charge|free|no cost|without paying/.test(lower)) {
      delta += 12;
      substanceHits++;
    }
  } else if (state.quest.slug === "coffee-order-mixup") {
    if (/\boat\b|oatmilk|dairy/.test(lower)) {
      delta += 16;
      substanceHits++;
    }
    if (/\bless ice\b|\blight ice\b|\bno ice\b|ice/.test(lower)) {
      delta += 15;
      substanceHits++;
    }
    if (/\btrain\b|\brush\b|\bhurry\b|\blate\b|quick|catch/.test(lower)) {
      delta += 12;
      substanceHits++;
    }
  } else if (state.quest.slug === "client-deadline-pushback") {
    if (/24\s*h|tomorrow|afternoon|thursday|friday|next day|one day|hour|day/.test(lower)) {
      delta += 14;
      substanceHits++;
    }
    if (/preview|core|prototype|video|walk|draft|scope|mvp|send|show|share|loom|staging/.test(lower)) {
      delta += 15;
      substanceHits++;
    }
    if (/quality|bug|polish|test|stable|cut corner|reliable|ready/.test(lower)) {
      delta += 12;
      substanceHits++;
    }
  }

  delta += newlyMatched.length * 10;

  if (wordCount >= 5 && (substanceHits > 0 || newlyMatched.length > 0)) delta += 8;
  if (wordCount >= 10 && substanceHits > 0) delta += 6;
  if (isPolite && (substanceHits > 0 || newlyMatched.length > 0)) delta += 6;
  else if (isPolite) delta += 2;

  if (wordCount < 4 || (substanceHits === 0 && newlyMatched.length === 0)) {
    delta = Math.min(delta, 8);
  }

  delta = clamp(Math.round(delta), 4, 48);

  const projected = clamp(state.persuasionPct + delta, 0, 100);
  const toneStatus: NpcToneStatus =
    wordCount < 4 ? "weak_vague" : isPolite || newlyMatched.length > 0 ? "polite_effective" : "neutral";

  const outcomeText =
    state.quest.slug === "airport-gate-rebooking"
      ? buildAirportReply(
          lower,
          wordCount,
          isPolite,
          newlyMatched,
          projected,
          nextTurn,
          state.maxTurns
        )
      : state.quest.slug === "coffee-order-mixup"
        ? buildCoffeeReply(
            lower,
            wordCount,
            newlyMatched,
            projected,
            nextTurn,
            state.maxTurns
          )
        : buildDeadlineReply(
            lower,
            wordCount,
            newlyMatched,
            projected,
            nextTurn,
            state.maxTurns
          );

  return {
    npcReplyText: outcomeText.reply,
    progressDelta: delta,
    toneStatus,
    nativeRewrite: outcomeText.rewrite,
    coachingTipVi: outcomeText.tipVi,
    forceFail: false,
  };
}

export function applyNpcTurnResult(
  state: NpcQuestState,
  playerText: string,
  evalInput: NpcTurnEvaluationInput
): NpcQuestState {
  if (state.status !== "active") return state;

  const trimmed = playerText.trim();
  const nextTurns = state.turnsUsed + 1;
  const matchedThisTurn = detectUsedExpressions(
    trimmed,
    state.quest.targetExpressions
  );
  const nextUsed = Array.from(
    new Set([...state.usedExpressions, ...matchedThisTurn])
  );
  const safeDelta = clamp(Math.round(evalInput.progressDelta), -35, 50);
  const nextPersuasion = clamp(state.persuasionPct + safeDelta, 0, 100);
  const nextRudeWarnings =
    evalInput.toneStatus === "rude" ? state.rudeWarnings + 1 : state.rudeWarnings;

  const playerMsg: NpcDialogueMessage = {
    id: `player-t${nextTurns}-${state.messages.length}`,
    role: "player",
    text: trimmed,
    turnNumber: nextTurns,
    feedback: {
      progressDelta: safeDelta,
      matchedExpressions: matchedThisTurn,
      toneStatus: evalInput.toneStatus,
      nativeRewrite: evalInput.nativeRewrite,
      coachingTipVi: evalInput.coachingTipVi,
    },
  };

  const npcMsg: NpcDialogueMessage = {
    id: `npc-t${nextTurns}-${state.messages.length + 1}`,
    role: "npc",
    text: evalInput.npcReplyText,
    audioUrl: evalInput.audioUrl,
    turnNumber: nextTurns,
  };

  const nextMessages = [...state.messages, playerMsg, npcMsg];

  let nextStatus: "active" | "won" | "lost" = "active";
  let failReasonVi: string | null = null;

  if (evalInput.forceFail) {
    nextStatus = "lost";
    failReasonVi = "NPC từ chối hỗ trợ do giọng điệu thiếu lịch sự.";
  } else if (nextPersuasion <= 0) {
    nextStatus = "lost";
    failReasonVi = "Độ thuyết phục tụt về 0% — cuộc thương lượng đổ vỡ.";
  } else if (nextPersuasion >= 85) {
    nextStatus = "won";
  } else if (nextTurns >= state.maxTurns) {
    nextStatus = "lost";
    failReasonVi = `Đã hết ${state.maxTurns} lượt nói nhưng vẫn chưa đủ thuyết phục NPC.`;
  }

  let summary: NpcQuestSummary | null = null;
  if (nextStatus !== "active") {
    const expressionsHitCount = nextUsed.length;
    const expressionsTotal = state.quest.targetExpressions.length;
    const isWin = nextStatus === "won";

    const totalScore = isWin
      ? 160 + (state.maxTurns - nextTurns) * 25 + expressionsHitCount * 30
      : Math.round(nextPersuasion * 0.8);
    const xpDelta = isWin ? Math.max(30, Math.round(totalScore / 4)) : 12;

    const inferredFsrsRating: FsrsRating = isWin
      ? nextTurns <= Math.max(2, state.maxTurns - 2) && expressionsHitCount >= 2
        ? 4
        : 3
      : nextPersuasion >= 60
        ? 2
        : 1;

    const nativeRewrites = nextMessages
      .filter((m) => m.role === "player" && m.feedback?.nativeRewrite)
      .map((m) => ({
        turnNumber: m.turnNumber,
        original: m.text,
        native: m.feedback!.nativeRewrite,
        tipVi: m.feedback!.coachingTipVi,
      }));

    summary = {
      outcome: isWin ? "win" : "loss",
      totalScore,
      xpDelta,
      turnsUsed: nextTurns,
      maxTurns: state.maxTurns,
      persuasionPct: nextPersuasion,
      expressionsHitCount,
      expressionsTotal,
      inferredFsrsRating,
      weakPhenomena: isWin ? [] : ["linking", "contraction"],
      nativeRewrites,
    };
  }

  return {
    ...state,
    turnsUsed: nextTurns,
    persuasionPct: nextPersuasion,
    npcMood: deriveNpcMood(nextPersuasion, nextStatus),
    usedExpressions: nextUsed,
    rudeWarnings: nextRudeWarnings,
    messages: nextMessages,
    status: nextStatus,
    failReasonVi,
    summary,
  };
}

export function getQuestSuggestionChips(
  quest: NpcQuestDefinition,
  usedExpressions: string[]
): string[] {
  const catalog: Record<string, string[]> = {
    "airport-gate-rebooking": [
      "Sorry, I missed my connection due to a delayed flight.",
      "Is there any way you could waive the fee and move me to the 8:15 tonight?",
      "Could you please put me on the standby list for the next flight?",
    ],
    "coffee-order-mixup": [
      "Hey sorry, I actually asked for oat milk with light ice.",
      "Would you mind remaking it real quick? I'm in a bit of a rush.",
      "I need to catch my train soon, thanks so much for helping!",
    ],
    "client-deadline-pushback": [
      "To be completely upfront, we need 24 extra hours for the full demo.",
      "We don't want to cut corners on stability before your board sees it.",
      "I can share a core preview today and walk you through the main flow.",
    ],
  };

  const base = catalog[quest.slug] ?? quest.targetExpressions;
  const unusedFirst = base.filter((line) => {
    const matched = detectUsedExpressions(line, quest.targetExpressions);
    return matched.length === 0 || matched.some((m) => !usedExpressions.includes(m));
  });
  return (unusedFirst.length > 0 ? unusedFirst : base).slice(0, 3);
}
