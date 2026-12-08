# AI 협업 활용 기록 — 달팽이 마음 뜰 (`snail_lab`)

> **작성 기준:** 2026-07-22 ~ 2026-09-07 1차 개발·실서비스 운영(총 45커밋, 다수 커밋에 `Co-Authored-By: Claude` 및 `Claude-Session` 이력 포함)과 2026-12-08 최종 점검·`.claude/` 협업 규칙 체계화 과정을 사실 기반으로 정리했습니다.  
> **개발자 참고:** Git 이력의 `Kwon812`(35커밋)와 `gwondohyeong`(10커밋)은 동일 개발자 계정(`tre723@naver.com`)이며, 본 프로젝트는 1인 강사 실사용을 위해 개인이 단독 기획·개발했습니다.

---

## 1. 선택한 AI 기능 (6개 중 4개 선택)

| 선택 | 기능 | 저장소 경로 | 핵심 역할 |
| :---: |---|---|---|
| ✔ | **CLAUDE.md** | [`CLAUDE.md`](./CLAUDE.md) (+ [`AGENTS.md`](./AGENTS.md)) | 프로젝트 규칙·아키텍처·보안 불변식·검증 명령어 상시 주입 |
| ✔ | **스킬 (Skill)** | [`.claude/skills/deploy-check/SKILL.md`](./.claude/skills/deploy-check/SKILL.md) | 푸시 전 lint·타입체크·시크릿·RLS·하이드레이션 5단계 일괄 점검 |
| ✔ | **서브에이전트** | [`.claude/agents/security-reviewer.md`](./.claude/agents/security-reviewer.md) | `Write`/`Edit`/`Bash`를 차단한 읽기 전용 보안·RLS 리뷰어 |
| ✔ | **훅 (Hook)** | [`.claude/settings.json`](./.claude/settings.json), [`.claude/hooks/post-edit-check.sh`](./.claude/hooks/post-edit-check.sh) | 파일 수정 직후 시크릿 유출·클라이언트 키 참조 자동 차단 및 로그 기록 |

---

## 2. 각 기능을 선택한 이유와 도움

### ① `CLAUDE.md`
초기에는 Next.js 16이 생성한 `@AGENTS.md` 한 줄만 있어, 새 세션을 열 때마다 "알림은 저장 전에 1차 필터링한다", "`server/`는 별도 Render 패키지라 루트 `tsconfig.json`에서 제외한다", "`DESIGN.md`가 아니라 `app/globals.css`가 현재 에메랄드 토큰 원본이다" 같은 제약을 매번 설명해야 했습니다.  
`CLAUDE.md`에 기술 스택, `_actions/_queries/_hooks/_lib` 폴더 규칙, 6가지 보안·도메인 불변 규칙, CI 검증 명령어를 정리하면서 반복 설명 비용이 줄고 기존 컨벤션에서 어긋나는 코드 생성을 사전에 막을 수 있었습니다.

### ② 스킬 (`deploy-check`)
`main`에 푸시하면 Vercel 프로덕션 배포(`https://snailbook.cloud/`)가 바로 돌기 때문에, 푸시 전마다 웹 `eslint`·`tsc --noEmit`, `server/` 타입체크, `.env`/API 키 노출 스캔, `schema.sql` RLS 점검을 반복해야 했습니다.  
실제로 과거에 `server/` 분리 직후 루트 타입체크가 깨져 Vercel 빌드가 실패(`9ac3264`)하거나, `schema.sql`의 `posts`/`lectures` RLS 정책이 `README` 설명과 달라진 일이 있었습니다.  
이 5단계 절차를 `.claude/skills/deploy-check/SKILL.md` 스킬로 표준화해 한 번의 호출로 동일한 체크표 결과를 얻도록 했습니다.

### ③ 서브에이전트 (`security-reviewer`)
이 프로젝트는 `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_ADMIN_API_KEY`, `ANTHROPIC_API_KEY`, Google OAuth `refresh_token`, 수강생 전화번호(`vibe_students`), 가로챈 카톡 알림(`notification_events`) 등 민감한 자산이 많습니다.  
코드를 작성하는 메인 세션과 분리된 시각으로 검토하되, 리뷰 과정에서 임의로 파일을 고치거나 쉘 명령을 실행하지 않도록 `tools: Read, Grep, Glob`과 `disallowedTools: Write, Edit, Bash`로 권한을 제한했습니다.  
역할과 권한을 분리하니 "수정 없이 심각도별(`[HIGH]`/`[MEDIUM]`/`[LOW]`) 리포트"만 깔끔하게 받아 사람이 우선순위를 판단하기 좋았습니다.

