"use server";

import { supabaseServerAuth } from "../../../_lib/supabase-server";
import {
  extractScheduleFromImages,
  MAX_SCHEDULE_IMAGES,
  SCHEDULE_IMAGE_MEDIA_TYPES,
  type ScheduleExtraction,
  type ScheduleImageInput,
  type ScheduleImageMediaType,
} from "../../../api/schedules/_lib/extractScheduleImage";

/**
 * 웹 관리자 캘린더용 — 업로드한 일정표 사진(FormData의 "images")을 Claude로 읽어 초안을 돌려준다.
 * 저장은 하지 않는다. 사용자가 확인·수정한 뒤 createSchedulesBulk로 넣는다.
 */
export async function parseScheduleImages(formData: FormData): Promise<ScheduleExtraction> {
  const supabase = await supabaseServerAuth();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("로그인이 필요합니다.");

  const files = formData.getAll("images").filter((f): f is File => f instanceof File);
  if (files.length === 0) throw new Error("사진을 골라주세요.");
  if (files.length > MAX_SCHEDULE_IMAGES) throw new Error(`사진은 한 번에 ${MAX_SCHEDULE_IMAGES}장까지입니다.`);

  const images: ScheduleImageInput[] = [];
  for (const file of files) {
    if (!(SCHEDULE_IMAGE_MEDIA_TYPES as readonly string[]).includes(file.type)) {
      throw new Error("JPEG/PNG/WebP/GIF 사진만 올릴 수 있습니다.");
    }
    images.push({
      data: Buffer.from(await file.arrayBuffer()).toString("base64"),
      mediaType: file.type as ScheduleImageMediaType,
    });
  }

  const hint = formData.get("hint");
  return extractScheduleFromImages(images, typeof hint === "string" ? hint : null);
}
