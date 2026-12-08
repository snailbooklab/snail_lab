# 달팽이 마음 뜰

미디어 리터러시 · 그림책 · 아동심리학 강의를 하는 강사 최미선의 공개 사이트이자,  
강의 문의부터 일정 관리·강의평가·실습용 API 키 발급까지 이어지는 1인 업무 도구입니다.

- **배포 URL:** https://snailbook.cloud/
- **GitHub 저장소:** https://github.com/snailbooklab/snail_lab
- **연계 앱 저장소:** https://github.com/snailbooklab/snail_lab_app (Expo Android, 동일 Supabase 공유)
- **AI 협업 활용 기록:** [`AI_USAGE.md`](./AI_USAGE.md) · [`CLAUDE.md`](./CLAUDE.md)

> 본 프로젝트는 1인 강사의 실제 업무 문제를 해결하기 위해 개인이 단독 기획·개발·운영 중인 실서비스입니다. (Git 이력의 `Kwon812`·`gwondohyeong`은 동일 개발자 계정입니다.)

---

## 이 프로젝트가 푸는 문제

강의 문의는 대부분 **카톡·문자로** 옵니다. 하루에도 여러 건이 다른 대화들 사이에 섞여 들어오고,  
그중 하나를 놓치면 강의 하나를 놓칩니다.

그래서 폰에 도착한 알림을 앱이 가로채 서버로 보내고, 서버가 강의 관련 메시지만 걸러  
유형을 나누고 필요한 값(기관 · 날짜 · 인원 · 연락처)을 뽑아 **알림함**에 쌓습니다.  
거기서 버튼 한 번이면 캘린더 일정이 되고, 그 일정은 다시 폰의 알람으로 돌아옵니다.

```text
카톡·문자 알림
   ↓ 앱이 가로챔 (기기 필터: 앱 패키지 · 중복 · 빈 내용)
POST /api/notifications/ingest
   ↓ 키워드 1차 필터 → 통과분만 저장
   ↓ 응답을 먼저 돌려주고, 분류는 그 뒤에 (AI)
알림함  →  일정 만들기  →  일정 변경 웹훅  →  폰 로컬 알람 · 위젯
```

1차 필터를 **저장하기 전에** 두는 것이 이 파이프라인의 핵심 제약입니다.  
이 엔드포인트로는 강의와 무관한 사적인 대화까지 올라오는데, 일단 저장하고 상태만 바꾸면  
원문이 서버에 남기 때문입니다. 걸러진 메시지는 DB에 들어가지 않습니다.

---

## 기능

### 공개 페이지 (비로그인 접속 가능)

| 경로 | 내용 |
|---|---|
| `/` | 랜딩 — 달팽이 마음 뜰 소개, 대표 프로필, 협업 기관, 강의 세 갈래 |
| `/lectures` | 강의 목록 — 분야별 필터 · 대상 · 커리큘럼 |
| `/blog`, `/blog/[slug]` | 블로그 — 카테고리·검색, 상세는 SSG + ISR (Tiptap 정제 HTML) |
| `/resources` | 자료실 — 강의 자료 목록 및 공개 설정(`is_public`) 파일 서명 URL 다운로드 |
| `/evaluation` | 강의평가 — 발행된 설문 목록, 강의별 필터, 브라우저 자체 QR 생성, Google Forms 참여 링크 |
| `/vibe-coding` | 바이브 코딩 — 사전 등록 수강생 본인인증 및 실습용 OpenAI API 키 1회 발급 |
| `/contact` | 강의 문의 — 연락 채널 안내 및 문의 양식 정리·클립보드 복사·이메일 발송 |

### 관리자 (`/admin`, Supabase Auth 로그인 필요)

