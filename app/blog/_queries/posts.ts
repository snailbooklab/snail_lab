import "server-only";
import { supabaseServer } from "../../_lib/supabase";
import { fmtDate, normalizeSlug, toneFor } from "../../_lib/format";

/* ------------------------------------------------------------------ */
/*  Public blog reads (anon key). RLS: only PUBLISHED rows readable.   */
/* ------------------------------------------------------------------ */

export type PublicPostCard = {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  date: string;
  tags: string[];
  thumbnail: string | null;
  tone: { a: string; b: string };
};

/** Published posts for lists (blog index, home "latest", related). */
export async function getPublishedPosts(limit?: number): Promise<PublicPostCard[]> {
  const supabase = supabaseServer();
  let q = supabase
    .from("posts")
    .select("id, slug, title, category, excerpt, tags, thumbnail, published_at")
    .eq("status", "PUBLISHED")
    .order("published_at", { ascending: false });
  if (limit) q = q.limit(limit);

  const { data, error } = await q;
  // 오류 시 빈 배열을 돌려주면 "발행된 글이 없습니다" 화면이 ISR 캐시에 60초 동안 남는다.
  // 대신 throw해서 Next가 마지막으로 성공한 페이지를 계속 내보내게 한다(다음 요청에서 재시도).
  if (error) {
    console.error("[getPublishedPosts]", error.message);
    throw new Error(`블로그 목록을 불러오지 못했습니다: ${error.message}`);
  }

  return (data ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    category: p.category,
    excerpt: p.excerpt ?? "",
    date: fmtDate(p.published_at),
    tags: p.tags ?? [],
    thumbnail: (p.thumbnail as string) ?? null,
    tone: toneFor(p.slug),
  }));
}

export type PublicPost = PublicPostCard & {
  content: unknown; // Tiptap JSON
  viewCount: number;
};

/** A single published post by slug (blog detail page). */
export async function getPostBySlug(slug: string): Promise<PublicPost | null> {
  const supabase = supabaseServer();
  // Decode + NFC-normalize so a Hangul route param matches the stored slug.
  const { data, error } = await supabase
    .from("posts")
    .select("id, slug, title, category, excerpt, tags, thumbnail, content, view_count, published_at, status")
    .eq("slug", normalizeSlug(slug))
    .maybeSingle();
  // 위 목록과 같은 이유 — 일시적 오류를 null로 삼키면 notFound()로 404가 60초 캐시된다.
  if (error) {
    console.error("[getPostBySlug]", error.message);
    throw new Error(`글을 불러오지 못했습니다: ${error.message}`);
  }
  if (!data || data.status !== "PUBLISHED") return null;

  return {
    id: data.id,
    slug: data.slug,
    title: data.title,
    category: data.category,
    excerpt: data.excerpt ?? "",
    date: fmtDate(data.published_at),
    tags: data.tags ?? [],
    thumbnail: (data.thumbnail as string) ?? null,
    tone: toneFor(data.slug),
    content: data.content,
    viewCount: data.view_count ?? 0,
  };
}

/** All published slugs — for generateStaticParams (build-time SSG). */
export async function getPublishedSlugs(): Promise<string[]> {
  const supabase = supabaseServer();
  const { data, error } = await supabase
    .from("posts")
    .select("slug")
    .eq("status", "PUBLISHED");
  if (error) {
    console.error("[getPublishedSlugs]", error.message);
    return [];
  }
  return (data ?? []).map((p) => p.slug);
}
