---
name: deploy-check
description: 달팽이 마음 뜰(snail_lab) 배포·푸시 전 lint, 타입체크, 시크릿 노출, Supabase RLS, 타임존 하이드레이션 위험을 일괄 점검합니다.
allowed-tools: Bash, Read, Grep, Glob
---

# 배포 전 일괄 점검 (`deploy-check`)

`main` 브랜치에 푸시하면 Vercel(`https://snailbook.cloud/`)과 GitHub Actions CI가 즉시 실행됩니다.  
아래 5단계를 순서대로 실행하고 통과/경고/실패 표로 보고하세요.

## 1. 웹 정적 검사 (CI 동일)

```bash
npm run lint
npx tsc --noEmit
```

- ESLint **error 0건**, TypeScript **error 0건**이어야 통과입니다(warning은 건수와 위치만 요약).

## 2. 별도 백엔드(`server/`) 타입체크

```bash
cd server && npm run typecheck
```

- 루트 `tsconfig.json`의 `exclude`에 `"server"`가 유지되고 있는지도 확인합니다.

## 3. 시크릿 및 `.env` 노출 스캔

```bash
git ls-files | grep -iE '(\.env($|\.)|secret|credential|key\.json|\.pem$)' || true
git grep -nE '(sk-[a-zA-Z0-9_-]{20,}|eyJhbGciOi|AIza[0-9A-Za-z_-]{35}|AKIA[0-9A-Z]{16}|ghp_[a-zA-Z0-9]{36}|sbp_[a-zA-Z0-9]{20,}|BEGIN PRIVATE KEY)' -- ':!.claude/*' || true
```

- `server/.env.example` 등 예시 파일을 제외한 `.env` 파일이나 실제 키 패턴이 잡히면 즉시 **FAIL**로 보고합니다.

## 4. Supabase RLS 정책 정합성 확인

`supabase/schema.sql`을 읽어 다음을 점검합니다.
- 모든 `create table` 대상에 `enable row level security`가 존재하는가?
- 관리자 전용 테이블(`schedules`, `notification_events`, `expo_push_tokens`, `vibe_students`, `google_oauth_connection`)에 `to public` / `anon` 정책이 없는가?
- 공개 테이블(`posts`, `lectures`, `course_evaluations`)의 공개 `select` 정책이 `status = 'PUBLISHED'`로 제한되어 있는가?

## 5. 공개 클라이언트 컴포넌트 점검

- `app/`(단, `app/admin/` 제외)의 `"use client"` 파일에서 `supabase-admin` import 또는 비공개 `process.env.*` 참조가 없는지 확인합니다.
- 공개 페이지의 날짜 포맷이 `new Date(iso).getFullYear()`/`toLocaleString()`을 직접 호출해 UTC(Vercel SSR) ↔ KST(브라우저) 하이드레이션 오류(`React error #418`)를 유발할 여지가 없는지 확인합니다.

## 출력 형식

| 단계 | 항목 | 결과 (PASS / WARN / FAIL) | 세부 내용 |
|---|---|---|---|
| 1 | Web lint & tsc | | |
| 2 | Server typecheck | | |
| 3 | Secret / `.env` scan | | |
| 4 | Supabase RLS | | |
| 5 | Client bundle & hydration | | |

FAIL 항목이 있으면 파일 경로·라인 번호·최소 수정안을 함께 제시하고, 코드를 임의로 변경하지 말고 보고를 먼저 마칩니다.
