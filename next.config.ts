import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.10.105"],
  experimental: {
    serverActions: {
      // 강의계획서 PDF 업로드를 위해 서버 액션 본문 제한을 1MB → 10MB로 상향
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [
      // Supabase Storage 공개 버킷 (블로그 썸네일 등)
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      // 소개 섹션 임시 사진
      { protocol: "https", hostname: "picsum.photos" },
    ],
  },
};

export default nextConfig;
