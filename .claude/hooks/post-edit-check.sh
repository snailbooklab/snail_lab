#!/usr/bin/env bash
# Claude Code PostToolUse(Edit|Write) 훅
# 1) 수정된 파일에 API 키·시크릿·JWT가 실수로 하드코딩됐는지 검사 (발견 시 exit 2로 즉시 차단)
# 2) 공개 "use client" 컴포넌트의 supabase-admin 유입 및 타임존 하이드레이션 위험 경고
# 3) 점검 이력을 .git/claude-hook.log 에 기록 (워킹트리 오염 방지)

set -euo pipefail

PAYLOAD="$(cat || true)"
FILE_PATH="$(printf '%s' "$PAYLOAD" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
    ti = data.get("tool_input") or {}
    print(ti.get("file_path") or ti.get("path") or "")
except Exception:
    print("")
')"

if [[ -z "$FILE_PATH" || ! -f "$FILE_PATH" ]]; then
  exit 0
fi

# 검사 제외 경로 (락파일, 의존성, .git, 훅/스킬 정규식 정의 파일)
case "$FILE_PATH" in
  */node_modules/*|*/.git/*|*/.next/*|*/package-lock.json|*/.claude/hooks/*|*/.claude/skills/*)
    exit 0
    ;;
esac

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
LOG_FILE="$PROJECT_DIR/.git/claude-hook.log"
TIMESTAMP="$(date '+%Y-%m-%d %H:%M:%S')"

log_entry() {
  if [[ -d "$PROJECT_DIR/.git" ]]; then
    printf '[%s] %s | %s\n' "$TIMESTAMP" "$1" "$FILE_PATH" >> "$LOG_FILE"
  fi
}

# 1. 하드코딩 시크릿 패턴 검사 (차단)
SECRET_REGEX='(sk-[A-Za-z0-9_-]{20,}|eyJhbGciOi[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{35}|AKIA[0-9A-Z]{16}|ghp_[0-9A-Za-z]{36}|sbp_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)'
if grep -nE "$SECRET_REGEX" "$FILE_PATH" >/dev/null 2>&1; then
  log_entry "BLOCK:secret-pattern"
  echo "[post-edit-check] 차단: '$FILE_PATH'에서 API 키/시크릿 패턴이 감지되었습니다. 환경변수(.env.local / Vercel / Render)로 옮기세요." >&2
  exit 2
fi

# 2. TypeScript/React 클라이언트 안전성 경고 (비차단)
if [[ "$FILE_PATH" == *.ts || "$FILE_PATH" == *.tsx ]]; then
  if head -n 5 "$FILE_PATH" | grep -qE '^["'\'']use client["'\''];?'; then
    if grep -qE 'supabase-admin|SUPABASE_SERVICE_ROLE_KEY|OPENAI_ADMIN_API_KEY' "$FILE_PATH"; then
      log_entry "BLOCK:client-admin-leak"
      echo "[post-edit-check] 차단: 클라이언트 컴포넌트('$FILE_PATH')에서 서버 전용 키/supabase-admin 참조가 감지되었습니다." >&2
      exit 2
    fi

    if [[ "$FILE_PATH" == */app/* && "$FILE_PATH" != */app/admin/* ]]; then
      if grep -qE '\.(getFullYear|getMonth|getDate|toLocale(Date|Time)?String)\(' "$FILE_PATH"; then
        log_entry "WARN:timezone-hydration"
        echo "[post-edit-check] 주의: 공개 클라이언트 파일('$FILE_PATH')에서 로컬 타임존 날짜 메서드가 감지되었습니다. SSR/CSR 하이드레이션 불일치 방지를 위해 app/_lib/format.ts의 fmtDate() 사용을 검토하세요." >&2
      fi
    fi
  fi
fi

log_entry "PASS"
exit 0