- **캘린더 (`/admin/calendar`)** — 일정 CRUD·반복 생성·초성/공백 무시 검색·당일 알림 시각 지정·구형 앱 백업 이관. 변경은 Supabase Realtime으로 앱과 공유됩니다.
- **일정표 사진 분석** — 일정표 사진(최대 5장)을 올리면 Claude 비전으로 일정 초안을 추출해 검토 후 일괄 등록합니다(`/api/schedules/parse-image`).
- **알림함 (`/admin/notifications`)** — AI가 분류한 카톡·문자 문의를 유형별로 실시간 확인하고 바로 일정으로 변환합니다.
- **글 · 강의 작성 (`/admin/blog/new`, `/admin/lectures/new`)** — Tiptap 에디터, 이미지 붙여넣기·드래그 업로드, 0.8초 디바운스 `localStorage` 자동 백업.
- **강의안 초안 생성** — 강의계획서 PDF를 업로드하면 소개·대상·커리큘럼 초안을 생성합니다.
- **자료실 관리 (`/admin/archive`)** — 업로드, 공개 여부 토글, 삭제(스토리지 파일과 메타를 함께).
- **강의평가 관리 (`/admin/course-evaluation`)** — Google OAuth 연동 후 Google Forms API로 설문 생성, 응답 수 조회, UTF-8 BOM CSV 내보내기.
- **바이브 코딩 관리 (`/admin/vibe-coding`)** — 수강생 사전 등록, 발급 상태 조회(`PENDING`/`ISSUING`/`ISSUED`/`BLOCKED`), 키 폐기·재발급 허용.

---

## 기술 스택

- **프런트엔드:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 (`app/globals.css` 토큰) · TanStack Query · Tiptap · Motion · `qrcode`
- **백엔드 (웹):** Next.js Route Handlers · Server Actions · Zod v4 · `sanitize-html`
- **백엔드 (분리 서버, `server/`):** Express 4 · TypeScript · OpenAI Admin API (Render 배포 — 조직 Admin 키 격리)
- **데이터베이스 · 인프라:** Supabase (Postgres + RLS · Auth · Storage · Realtime · `pg_net`) · Vercel · Render · GitHub Actions CI
- **AI · 외부 API:** Vercel AI SDK + Anthropic Claude · Google Forms API · Expo Push API · Google Analytics 4

---

## 주요 API 엔드포인트

### Next.js Route Handlers (`app/api/`)

| Method | 경로 | 인증 | 설명 |
|---|---|---|---|
| `POST` | `/api/notifications/ingest` | `x-ingest-secret` | 앱 알림 수집 → `lectureFilter` 선행 필터 → 저장 → `after()` 비동기 AI 분류 |
| `POST` | `/api/webhooks/schedule-changed` | `x-webhook-secret` | DB 트리거 호출 → Expo 조용한 푸시로 앱 로컬 알람 재동기화 |
| `POST` | `/api/schedules/parse-image` | `Bearer <Supabase JWT>` | 일정표 사진(최대 5장) Claude 비전 추출 → 초안 JSON 반환 |
| `POST` | `/api/vibe-coding/issue` | 내부 프록시 | 수강생 본인인증 요청을 분리 백엔드(`server/` `/issue`)로 안전하게 프록시 |
| `GET` | `/api/google/oauth/start` · `callback` | 관리자 세션 | Google Forms 연동을 위한 OAuth 2.0 인증 및 `refresh_token` 저장 |
| `GET` | `/api/admin/course-evaluation/[id]/export` | 관리자 세션 | Google Forms 응답 조회 → 엑셀 호환 UTF-8 BOM CSV 다운로드 |

### 분리 백엔드 (`server/`, Render 배포 — 상세는 [`server/README.md`](./server/README.md))

| Method | 경로 | 설명 |
|---|---|---|
| `GET` | `/healthz` | Render 헬스체크 |
| `POST` | `/issue` | 수강생 대조 → `PENDING→ISSUING` 원자적 락 → OpenAI Project/Service Account 발급 |
| `POST` | `/revoke` | Service Account `DELETE` → Project `archive` (키 완전 무효화) |
| `GET` | `/cron/budget-guard` | Render Cron Job (`CRON_SECRET`) — Costs API 누적 지출 초과 시 자동 차단 |

