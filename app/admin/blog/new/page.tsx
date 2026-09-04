"use client";

import {useEditor, EditorContent, type Editor} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import LinkExt from "@tiptap/extension-link";
import ImageExt from "@tiptap/extension-image";
import FileHandler from "@tiptap/extension-file-handler";
import {Suspense, useEffect, useMemo, useRef, useState} from "react";
import {useRouter, useSearchParams} from "next/navigation";
import {Arrow, Chip, Eyebrow, Section} from "../../../_components/ui";
import {Spinner} from "../../../_components/spinner";
import {usePost, useSavePost} from "../../../blog/_hooks/posts";
import type {PostInput} from "../../../blog/_actions/posts";
import {uploadImage} from "../../../_lib/upload";
import {ThumbnailField} from "../../_components/ThumbnailField";
import {categories} from "../../../_data/content";

const CATS = categories.filter((c) => c !== "전체");
const TONE = {a: "var(--color-signal-light)", b: "var(--color-signal)"};
const TODAY = "2026.07.22";

/* ------------------------------------------------------------------ */
/*  로컬 백업 — 발행/저장이 실패해도 글을 잃지 않도록 브라우저에 자동 보관   */
/*  서버 액션은 배포 직후(액션 ID 교체)·세션 만료·네트워크 오류로 실패할 수  */
/*  있는데, 그 어느 경우에도 localStorage는 살아 있으므로 최후의 안전망이다. */
/*  저장/발행이 성공하면 비운다.                                          */
/* ------------------------------------------------------------------ */
type Backup = {
    title: string;
    excerpt: string;
    cat: string;
    tags: string[];
    thumbnail: string | null;
    content: unknown; // Tiptap JSON
    savedAt: number;
};

function backupKey(editId: string | null) {
    return `blog-draft:${editId ?? "new"}`;
}

function readBackup(key: string): Backup | null {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const b = JSON.parse(raw) as Backup;
        return b && typeof b.savedAt === "number" ? b : null;
    } catch {
        return null; // 시크릿 모드 등에서 접근 자체가 막히면 백업 없음으로 취급
    }
}

function writeBackup(key: string, b: Backup) {
    try {
        localStorage.setItem(key, JSON.stringify(b));
    } catch {
        /* 용량 초과·접근 불가 — 백업은 best-effort */
    }
}

function clearBackup(key: string) {
    try {
        localStorage.removeItem(key);
    } catch {
        /* ignore */
    }
}

function fmtBackupTime(ts: number) {
    return new Date(ts).toLocaleString("ko-KR", {month: "long", day: "numeric", hour: "2-digit", minute: "2-digit"});
}

/**
 * 서버 액션 오류를 사용자가 행동할 수 있는 문장으로 바꾼다. 어떤 원인이든 글은 로컬에
 * 백업돼 있으므로 "새로고침 → 복구"가 공통 복구 경로다.
 */
function friendlyError(msg: string): string {
    if (/server action|deployment/i.test(msg)) {
        return "사이트가 방금 업데이트되어 저장에 실패했습니다. 작성 중인 글은 이 브라우저에 백업돼 있으니, 새로고침한 뒤 '복구'를 눌러 다시 발행해 주세요.";
    }
    if (/row-level security|jwt|not authenticated|session|401|403/i.test(msg)) {
        return "로그인 세션이 만료되어 저장하지 못했습니다. 글은 이 브라우저에 백업돼 있습니다. 새 탭에서 다시 로그인한 뒤 이 화면을 새로고침해 '복구'를 눌러 주세요.";
    }
    if (/fetch failed|failed to fetch|network|load failed/i.test(msg)) {
        return "네트워크 오류로 저장하지 못했습니다. 연결을 확인하고 다시 눌러 주세요. 글은 이 브라우저에 백업돼 있습니다.";
    }
    return `저장에 실패했습니다. 글은 이 브라우저에 백업돼 있으니 새로고침 후 '복구'로 이어서 작성할 수 있습니다. (원인: ${msg})`;
}

// 강의 폼과 동일한 필드 스타일
const INPUT_CLS =
    "mt-3 w-full rounded-[14px] border border-ink/15 bg-white px-4 py-3 text-[16px] text-ink outline-none transition-colors placeholder:text-dust focus:border-ink/40";

