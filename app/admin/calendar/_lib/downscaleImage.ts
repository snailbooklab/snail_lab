/**
 * 브라우저에서 사진을 줄여 JPEG로 만든다 — 폰 카메라 원본(4000px, 3~8MB)을 그대로 올리면 서버
 * 액션 본문 제한(10MB)에 걸리고, Claude 쪽에서도 어차피 긴 변 2576px로 줄여 읽는다.
 * 긴 변 2000px이면 표의 작은 글씨도 읽히면서 토큰(≈비용)은 원본의 절반 이하다.
 */
const MAX_LONG_EDGE = 2000;
const JPEG_QUALITY = 0.85;

export async function downscaleImage(file: File): Promise<File> {
  // EXIF 회전을 반영해 디코드 — 안 그러면 세로로 찍은 사진이 누워서 들어간다.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이미지를 처리할 수 없습니다.");
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new Error("이미지를 변환하지 못했습니다.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}