### ④ 훅 (`PostToolUse` — `post-edit-check.sh`)
실서비스 공개 저장소이므로 API 키나 JWT가 실수로 커밋되거나 `"use client"` 파일에 `supabase-admin`이 섞여 들어가는 사고를 가장 경계했습니다.  
`PostToolUse(Edit|Write)` 훅을 걸어 파일이 저장되는 즉시 정규식으로 시크릿 패턴과 클라이언트 관리자 키 참조를 검사하고, 위반 시 `exit 2`로 차단하도록 구성했습니다.  
또한 공개 클라이언트 파일에서 로컬 타임존 날짜 메서드(`getFullYear` 등)가 감지되면 `fmtDate()` 사용을 안내하고, 점검 기록을 워킹트리를 더럽히지 않는 `.git/claude-hook.log`에 남깁니다.

---

## 3. 선택하지 않은 기능과 이유

- **플러그인 (Plugin):** 1인 프로젝트 1개 저장소 안에서만 쓰는 규칙·스킬·에이전트·훅이라 외부 배포용 플러그인으로 패키징할 필요가 없었습니다.
- **멀티에이전트 (Multi-agent):** 프런트·백엔드·DB를 1인이 순차 개발·운영하는 규모에서 여러 에이전트를 병렬 조율하는 것은 컨텍스트 비용과 충돌 위험이 커, 단일 세션 + 읽기 전용 보안 리뷰어 1개 구성이 더 효율적이었습니다.

---

## 4. 효과가 있었던 사례 (실제 커밋 기반)

### 사례 1 — 홈 화면 LCP 20.8s 성능 병목 해결 및 설정 버그 발견 (`719944b`, `9325f23`, 2026-08-28)
- **요청/목표:** 홈 화면 로딩이 지나치게 느린 원인(LCP 20.8초)을 찾아 이미지 최적화를 적용하고, 외부 이미지도 함께 정리해 달라고 요청.
- **AI 협업 결과:**
  1. 2.1MB 원본 PNG 프로필 이미지를 800px(1.2MB)로 다운스케일하고, 일반 `<img>`를 `next/image`(`fill`, `sizes="320px"`, `priority`)로 교체해 WebP/AVIF 자동 변환과 preload를 적용(`719944b`).
  2. 소개 벤토 이미지·Supabase 블로그 썸네일(최대 462KB)도 `next/image`로 전환하고 `images.remotePatterns` 등록(`9325f23`).
  3. 작업 도중 **`next.config`에서 `module.exports`가 `export default` 설정을 덮어써 `serverActions.bodySizeLimit(10MB)`이 무효화되던 숨은 버그**까지 함께 발견해 단일 설정으로 병합.
- **효과:** 단순 이미지 태그 교체에 그치지 않고 배포 설정의 덮어쓰기 버그까지 동시에 해소함.

### 사례 2 — Claude 비전 기반 일정표 사진 → 일정 초안 자동 추출 (`ce30fcf`, 2026-09-07)
- **요청/목표:** 모바일 앱과 관리자 캘린더에서 일정표 사진(최대 5장)을 올리면 일정 목록 초안을 추출해 검토 후 일괄 등록하는 기능 구현.
- **AI 협업 결과:** `/api/schedules/parse-image`(Supabase Bearer 토큰 인증 + Zod 검증, 저장은 사용자 확인 후 RLS 경로로 처리), 중복 날짜+제목 건너뛰는 `createSchedulesBulk`, 호출 비용 표시, 서버 없이 단독 검증 가능한 `scripts/parse-schedule-image.mjs`까지 일관된 구조로 구현.

---

## 5. 기대와 달랐던 사례와 수정 과정 (실제 커밋 기반)

### 사례 1 — 백엔드 분리 직후 Vercel 프로덕션 빌드 실패 (`33b071c` → `9ac3264`, 2026-08-10)
- **기대와 달랐던 점:** OpenAI Admin 키 격리를 위해 발급/회수 로직을 `server/`(Express + TS, Render 배포용)로 분리(`33b071c`)했으나, 푸시 후 **Vercel 빌드가 `Cannot find module 'express'` 오류로 실패**.
- **원인:** 루트 `tsconfig.json`의 `include` 패턴(`"**/*.ts"`)이 별도 패키지인 `server/`까지 포함해, 루트 `node_modules`에 없는 `express`를 타입체크했기 때문.
- **수정 과정:** 루트 `tsconfig.json`의 `exclude`에 `"server"`를 추가(`9ac3264`)하고, 이후 GitHub Actions CI(`2343a81`)에서 웹과 `server/`의 타입체크를 분리 실행하도록 고정. `CLAUDE.md` 불변 규칙과 `deploy-check` 스킬에도 재발 방지 항목으로 반영.