function FieldLabel({children}: {children: React.ReactNode}) {
    return (
        <span className="text-[13px] font-bold uppercase tracking-[0.04em] text-slate">{children}</span>
    );
}

export default function WritePage() {
    return (
        <Suspense fallback={<div className="flex justify-center pt-48"><Spinner size={52}/></div>}>
            <WriteEditor/>
        </Suspense>
    );
}

function WriteEditor() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const editId = searchParams.get("id"); // present ⇒ edit mode
    const isEdit = !!editId;

    const [title, setTitle] = useState("");
    const [excerpt, setExcerpt] = useState("");
    const [cat, setCat] = useState(CATS[0]);
    const [tags, setTags] = useState<string[]>([]);
    const [tagInput, setTagInput] = useState("");
    const [thumbnail, setThumbnail] = useState<string | null>(null);
    const [status, setStatus] = useState<"DRAFT" | "PUBLISHED">("DRAFT");
    const [preview, setPreview] = useState(false);
    const [saved, setSaved] = useState<string | null>(null);
    const [savedIsError, setSavedIsError] = useState(false); // 실패 토스트는 자동으로 안 사라진다

    // 로컬 백업 상태
    const bkey = backupKey(editId);
    const [pendingBackup, setPendingBackup] = useState<Backup | null>(null); // 복구 여부를 묻는 중
    const [backupArmed, setBackupArmed] = useState(false); // 복구 질문이 끝난 뒤에야 자동 백업 시작
    const [editorTick, setEditorTick] = useState(0); // 본문 변경 감지용
    const [dirty, setDirty] = useState(false); // 마지막 성공 저장 이후 바뀐 게 있는가

    function addTag(raw: string) {
        const t = raw.trim().replace(/^#/, "");
        if (t && !tags.includes(t)) setTags((prev) => [...prev, t]);
        setTagInput("");
    }

    function removeTag(t: string) {
        setTags((prev) => prev.filter((x) => x !== t));
    }

    function onTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.nativeEvent.isComposing) return; // 한글 IME 조합 중이면 무시 (마지막 글자 중복 방지)
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addTag(tagInput);
        } else if (e.key === "Backspace" && tagInput === "" && tags.length) {
            removeTag(tags[tags.length - 1]);
        }
    }

    const editor = useEditor({
        immediatelyRender: false, // Next.js SSR — avoid hydration mismatch
        extensions: [
            StarterKit.configure({heading: {levels: [2, 3]}}),
            Placeholder.configure({placeholder: "여기에 본문을 작성하세요…"}),
            LinkExt.configure({openOnClick: false, HTMLAttributes: {rel: "noopener"}}),
            ImageExt.configure({inline: false}),
            // 공식 확장: 붙여넣기/드래그한 이미지 파일 → Supabase 업로드 후 src와 함께 삽입
            FileHandler.configure({
                allowedMimeTypes: ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"],
                onPaste: (currentEditor, files) => {
                    files.forEach(async (file) => {
                        const url = await uploadImage(file);
                        console.log(url)
                        if (url) currentEditor.chain().focus().setImage({src: url, alt: file.name}).run();
                    });
                },
                onDrop: (currentEditor, files, pos) => {
                    files.forEach(async (file) => {
                        const url = await uploadImage(file);
                        if (url) {
                            currentEditor.chain().insertContentAt(pos, {
                                type: "image",
                                attrs: {src: url, alt: file.name},
                            }).focus().run();
                        }
                    });
                },
            }),
        ],
        editorProps: {
            attributes: {class: "rich min-h-[420px]"},
        },
        content: "",
        onUpdate: () => setEditorTick((t) => t + 1),
    });

    // Live table of contents — derive H2 headings from the editor, like the detail page
    const headings: { text: string; pos: number }[] = [];
    if (editor) {
        editor.state.doc.descendants((node, pos) => {
            if (node.type.name === "heading" && node.attrs.level === 2) {
                headings.push({text: node.textContent, pos});
            }
        });
    }

    function jumpTo(pos: number) {
        if (!editor) return;
        editor.chain().focus().setTextSelection(pos + 1).run();
        const found = editor.view.domAtPos(pos + 1).node;
        const el = found.nodeType === 1 ? (found as HTMLElement) : found.parentElement;
        el?.scrollIntoView({behavior: "smooth", block: "center"});
    }

    // --- Edit mode: load the existing post and hydrate the form ---
    const {data: existing, isPending: loadingPost} = usePost(editId);

    const [hydrated, setHydrated] = useState(false);
    useEffect(() => {
        if (!existing || !editor || hydrated) return;
        // 수정 모드 1회 하이드레이션 — hydrated 가드로 재실행되지 않음
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setTitle(existing.title);
        setExcerpt(existing.excerpt ?? "");
        setCat(existing.category);
        setTags(existing.tags ?? []);
        setThumbnail(existing.thumbnail ?? null);
        setStatus(existing.status);
        editor.commands.setContent((existing.content as object) ?? {});
        setHydrated(true);
    }, [existing, editor, hydrated]);

    // --- 로컬 백업: 복구 질문 → 자동 백업 → 이탈 경고 ---
    // 새 글은 에디터가 뜨는 즉시, 수정 모드는 DB 내용으로 폼을 채운 뒤에 백업을 확인한다.
    const ready = isEdit ? hydrated : !!editor;
    const checkedBackupRef = useRef(false);
    useEffect(() => {
        if (!ready || checkedBackupRef.current) return;
        checkedBackupRef.current = true;
        // localStorage는 클라이언트에서만 읽을 수 있어 마운트 후 1회 확인 — ref 가드로 재실행되지 않음
        const b = readBackup(bkey);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (b) setPendingBackup(b);
        else setBackupArmed(true);
    }, [ready, bkey]);

    function restoreBackup() {
        const b = pendingBackup;
        if (!b || !editor) return;
        setTitle(b.title);
        setExcerpt(b.excerpt);
        setCat(b.cat);
        setTags(b.tags);
        setThumbnail(b.thumbnail);
        editor.commands.setContent((b.content as object) ?? {});
        setPendingBackup(null);
        setBackupArmed(true);
        setDirty(true);
    }

    function discardBackup() {
        clearBackup(bkey);
        setPendingBackup(null);
        setBackupArmed(true);
    }

    // 입력이 멈추고 0.8초 뒤 백업. 전부 비어 있으면 백업을 지워서 빈 글 복구 질문이 안 뜨게 한다.
    // 마지막 키 입력 직후 바로 발행을 누르면 "발행 성공 → 백업 삭제" 뒤에 이 타이머가 늦게 터져
    // 백업을 되살릴 수 있다. 타이머가 예약된 시각이 마지막 성공 저장보다 앞이면 쓰지 않는다.
    const lastSavedAtRef = useRef(0);
    useEffect(() => {
        if (!backupArmed || !editor) return;
        const scheduledAt = Date.now();
        const t = setTimeout(() => {
            if (scheduledAt <= lastSavedAtRef.current) return;
            const body = editor.getText().trim();
            if (!title.trim() && !excerpt.trim() && !body && !thumbnail) {
                clearBackup(bkey);
                return;
            }
            writeBackup(bkey, {
                title,
                excerpt,
                cat,
                tags,
                thumbnail,
                content: JSON.parse(JSON.stringify(editor.getJSON())),
                savedAt: Date.now(),
            });
            setDirty(true);
        }, 800);
        return () => clearTimeout(t);
    }, [backupArmed, editor, bkey, title, excerpt, cat, tags, thumbnail, editorTick]);

    // 저장 안 된 변경이 있으면 탭 닫기/새로고침 때 브라우저 기본 확인창을 띄운다.
    useEffect(() => {
        if (!dirty) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [dirty]);

    const [lit, setLit] = useState(false); // brief glow on the status pill after a save
    const [navigating, setNavigating] = useState(false); // 발행 후 페이지 이동 대기 (버튼 계속 잠금)

    const save = useSavePost(isEdit ? editId : null);
    const saving = save.isPending;
    // 어느 버튼을 눌러 저장 중인지는 뮤테이션에 전달된 변수에서 그대로 읽는다 (별도 state 불필요).
    const pendingKind = saving ? save.variables?.status ?? null : null;

    function doSave(next: "DRAFT" | "PUBLISHED") {
        const payload: PostInput = {
            title,
            excerpt,
            category: cat,
            tags,
            thumbnail,
            status: next,
            // Tiptap JSON — round-trip to a plain object so it survives the Server Action
            // boundary (getJSON()'s attrs otherwise deserialize as functions on the server).
            content: JSON.parse(JSON.stringify(editor?.getJSON() ?? {})),
        };
        setSaved(null);
        save.mutate(payload, {
            onSuccess: (data) => {
                // 상태 뱃지는 실제로 저장된 뒤에만 바꾼다 — 실패했는데 "발행됨"으로 보이면 안 된다.
                setStatus(next);
                lastSavedAtRef.current = Date.now();
                clearBackup(bkey);
                setDirty(false);
                setSavedIsError(false);
                setSaved(isEdit ? "수정되었습니다." : next === "PUBLISHED" ? "발행되었습니다." : "임시저장되었습니다.");
                setLit(true);
                setTimeout(() => setLit(false), 1400); // pill glows briefly to confirm the save

                if (next === "PUBLISHED") {
                    // 발행하면 공개 글로 이동. replace로 편집 화면을 히스토리에서 치워 뒤로가기 방지.
                    // navigating 유지로 이동 완료(언마운트)까지 버튼을 계속 잠금 → 재활성 깜빡임 방지.
                    setNavigating(true);
                    router.replace(data?.slug ? `/blog/${data.slug}` : "/blog");
                } else {
                    setTimeout(() => setSaved(null), 2200);
                }
            },
            onError: (err) => {
                // 실패는 놓치면 안 되므로 닫기 전까지 남긴다.
                setSavedIsError(true);
                setSaved(friendlyError(err.message));
            },
        });
    }

    return (
        <div className="pt-28 sm:pt-32">
            {/* ---- Action bar --------------------------------------- */}
            <Section>
                <div className="mx-auto flex max-w-[980px] flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <Eyebrow>{isEdit ? "글 수정" : "글 작성"}</Eyebrow>
                        <StatusPill status={status} lit={lit}/>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            disabled={loadingPost}
                            onClick={() => setPreview((v) => !v)}
                            className="rounded-[20px] border-[1.5px] border-ink bg-white px-5 py-2 text-[15px] font-medium tracking-[-0.02em] transition-transform active:scale-95"
                        >
                            {preview ? "편집으로" : "미리보기"}
                        </button>
                        <button
                            onClick={() => doSave("DRAFT")}
                            disabled={saving || navigating || loadingPost}
                            className="inline-flex min-w-[92px] items-center justify-center rounded-[20px] border-[1.5px] border-ink bg-white px-5 py-2 text-[15px] font-medium tracking-[-0.02em] transition-transform active:scale-95 disabled:opacity-60"
                        >
                            {pendingKind === "DRAFT" ? <Spinner size={20}/> : "임시저장"}
                        </button>
                        <button
                            onClick={() => doSave("PUBLISHED")}
                            disabled={saving || navigating || (isEdit&&loadingPost)}
                            className="inline-flex min-w-[92px] items-center justify-center gap-2 rounded-[20px] border-[1.5px] border-ink bg-ink px-5 py-2 text-[15px] font-medium tracking-[-0.02em] text-cream transition-transform active:scale-95 disabled:opacity-60"
                        >
                            {pendingKind === "PUBLISHED" || navigating || (isEdit&&loadingPost) ? <Spinner size={20}/> : <>{isEdit ? "수정 발행" : "발행"} <Arrow className="h-4 w-4"/></>}
                        </button>
                    </div>
                </div>
            </Section>

            {/* ---- 저장되지 않은 글 복구 안내 ------------------------- */}
            {pendingBackup && (
                <Section className="mt-6">
                    <div
                        className="mx-auto flex max-w-[980px] flex-wrap items-center justify-between gap-3 rounded-[20px] border border-signal/30 bg-signal/10 px-5 py-4 text-[15px] text-ink">
                        <span>
                            저장되지 않은 글이 이 브라우저에 남아 있습니다 ({fmtBackupTime(pendingBackup.savedAt)} 백업). 불러올까요?
                        </span>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={restoreBackup}
                                className="rounded-[20px] bg-ink px-4 py-1.5 text-[14px] font-medium text-cream transition-transform active:scale-95"
                            >
                                복구
                            </button>
                            <button
                                type="button"
                                onClick={discardBackup}
                                className="rounded-[20px] border border-ink/30 bg-white px-4 py-1.5 text-[14px] font-medium text-ink transition-transform active:scale-95"
                            >
                                삭제
                            </button>
                        </div>
                    </div>
                </Section>
            )}

            {/* ---- Editor / Preview --------------------------------- */}
            {preview ? (
                <PreviewArticle
                    title={title}
                    excerpt={excerpt}
                    cat={cat}
                    tags={tags}
                    html={editor?.getHTML() ?? ""}
                />
            ) : (
                <Section className="mt-8">
                    <div className="mx-auto grid max-w-[980px] grid-cols-1 gap-12 lg:grid-cols-[1fr_200px]">
                        {/* Left — the composer */}
                        <div className="min-w-0">
                            {/* 카테고리 */}
                            <div>
                                <FieldLabel>카테고리</FieldLabel>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {CATS.map((c) => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => setCat(c)}
                                            className={`rounded-pill px-5 py-2 text-[14px] font-medium transition-colors ${
                                                cat === c
                                                    ? "bg-ink text-cream"
                                                    : "bg-white text-ink border border-ink/15 hover:border-ink/40"
                                            }`}
                                        >
                                            {c}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* 제목 */}
                            <div className="mt-6">
                                <FieldLabel>제목</FieldLabel>
                                <input
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="제목을 입력하세요"
                                    className={INPUT_CLS}
                                />
                            </div>

                            {/* 요약 */}
                            <div className="mt-6">
                                <FieldLabel>요약 (선택)</FieldLabel>
                                <input
                                    value={excerpt}
                                    onChange={(e) => setExcerpt(e.target.value)}
                                    placeholder="목록·검색·SEO에 쓰이는 한 줄 요약"
                                    className={INPUT_CLS}
                                />
                            </div>

                            {/* 태그 */}
                            <div className="mt-6">
                                <FieldLabel>태그</FieldLabel>
                                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[14px] border border-ink/15 bg-white px-3 py-2 transition-colors focus-within:border-ink/40">
                                    {tags.map((t) => (
                                        <button
                                            type="button"
                                            onClick={() => removeTag(t)}
                                            aria-label={`${t} 태그 삭제`}
                                            key={t}
                                            className="group inline-flex items-center gap-1.5 rounded-pill bg-lifted px-3 py-1 text-[13px] text-ink ring-1 ring-ink/10"
                                        >
                                            #{t}
                                            <span className="text-slate transition-colors group-hover:text-signal">×</span>
                                        </button>
                                    ))}
                                    <input
                                        value={tagInput}
                                        onChange={(e) => setTagInput(e.target.value)}
                                        onKeyDown={onTagKeyDown}
                                        onBlur={() => addTag(tagInput)}
                                        placeholder={tags.length ? "태그 추가" : "태그 입력 후 Enter (예: 그림책)"}
                                        className="min-w-[140px] flex-1 bg-transparent px-1 py-1.5 text-[15px] text-ink outline-none placeholder:text-dust"
                                    />
                                </div>
                            </div>

                            {/* 대표 이미지 */}
                            <div className="mt-6">
                                <ThumbnailField value={thumbnail} onChange={setThumbnail}/>
                            </div>

                            {/* 본문 */}
                            <div className="mt-6">
                                <FieldLabel>본문</FieldLabel>
                                <Toolbar editor={editor}/>
                                <div className="mt-4 rounded-[14px] border border-ink/15 bg-white p-6 sm:p-8">
                                    <EditorContent editor={editor}/>
                                </div>
                            </div>
                        </div>

                        {/* Right — live TOC, mirrors the detail page */}
                        <aside className="order-first lg:order-none">
                            <div className="lg:sticky lg:top-32">
                                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-slate">목차</p>
                                {headings.length > 0 ? (
                                    <ul className="mt-4 space-y-2.5 border-l border-ink/15 pl-4">
                                        {headings.map((h, i) => (
                                            <li key={i}>
                                                <button
                                                    type="button"
                                                    onClick={() => jumpTo(h.pos)}
                                                    className="text-left text-[14px] text-slate transition-colors hover:text-ink"
                                                >
                                                    {h.text || "제목 없음"}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="mt-4 border-l border-ink/15 pl-4 text-[13px] leading-[1.5] text-dust">
                                        H2 제목을 추가하면
                                        <br/>
                                        여기에 목차가 표시됩니다.
                                    </p>
                                )}
                            </div>
                        </aside>
                    </div>
                </Section>
            )}

            {/* Toast */}
            {saved && (
                <div
                    role={savedIsError ? "alert" : "status"}
                    className={`fixed bottom-8 left-1/2 z-50 flex w-max max-w-[min(92vw,560px)] -translate-x-1/2 items-start gap-3 rounded-[20px] px-6 py-3 text-[15px] font-medium shadow-card ${
                        savedIsError ? "bg-signal text-white" : "bg-ink text-cream"
                    }`}
                >
                    <span className="leading-[1.45]">{saved}</span>
                    {savedIsError && (
                        <button
                            type="button"
                            aria-label="닫기"
                            onClick={() => setSaved(null)}
                            className="shrink-0 text-white/80 hover:text-white"
                        >
                            ✕
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/*  Toolbar                                                           */

/* ------------------------------------------------------------------ */
function Toolbar({editor}: { editor: Editor | null }) {
    const [uploading, setUploading] = useState(false);
    if (!editor) return null;

    const groups: { label: string; onClick: () => void; active?: boolean }[][] = [
        [
            {label: "B", onClick: () => editor.chain().focus().toggleBold().run(), active: editor.isActive("bold")},
            {label: "I", onClick: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive("italic")},
            {label: "S", onClick: () => editor.chain().focus().toggleStrike().run(), active: editor.isActive("strike")},
        ],
        [
            {
                label: "H2",
                onClick: () => editor.chain().focus().toggleHeading({level: 2}).run(),
                active: editor.isActive("heading", {level: 2})
            },
            {
                label: "H3",
                onClick: () => editor.chain().focus().toggleHeading({level: 3}).run(),
                active: editor.isActive("heading", {level: 3})
            },
        ],
        [
            {
                label: "• 목록",
                onClick: () => editor.chain().focus().toggleBulletList().run(),
                active: editor.isActive("bulletList")
            },
            {
                label: "1. 목록",
                onClick: () => editor.chain().focus().toggleOrderedList().run(),
                active: editor.isActive("orderedList")
            },
            {
                label: "❝ 인용",
                onClick: () => editor.chain().focus().toggleBlockquote().run(),
                active: editor.isActive("blockquote")
            },
            {
                label: "‹/›",
                onClick: () => editor.chain().focus().toggleCodeBlock().run(),
                active: editor.isActive("codeBlock")
            },
        ],
        [
            {
                label: "링크",
                onClick: () => {
                    const prev = editor.getAttributes("link").href as string | undefined;
                    const url = window.prompt("링크 URL", prev ?? "https://");
                    if (url === null) return;
                    if (url === "") {
                        editor.chain().focus().extendMarkRange("link").unsetLink().run();
                        return;
                    }
                    editor.chain().focus().extendMarkRange("link").setLink({href: url}).run();
                },
                active: editor.isActive("link"),
            },
        ],
    ];

    async function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = ""; // allow re-selecting the same file
        if (!file || !editor) return;
        setUploading(true);
        try {
            const url = await uploadImage(file);
            if (!url) {
                alert("이미지 URL을 받지 못했습니다. 다시 시도해 주세요.");
                return;
            }
            editor.chain().focus().setImage({src: url, alt: file.name}).run();
        } catch (err) {
            alert(`이미지 업로드 실패: ${(err as Error).message}`);
        } finally {
            setUploading(false);
        }
    }

    return (
        <div
            className="sticky top-24 z-10 mt-8 flex flex-wrap items-center gap-1.5 rounded-pill border border-ink/10 bg-white/90 px-2.5 py-2 shadow-pill backdrop-blur-md">
            {groups.map((g, gi) => (
                <div key={gi} className="flex items-center gap-1">
                    {gi > 0 && <span className="mx-1 h-4 w-px bg-ink/10"/>}
                    {g.map((b) => (
                        <button
                            key={b.label}
                            type="button"
                            onClick={b.onClick}
                            className={`rounded-pill px-3 py-1.5 text-[14px] font-medium transition-colors ${
                                b.active ? "bg-ink text-cream" : "text-ink hover:bg-cream"
                            }`}
                        >
                            {b.label}
                        </button>
                    ))}
                </div>
            ))}
            <span className="mx-1 h-4 w-px bg-ink/10"/>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1.5 text-[14px] font-medium text-ink transition-colors hover:bg-cream">
                {uploading ? <Spinner size={16}/> : "이미지"}
                <input
                    type="file"
                    accept="image/*"
                    onChange={onPickImage}
                    disabled={uploading}
                    className="hidden"
                />
            </label>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/*  Preview — mirrors /blog/[slug] exactly                            */

/* ------------------------------------------------------------------ */
function PreviewArticle({
                            title,
                            excerpt,
                            cat,
                            tags,
                            html,
                        }: {
    title: string;
    excerpt: string;
    cat: string;
    tags: string[];
    html: string;
}) {
    // Inject ids into H2s and build a TOC — so preview matches /blog/[slug] exactly
    const {bodyHtml, toc} = useMemo(() => {
        if (typeof window === "undefined" || !html) {
            return {bodyHtml: html || "<p>본문 미리보기가 여기에 표시됩니다.</p>", toc: [] as { id: string; text: string }[]};
        }
        const doc = new DOMParser().parseFromString(html, "text/html");
        const items: { id: string; text: string }[] = [];
        doc.querySelectorAll("h2").forEach((h, i) => {
            const id = `sec-${i}`;
            h.id = id;
            items.push({id, text: h.textContent || "제목 없음"});
        });
        return {bodyHtml: doc.body.innerHTML, toc: items};
    }, [html]);

    return (
        <article className="mt-8">
            <Section>
                <div className="mx-auto max-w-[980px]">
                    <Chip>{cat}</Chip>
                    <h1 className="display mt-5 text-[34px] leading-[1.1] text-ink sm:text-[48px]">
                        {title || "제목을 입력하세요"}
                    </h1>
                    {excerpt && (
                        <p className="mt-5 text-[19px] leading-[1.6] text-slate">{excerpt}</p>
                    )}
                    <div className="mt-6 text-[14px] text-slate">
                        <span>{TODAY}</span>
                    </div>
                </div>
            </Section>

            <Section className="mt-10">
                <div
                    className="mx-auto aspect-[16/8] w-full max-w-[980px] rounded-stadium shadow-card"
                    style={{background: `radial-gradient(circle at 35% 30%, ${TONE.a}, ${TONE.b})`}}
                />
            </Section>

            <Section className="mt-14">
                <div className="mx-auto grid max-w-[980px] grid-cols-1 gap-12 lg:grid-cols-[1fr_200px]">
                    <div className="min-w-0">
                        <div className="rich" dangerouslySetInnerHTML={{__html: bodyHtml}}/>
                        {tags.length > 0 && (
                            <div className="mt-10 flex flex-wrap gap-2">
                                {tags.map((t) => (
                                    <span
                                        key={t}
                                        className="rounded-pill bg-white px-4 py-1.5 text-[13px] text-slate ring-1 ring-ink/10"
                                    >
                    #{t}
                  </span>
                                ))}
                            </div>
                        )}
                    </div>

                    <aside className="order-first lg:order-none">
                        <div className="lg:sticky lg:top-32">
                            <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-slate">목차</p>
                            {toc.length > 0 ? (
                                <ul className="mt-4 space-y-2.5 border-l border-ink/15 pl-4">
                                    {toc.map((t) => (
                                        <li key={t.id}>
                                            <a href={`#${t.id}`} className="text-[14px] text-slate hover:text-ink">
                                                {t.text}
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="mt-4 border-l border-ink/15 pl-4 text-[13px] leading-[1.5] text-dust">
                                    H2 제목을 추가하면
                                    <br/>
                                    여기에 목차가 표시됩니다.
                                </p>
                            )}
                        </div>
                    </aside>
                </div>
            </Section>
        </article>
    );
}

function StatusPill({status, lit = false}: { status: "DRAFT" | "PUBLISHED"; lit?: boolean }) {
    const draft = status === "DRAFT";
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-[12px] font-bold uppercase tracking-[0.04em] transition-all duration-300 ${
                lit
                    ? "bg-signal text-white shadow-[0_0_0_4px_rgba(207,69,0,0.18)]"
                    : draft
                        ? "bg-bone text-slate"
                        : "bg-signal/10 text-signal"
            }`}
        >
      <span
          className={`h-1.5 w-1.5 rounded-full transition-colors ${
              lit ? "animate-pulse bg-white" : draft ? "bg-slate" : "bg-signal"
          }`}
      />
            {draft ? "임시저장" : "발행됨"}
    </span>
    );
}
