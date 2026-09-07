import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "../../../_lib/supabase";
import {
  extractScheduleFromImages,
  MAX_SCHEDULE_IMAGE_BASE64_LENGTH,
  MAX_SCHEDULE_IMAGES,
  SCHEDULE_IMAGE_MEDIA_TYPES,
} from "../_lib/extractScheduleImage";

export const dynamic = "force-dynamic";
// 사진 여러 장 + 생각(thinking)까지 하면 수십 초가 걸릴 수 있다.
export const maxDuration = 120;

/**
 * 갤럭시 앱(choi-media-calendar-app)이 찍은 일정표 사진을 Claude로 읽어 일정 초안을 돌려준다.
 *
 * 인증: 앱이 로그인한 Supabase 세션의 access token을 Authorization: Bearer 로 보낸다.
 * 여기서 그 토큰이 실제 사용자인지 확인만 하고(관리자 계정만 존재), DB는 건드리지 않는다 —
 * 초안을 실제로 저장하는 건 사용자가 확인한 뒤 앱이 supabase-js로 직접 한다(RLS 적용).
 */

const BodySchema = z.object({
  images: z
    .array(
      z.object({
        data: z.string().min(1).max(MAX_SCHEDULE_IMAGE_BASE64_LENGTH),
        mediaType: z.enum(SCHEDULE_IMAGE_MEDIA_TYPES),
      }),
    )
    .min(1)
    .max(MAX_SCHEDULE_IMAGES),
  hint: z.string().max(500).nullable().optional(),
});

export async function POST(request: NextRequest) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: userData, error: authError } = await supabaseServer().auth.getUser(token);
  if (authError || !userData.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  try {
    const result = await extractScheduleFromImages(parsed.data.images, parsed.data.hint ?? null);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
