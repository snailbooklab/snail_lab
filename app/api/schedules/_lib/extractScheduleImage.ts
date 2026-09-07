import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

/**
 * 일정표 사진 → 일정 초안 추출 (Claude 비전).
 *
 * 사진 한 장에 일정이 여러 개 섞여 있을 수 있고 형태도 매번 다르다(표, 손글씨 메모, 카톡
 * 캡처, 공문, 포스터…). 그래서 "일정 하나"가 아니라 "일정 목록"을 뽑고, 각 항목에 확신도를
 * 달아 사람이 확인·수정한 뒤 등록하게 한다 — 여기서 나온 결과는 절대 그대로 저장하지 않는다.
 *
 * 앱(choi-media-calendar-app)의 /api/schedules/parse-image 와 웹 관리자 캘린더의 서버 액션이
 * 같이 쓴다.
 */

export const SCHEDULE_IMAGE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type ScheduleImageMediaType = (typeof SCHEDULE_IMAGE_MEDIA_TYPES)[number];

/** 한 요청에 넣을 수 있는 사진 수 — 여러 장짜리 일정표(앞뒤 페이지)를 한 번에 읽히려는 용도. */
export const MAX_SCHEDULE_IMAGES = 5;
/** base64 문자열 기준 장당 상한. API 한도(10MB)보다 넉넉히 아래. */
export const MAX_SCHEDULE_IMAGE_BASE64_LENGTH = 8 * 1024 * 1024;

export type ScheduleImageInput = {
  /** base64 (data: 접두어 없이). */
  data: string;
  mediaType: ScheduleImageMediaType;
};

const DraftEventSchema = z.object({
  date: z
    .string()
    .nullable()
    .describe("일정 날짜 YYYY-MM-DD. 사진에서 날짜를 확정할 수 없으면 null."),
  title: z
    .string()
    .describe(
      "달력에 표시할 짧은 제목. 시각이 있으면 맨 앞에 'HH:mm ' (24시간제, 끝나는 시각까지 있으면 'HH:mm~HH:mm ')로 붙인다. 40자 이내. 예: '10:00 ○○초 미디어리터러시 강의', '14:00~16:00 학부모 특강(△△도서관)'.",
    ),
  memo: z
    .string()
    .nullable()
    .describe("장소·대상·회차·담당자·연락처 등 제목에 못 넣은 부가 정보를 한두 줄로. 없으면 null."),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe("날짜·제목 판독 확신도. 글씨가 흐리거나 날짜를 추론했으면 medium 이하."),
});

const ExtractionSchema = z.object({
  events: z.array(DraftEventSchema).describe("사진에서 읽어낸 일정 목록. 일정이 없으면 빈 배열."),
  notes: z
    .string()
    .nullable()
    .describe("사람이 확인할 때 알아야 할 점(예: '연도가 없어 2026년으로 가정', '3행 날짜 판독 불확실'). 없으면 null."),
});

export type DraftEvent = z.infer<typeof DraftEventSchema>;
export type ScheduleExtraction = z.infer<typeof ExtractionSchema> & {
  model: string;
  usage: { input_tokens: number; output_tokens: number };
  /** 이번 호출의 대략적인 비용(USD). 모델 단가를 모르면 null. */
  cost_usd: number | null;
};

/** 비용·정확도 절충으로 Sonnet 5. 정확도가 아쉬우면 ANTHROPIC_VISION_MODEL=claude-opus-5 로 올린다. */
const DEFAULT_MODEL = "claude-sonnet-5";