### 사례 2 — 자동 백업 기능의 0.8초 디바운스 레이스 컨디션 (`b21f488` → `bc3b9b3`, 2026-09-04)
- **기대와 달랐던 점:** 블로그 발행 실패 시 글이 사라지지 않도록 0.8초 디바운스 `localStorage` 자동 백업을 도입(`b21f488`)했으나, **발행에 성공했는데도 편집 화면에 복구 배너가 다시 뜨는 문제** 발생.
- **원인:** 마지막 타이핑 후 0.8초 이내에 발행이 완료되면, 발행 성공 시 백업을 지운 **뒤에** 예약되어 있던 디바운스 타이머가 실행되어 `localStorage`에 글을 되살림.
- **수정 과정:** 타이머 예약 시각이 마지막 성공 저장 시각보다 앞선 경우 쓰기를 건너뛰도록 조건을 추가(`bc3b9b3`)해 해결.

### 사례 3 — OpenAI 키 폐기 방식 오판 (`0f7e778` → `7ed05f6`, 2026-08-08)
- **기대와 달랐던 점:** 수강생 API 키를 폐기할 때 OpenAI 프로젝트를 `archive`하면 키도 같이 막힐 것으로 기대했으나, 실제로는 **Service Account 소속 API 키가 계속 살아있는 문제** 확인.
- **수정 과정:** 삭제·재발급·예산초과 차단·롤백 모든 지점을 `revokeOpenAIAccess`(Service Account `DELETE` 선행 → 프로젝트 `archive` 순서)로 교체하고, 실패 시 UI 경고를 노출해 "폐기된 줄 알았는데 키가 살아있는" 상황을 차단(`7ed05f6`).

---

## 6. AI 결과를 사람이 직접 검토하고 고친 사례

1. **일정표 사진 추출 UX 조정 (`ec2629e`, 2026-09-07):** AI가 초기 구현(`ce30fcf`)에서 날짜·제목·`time` 필드를 깔끔하게 분리해 주었지만, 실제 강사의 캘린더 사용 습관상 시간 입력칸이 따로 있으면 확인·수정이 번거로웠습니다. 직접 검토 후 스키마에서 `time` 필드를 제거하고 프롬프트가 `'10:00 ○○초 강의'` 형태로 제목 앞에 시각을 붙이도록 수정했습니다.
2. **예산 감시 크론 예외 삼킴 제거 및 응답 파싱 보완 (`9959854`, 2026-08-08):** 초기 크론 코드에서 `archive` 실패를 `catch`가 조용히 삼켜 실패한 학생도 `BLOCKED`로 오표시될 수 있었고, OpenAI Costs API 응답을 배열이 아닌 `{ data: [...] }` 래퍼로 파싱해야 했습니다. 동시 요청 이중발급을 막기 위한 `PENDING → ISSUING` 원자적 락도 OpenAI 호출 전으로 앞당겼습니다.
3. **최종 배포 점검 결함 수정 (2026-12-08):** 배포 사이트(`https://snailbook.cloud/`)를 비로그인으로 전수 확인하며 발견한 ① `/resources` 콘솔 `React error #418`(UTC SSR ↔ KST 브라우저 `fmtDate` 타임존 불일치), ② `/contact` 문의 폼의 `preventDefault()` 미동작 및 초기 버튼 상태 불일치(`"개인 수강"`), ③ `supabase/schema.sql`의 `posts`/`lectures` `using (true)` RLS 정책 불일치를 직접 검토·수정했습니다.

---

## 7. 느낀 점과 다음에 달리 할 점

AI 코딩 도구는 기능 구현과 성능 진단 속도를 획기적으로 높여 주지만, **외부 API의 실제 동작(OpenAI Service Account 폐기, Costs API 래퍼), 비동기 타이밍(0.8초 디바운스), 운영 환경 차이(Vercel UTC vs 한국 KST)**는 코드만 그럴듯해 보여도 실제 배포에서 쉽게 어긋난다는 것을 체감했습니다.  
특히 초반에 `CLAUDE.md`와 `.claude/` 자동 점검을 비워 둔 채 빠르게 기능을 늘리다 보니, `README` 누락이나 빌드 설정 충돌을 사후에 수습하는 비용이 컸습니다.  
다음 프로젝트에서는 첫 커밋 시점에 `CLAUDE.md`의 보안·환경 불변 규칙과 시크릿 차단 훅, `deploy-check` 스킬을 먼저 세팅하고, 기능 추가마다 배포 URL을 시크릿 창과 개발자 도구 콘솔로 바로 검증하는 습관을 들이겠습니다.