---

## 구조

```text
app/
├ page.tsx  lectures/  blog/  resources/  evaluation/  vibe-coding/  contact/
├ admin/
│  ├ calendar/            일정 · 반복 · 초성 검색 · 사진 초안 · 백업 이관
│  ├ notifications/       알림함 (Realtime)
│  ├ blog/new/  lectures/new/  archive/
│  ├ course-evaluation/   Google Forms 설문 생성 · CSV 내보내기
│  ├ vibe-coding/         수강생 사전 등록 · API 키 상태/폐기
│  └ login/
├ api/                    Next.js Route Handlers
├ _lib/                   Supabase 클라이언트 3종 · format · upload · SEO · Google Forms
└ _components/            공통 UI (nav, footer, ui, reveal, spinner, admin-gate)
server/                   Express + TS 백엔드 (OpenAI Admin API 격리, Render 배포용)
.claude/                  Claude Code 스킬 · 보안 리뷰어 서브에이전트 · PostToolUse 훅
.github/workflows/ci.yml  GitHub Actions (웹 lint+tsc, server tsc)
proxy.ts                  세션 갱신 + /admin/* 접근 제어
supabase/schema.sql       테이블 · 인덱스 · RLS · 트리거 · Realtime 단일 원본
CLAUDE.md                 AI 협업 프로젝트 규칙
AI_USAGE.md               AI 협업 활용 기록 (선택 이유 · 사례 · 성찰)
```

라우트 폴더마다 `_actions`(서버 액션) · `_queries`(서버 조회) · `_hooks`(클라이언트 훅) · `_lib`(순수 함수)를 함께 둡니다.

---

## 시작하기

### 1) 웹 앱 (Next.js)

```bash
npm install
touch .env.local   # 아래 환경변수 표 참고
npm run dev        # http://localhost:3000
```

정적 검사(CI 동일):

```bash
npm run lint
npx tsc --noEmit
```

### 2) 데이터베이스 (Supabase)

Supabase 대시보드의 SQL Editor에서 [`supabase/schema.sql`](./supabase/schema.sql)을 실행합니다.  
테이블·인덱스·RLS 정책·트리거·Realtime 설정이 모두 들어 있으며 여러 번 실행해도 안전합니다.  
파일 내 웹훅 트리거의 `<SITE_URL>`과 `<SCHEDULE_WEBHOOK_SECRET>`은 실제 값으로 바꿔 실행합니다.

### 3) 분리 백엔드 (`server/`, 선택 — 바이브 코딩 발급 기능 사용 시)

```bash
cd server
npm install
cp .env.example .env
npm run dev        # http://localhost:3001
```

### 환경변수

**웹 앱 (`.env.local` / Vercel):**

