// 일정표 사진 → 일정 초안 추출을 서버 없이 바로 돌려보는 확인용 스크립트 (Node 22.6+ / 24 권장).
//   ANTHROPIC_API_KEY=sk-ant-... node scripts/parse-schedule-image.mjs ./일정표.jpg [설명]
// (.env.local에 유효한 키가 있으면 `node --env-file=.env.local scripts/parse-schedule-image.mjs ...`)
// 결과 JSON과 함께 토큰 사용량·대략 비용(USD)을 출력한다. 한 번 돌릴 때마다 실제 과금된다.
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { extractScheduleFromImages } from "../app/api/schedules/_lib/extractScheduleImage.ts";

const [file, hint] = process.argv.slice(2);
if (!file) {
  console.error("사용법: node scripts/parse-schedule-image.mjs <사진 파일> [설명]");
  process.exit(1);
}
const MEDIA = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
const mediaType = MEDIA[extname(file).toLowerCase()];
if (!mediaType) {
  console.error("JPEG/PNG/WebP/GIF 파일만 됩니다.");
  process.exit(1);
}

const t0 = Date.now();
const res = await extractScheduleFromImages([{ data: readFileSync(file).toString("base64"), mediaType }], hint ?? null);
console.log(JSON.stringify(res, null, 2));
console.log(`elapsed ${((Date.now() - t0) / 1000).toFixed(1)}s`);
