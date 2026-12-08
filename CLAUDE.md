@AGENTS.md

# 달팽이 마음 뜰 (`snail_lab`) — 프로젝트 작업 규칙

미디어 리터러시 · 그림책 · 아동심리학 강사 **최미선**의 공개 사이트이자 1인 업무 도구입니다.  
**배포 URL:** https://snailbook.cloud/  
**연계 앱:** https://github.com/snailbooklab/snail_lab_app (Expo Android, 동일 Supabase 스키마 공유)

---

## 1. 기술 스택

- **Web App (루트, Vercel 배포):** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4
- **상태·에디터·검증:** TanStack Query · Tiptap (JSON 저장, `sanitize-html` 정제 출력) · Zod v4 · Motion · `qrcode`
- **DB · 인증 · 스토리지 · 실시간:** Supabase (Postgres + RLS, Auth, Storage, Realtime, `pg_net`)
- **AI 연동:** Vercel AI SDK + Anthropic Claude (알림 분류, PDF 강의안 초안 생성, 일정표 사진 비전 추출)
- **외부 연동:** Google Forms API (OAuth 2.0 `refresh_token`), Expo Push API, Google Analytics 4
- **분리 백엔드 (`server/`, Render 배포):** Express 4 · TypeScript · OpenAI Admin API (수강생 API 키 발급·회수·예산 감시 크론)

---

## 2. 디렉터리 및 배치 규칙

```text
app/
├ page.tsx                 랜딩 (/)
├ lectures/                강의 목록 (/lectures)
├ blog/                    블로그 목록·상세 (/blog, /blog/[slug], SSG+ISR)
├ resources/               자료실 (/resources)
├ evaluation/              강의평가 공개 목록·QR (/evaluation)
├ vibe-coding/             수강생 본인인증·OpenAI 키 발급 (/vibe-coding)
├ contact/                 강의 문의 (/contact)
├ admin/                   관리자 전용 (/admin/*, proxy.ts 세션 가드)
├ api/                     Next.js Route Handlers
├ _lib/                    Supabase 클라이언트 3종·공용 포맷·업로드·SEO·Google Forms
└ _components/             공통 UI(nav, footer, ui, reveal, spinner, admin-gate)
proxy.ts                   Supabase 세션 갱신 + /admin/* 접근 제어 (Next.js 16 convention)
supabase/schema.sql        테이블·인덱스·RLS·트리거·Realtime 단일 원본
server/                    별도 Node/Express 패키지 (Render 배포용, 루트 tsconfig 제외)
```

- 라우트 폴더 내부는 역할별로 `_actions/`(Server Actions), `_queries/`(서버 조회), `_hooks/`(클라이언트 훅), `_lib/`(순수 함수), `_components/`(전용 UI)로 나눕니다.
- 디자인 토큰(색·타이포·라운드·그림자)의 **단일 원본은 `app/globals.css`의 `@theme` 블록**입니다. (`DESIGN.md`는 초기 리브랜딩 전 초안이므로 현재 딥 포레스트 에메랄드 시스템은 `app/globals.css`를 따릅니다.)

---

## 3. 반드시 지켜야 할 보안·도메인 불변 규칙

1. **알림 저장 전 1차 필터 유지:** `app/api/notifications/ingest/route.ts`에서 `lectureFilter()`는 반드시 DB `upsert` **앞**에서 실행합니다. 강의와 무관한 사적 대화 원문은 DB에 저장하지 않습니다.
2. **민감 키 격리:**
   - `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `NOTIFY_INGEST_SECRET`, `SCHEDULE_WEBHOOK_SECRET`, `GOOGLE_CLIENT_SECRET`, `VIBE_BACKEND_SECRET`은 서버 전용입니다. 절대 `NEXT_PUBLIC_` 접두사를 붙이거나 `"use client"` 파일에서 참조하지 마세요.
   - `app/_lib/supabase-admin.ts`는 서버 API 라우트에서만 사용합니다.
   - `OPENAI_ADMIN_API_KEY`와 OpenAI Project/Service Account 발급·삭제 로직은 `server/`(Render)에만 둡니다. API 키 평문은 DB에 저장하지 않고 발급 응답에서 1회만 반환합니다.
3. **RLS 기본 거부 원칙:** `supabase/schema.sql`의 모든 테이블은 `enable row level security`를 유지합니다. 관리자 전용 테이블(`schedules`, `notification_events`, `expo_push_tokens`, `vibe_students`, `google_oauth_connection`)에는 `anon` 정책을 추가하지 않습니다. 공개 테이블(`posts`, `lectures`, `course_evaluations`)의 `anon` 읽기는 `status = 'PUBLISHED'`로 제한합니다.
4. **OpenAI 키 폐기 순서:** Service Account API 키는 프로젝트 archive만으로 무효화되지 않으므로, 반드시 Service Account `DELETE`를 먼저 수행한 뒤 프로젝트를 archive합니다.
5. **SSR/CSR 타임존 하이드레이션 방지:** Vercel 서버(UTC)와 한국 브라우저(KST) 간 날짜 불일치(`React error #418`)를 막기 위해, 공개 화면의 날짜 포맷은 `app/_lib/format.ts`의 `fmtDate()`(KST 고정)를 재사용합니다. `new Date(iso).getFullYear()` 등을 직접 쓰지 마세요.
6. **루트 `tsconfig.json` 분리 유지:** `server/`는 별도 `node_modules`를 쓰므로 루트 `tsconfig.json`의 `exclude`에서 제거하지 마세요(제거 시 Vercel 빌드 실패).

---

## 4. 검증 명령어 (CI 동일 기준)

코드 수정 후 커밋 전에 아래 명령을 실행합니다(`.github/workflows/ci.yml`과 동일).

```bash
npm run lint
npx tsc --noEmit
cd server && npm run typecheck
```

- `npm run build`(`next build`)는 페이지 데이터 수집 시 Supabase 환경변수가 필요하므로 CI에서는 제외되어 있으며, 프로덕션 빌드는 Vercel이 수행합니다.
- 스키마(`supabase/schema.sql`)를 수정한 경우, Supabase 대시보드 SQL Editor에서 수동 반영이 필요함을 작업 결과에 명시합니다.

---

## 5. 커밋 및 문서 규칙

- 커밋 메시지는 Conventional Commits 접두사(`feat:`, `fix:`, `perf:`, `refactor:`, `design:`, `docs:`, `ci:`, `chore:`) + 한글 요약으로 작성하고, 본문에 변경 이유와 부작용 방지 포인트를 남깁니다.
- 라우트·API·환경변수·테이블을 추가/변경하면 `README.md`와 `supabase/schema.sql`을 함께 갱신합니다.
- 저장소에 `.env*` 파일, 실제 API 키, 테스트용 실명·전화번호를 커밋하지 않습니다.