| 이름 | 용도 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 주소 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 브라우저용 공개 키 — 실제 접근 제어는 RLS |
| `NEXT_PUBLIC_SITE_URL` | 메타데이터·공유 카드 기준 주소 (`https://snailbook.cloud`) |
| `NEXT_PUBLIC_GA_ID` | (선택) Google Analytics 4 측정 ID |
| `SUPABASE_SERVICE_ROLE_KEY` | RLS 우회 (서버 전용 — 인제스트·웹훅 라우트에서만 사용) |
| `NOTIFY_INGEST_SECRET` | 앱 → `/api/notifications/ingest` 인증 시크릿 |
| `SCHEDULE_WEBHOOK_SECRET` | DB 트리거 → `/api/webhooks/schedule-changed` 인증 시크릿 |
| `ANTHROPIC_API_KEY` | 알림 분류 · PDF 강의안 생성 · 일정표 사진 분석 |
| `ANTHROPIC_MODEL` | (선택) 기본값 `claude-haiku-4-5-20251001` |
| `ANTHROPIC_VISION_MODEL` | (선택) 일정표 사진 분석 모델 (기본값 `claude-sonnet-5`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Forms API OAuth 2.0 클라이언트 |
| `VIBE_BACKEND_URL`, `VIBE_BACKEND_SECRET` | Render 분리 백엔드(`server/`) 프록시 주소 및 공유 시크릿 |

**분리 백엔드 (`server/.env` / Render):**  
`OPENAI_ADMIN_API_KEY`, `VIBE_BACKEND_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_PROJECT_RPM_LIMIT`, `OPENAI_PROJECT_TPM_LIMIT`, `OPENAI_PROJECT_ALLOWED_MODELS`, `OPENAI_PROJECT_BUDGET_KRW`, `OPENAI_KRW_PER_USD`

> `NEXT_PUBLIC_` 접두사가 붙은 값만 브라우저 번들에 포함됩니다. `.env*` 파일은 `.gitignore`에 포함되어 저장소에 커밋되지 않습니다.

---

## 데이터 모델 (`supabase/schema.sql`)

| 테이블 | 담는 것 | 공개(`anon`) 읽기 (RLS) |
|---|---|---|
| `posts` | 블로그 글 (Tiptap JSON 본문) | `status = 'PUBLISHED'`만 허용 |
| `lectures` | 강의 소개 · 커리큘럼 | `status = 'PUBLISHED'`만 허용 |
| `course_evaluations` | 강의평가 설문 메타 · Google Form 링크 | `status = 'PUBLISHED'`만 허용 |
| `resources` | 자료실 파일 메타 · `is_public` | 목록 메타 공개 / **실제 파일 다운로드는 `is_public = true`만 서명 URL 허용** |
| `schedules` | 강사 일정 · 알림 시각 (`remind_at`) | 거부 (관리자 전용, Realtime) |
| `notification_events` | 가로챈 알림 · AI 분류 결과 | 거부 (관리자 전용, Realtime) |
| `expo_push_tokens` | 기기 FCM/Expo 푸시 토큰 | 거부 (관리자 전용) |
| `vibe_students` | 수강생 사전 등록 · 발급 상태 (키 평문 미저장) | 거부 (관리자 전용) |
| `google_oauth_connection` | Google OAuth `refresh_token` (싱글턴 1행) | 거부 (관리자 전용) |

Storage 버킷은 둘입니다. `media`는 공개 읽기(썸네일·본문 이미지), `resources`는 비공개 버킷(`public: false`)으로 DB `is_public = true`인 경로에 한해서만 서명 URL 다운로드를 허용합니다.

---

## AI 협업 활용

Claude Code와 협업하기 위해 필요한 4가지 기능을 선택해 저장소에 구성했습니다.  
자세한 선택 이유, 미선택 기능 사유, 실제 커밋 기반 성공/실패/수정 사례, 성찰은 **[`AI_USAGE.md`](./AI_USAGE.md)** 를 참고하세요.

- **프로젝트 규칙:** [`CLAUDE.md`](./CLAUDE.md) (보안 불변식, 폴더 구조, 검증 명령어)
- **스킬:** [`.claude/skills/deploy-check/SKILL.md`](./.claude/skills/deploy-check/SKILL.md) (배포 전 5단계 자동 점검)
- **서브에이전트:** [`.claude/agents/security-reviewer.md`](./.claude/agents/security-reviewer.md) (읽기 전용 보안·RLS 리뷰어)
- **훅:** [`.claude/settings.json`](./.claude/settings.json) + [`.claude/hooks/post-edit-check.sh`](./.claude/hooks/post-edit-check.sh) (수정 시 시크릿/클라이언트 키 참조 차단)

---

## 배포

- **웹 앱:** **Vercel**에 배포 — https://snailbook.cloud/ (`main` 브랜치 푸시 시 자동 반영)
- **분리 백엔드 (`server/`):** **Render** Web Service + Cron Job ([`server/README.md`](./server/README.md))
- **CI:** GitHub Actions ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) — 웹 `eslint` + `tsc --noEmit`, `server/` `tsc --noEmit`