/** 입력/출력 1M 토큰당 USD — 비용 표시용. 여기 없는 모델은 비용을 null로 둔다. */
const PRICE_PER_MTOK: Record<string, { input: number; output: number }> = {
  "claude-opus-5": { input: 5, output: 25 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-haiku-4-5": { input: 1, output: 5 },
  "claude-haiku-4-5-20251001": { input: 1, output: 5 },
};

/** 상대 날짜·연도 없는 날짜를 해석하려면 오늘이 언제인지 알려줘야 한다. 기준은 한국 시간. */
function todayInSeoul(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

function buildPrompt(hint: string | null): string {
  return `강사(최미선)의 강의 일정표 사진입니다. 사진에 적힌 일정을 전부 찾아 달력에 등록할 초안 목록을 만드세요.

[사진의 성격]
- 형태가 정해져 있지 않습니다: 기관에서 보낸 표, 손글씨 메모, 카톡·문자 캡처, 공문, 포스터, 달력 사진 등 무엇이든 올 수 있습니다.
- 일정이 하나일 수도, 여러 개가 섞여 있을 수도 있습니다. 표라면 행마다, 목록이라면 줄마다 별개의 일정일 가능성이 큽니다.
- 여러 장이면 같은 일정표의 앞뒤 페이지입니다. 페이지에 걸쳐 이어지는 내용은 합쳐서 읽으세요.

[규칙]
- 사진에 있는 내용만 쓰세요. 없는 정보는 null. 추측으로 지어내지 마세요.
- 오늘은 ${todayInSeoul()}(한국 시간)입니다. 연도가 없으면 올해로 보되, 그 날짜가 오늘보다 6개월 넘게 지났으면 내년으로 봅니다. 연도를 추론했으면 notes에 적으세요.
- "매주 화요일 3/4~4/22"처럼 반복이 명시된 일정은 날짜 하나마다 별도 항목으로 풀어 쓰세요(60개까지). 회차가 적혀 있으면 memo에 '3회차'처럼 남기세요.
- 요일과 날짜가 함께 적혀 있는데 서로 안 맞으면 날짜를 우선하고 notes에 알리세요.
- 같은 날 같은 기관의 강의가 시간만 다르면 하나로 합치지 말고 각각 항목으로 두세요.
- 제목은 달력 칸에 들어갈 만큼 짧게(40자 이내): 시각이 있으면 맨 앞에 'HH:mm ' 형태로 붙이고, 그 뒤에 기관명 + 강의/행사 이름. 시각은 따로 두지 말고 제목에만 넣는다. 장소·대상 등은 memo로.
- 글씨가 흐리거나 가려져서 확신이 없으면 confidence를 낮추고, 무엇이 불확실한지 notes에 적으세요.
- 일정이 하나도 없는 사진이면 events를 빈 배열로 두고 notes에 이유를 적으세요.
${hint ? `\n[사용자가 덧붙인 설명]\n${hint}\n` : ""}`;
}

export async function extractScheduleFromImages(
  images: ScheduleImageInput[],
  hint: string | null = null,
): Promise<ScheduleExtraction> {
  if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY.includes("sk-ant-...")) {
    throw new Error("ANTHROPIC_API_KEY가 설정되지 않았습니다.");
  }
  if (images.length === 0) throw new Error("사진이 필요합니다.");
  if (images.length > MAX_SCHEDULE_IMAGES) throw new Error(`사진은 한 번에 ${MAX_SCHEDULE_IMAGES}장까지입니다.`);
  for (const img of images) {
    if (!SCHEDULE_IMAGE_MEDIA_TYPES.includes(img.mediaType)) throw new Error("JPEG/PNG/WebP/GIF 사진만 읽을 수 있습니다.");
    if (img.data.length > MAX_SCHEDULE_IMAGE_BASE64_LENGTH) throw new Error("사진이 너무 큽니다. 줄여서 다시 보내주세요.");
  }

  const model = process.env.ANTHROPIC_VISION_MODEL || DEFAULT_MODEL;
  const client = new Anthropic();

  // 이미지를 텍스트보다 앞에 두는 편이 결과가 좋다(공식 가이드). 여러 장이면 번호를 붙여 구분.
  const content: Anthropic.ContentBlockParam[] = [];
  images.forEach((img, i) => {
    if (images.length > 1) content.push({ type: "text", text: `사진 ${i + 1}:` });
    content.push({ type: "image", source: { type: "base64", media_type: img.mediaType, data: img.data } });
  });
  content.push({ type: "text", text: buildPrompt(hint?.trim() || null) });

  const response = await client.messages.parse({
    model,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    messages: [{ role: "user", content }],
    output_config: { format: zodOutputFormat(ExtractionSchema) },
  });

  if (response.stop_reason === "refusal") {
    throw new Error("이 사진은 분석할 수 없다고 응답했습니다. 다른 사진으로 시도해 주세요.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("일정이 너무 많아 한 번에 읽지 못했습니다. 사진을 나눠서 보내주세요.");
  }
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("분석 결과를 해석하지 못했습니다. 다시 시도해 주세요.");

  const usage = { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens };
  const price = PRICE_PER_MTOK[model];
  const cost_usd = price
    ? (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1_000_000
    : null;

  return { ...parsed, model, usage, cost_usd };
}
