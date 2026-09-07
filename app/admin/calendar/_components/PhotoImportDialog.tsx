"use client";

import { useRef, useState } from "react";
import { Spinner } from "../../../_components/spinner";
import type { DraftEvent, ScheduleExtraction } from "../../../api/schedules/_lib/extractScheduleImage";
import { parseScheduleImages } from "../_actions/parseImage";
import { useCreateSchedulesBulk } from "../_hooks/schedules";
import { downscaleImage } from "../_lib/downscaleImage";
import {
  DEFAULT_REMINDER_HOUR,
  DEFAULT_REMINDER_MINUTE,
  formatAmPmTime,
  isValidIsoDate,
  pad,
  reminderIsoFor,
} from "../_lib/shared";
import { CustomSelect } from "./CustomSelect";

const MAX_FILES = 5;
/** 비용 표시용 환율 — 정확할 필요 없이 "대략 얼마" 감만 주면 된다. */
const KRW_PER_USD = 1400;

type DraftRow = {
  key: number;
  include: boolean;
  date: string;
  title: string;
  time: string;
  memo: string;
  confidence: DraftEvent["confidence"] | "manual";
};

const CONFIDENCE_LABEL: Record<DraftRow["confidence"], { text: string; cls: string }> = {
  high: { text: "확신", cls: "bg-emerald-100 text-emerald-800" },
  medium: { text: "확인 필요", cls: "bg-amber-100 text-amber-800" },
  low: { text: "불확실", cls: "bg-rose-100 text-rose-800" },
  manual: { text: "직접 입력", cls: "bg-ink/10 text-ink" },
};

let nextKey = 1;

function rowsFromExtraction(events: DraftEvent[]): DraftRow[] {
  return events.map((e) => ({
    key: nextKey++,
    // 날짜를 못 읽은 항목은 사람이 채우기 전엔 등록 대상에서 빼둔다.
    include: !!e.date,
    date: e.date ?? "",
    title: e.title,
    time: e.time ?? "",
    memo: e.memo ?? "",
    confidence: e.confidence,
  }));
}

/**
 * 일정표 사진 → Claude 초안 → 사람이 확인·수정 → 일괄 등록.
 * 초안은 절대 그대로 저장되지 않는다: 체크된 행 중 날짜·제목이 있는 것만 "등록"을 눌러야 들어간다.
 */
export function PhotoImportDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** 등록이 끝나면 첫 일정 날짜(YYYY-MM-DD)를 알려준다 — 달력을 그 날로 옮기는 용도. */
  onSaved: (firstDate: string | null) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [hint, setHint] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<ScheduleExtraction | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [remindEnabled, setRemindEnabled] = useState(true);
  const [remindHour, setRemindHour] = useState(DEFAULT_REMINDER_HOUR);
  const [remindMinute, setRemindMinute] = useState(DEFAULT_REMINDER_MINUTE);
  const bulk = useCreateSchedulesBulk();

  if (!open) return null;

  function reset() {
    setFiles([]);
    setHint("");
    setResult(null);
    setRows([]);
    setAnalyzing(false);
  }

  function close() {
    if (analyzing || bulk.isPending) return;
    reset();
    onClose();
  }

  function onPickFiles(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith("image/"));
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_FILES));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function analyze() {
    if (files.length === 0) return;
    setAnalyzing(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append("images", await downscaleImage(f));
      if (hint.trim()) fd.append("hint", hint.trim());
      const res = await parseScheduleImages(fd);
      setResult(res);
      setRows(rowsFromExtraction(res.events));
    } catch (err) {
      alert(`분석 실패: ${(err as Error).message}`);
    } finally {
      setAnalyzing(false);
    }
  }

  function patchRow(key: number, patch: Partial<DraftRow>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows((prev) => [
      ...prev,
      { key: nextKey++, include: true, date: "", title: "", time: "", memo: "", confidence: "manual" },
    ]);
  }

  const ready = rows.filter((r) => r.include && isValidIsoDate(r.date) && r.title.trim());
  const blocked = rows.filter((r) => r.include && !(isValidIsoDate(r.date) && r.title.trim()));

  async function save() {
    if (ready.length === 0) return;
    try {
      const res = await bulk.mutateAsync(
        ready.map((r) => ({
          date: r.date,
          title: r.title.trim(),
          memo: [r.time.trim(), r.memo.trim()].filter(Boolean).join(" · ") || undefined,
          remindAt: remindEnabled ? reminderIsoFor(r.date, remindHour, remindMinute) : null,
        })),
      );
      alert(
        res.skipped > 0
          ? `${res.created}건 등록했습니다. (이미 있는 일정 ${res.skipped}건 건너뜀)`
          : `${res.created}건 등록했습니다.`,
      );
      const firstDate = ready.map((r) => r.date).sort()[0] ?? null;
      reset();
      onSaved(firstDate);
    } catch (err) {
      alert(`등록 실패: ${(err as Error).message}`);
    }
  }

  const costKrw = result?.cost_usd != null ? Math.round(result.cost_usd * KRW_PER_USD) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-6" onClick={close}>
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[28px] bg-cream shadow-card sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="사진으로 일정 가져오기"
      >
        <div className="flex items-center justify-between border-b border-ink/10 px-6 py-4">
          <h2 className="text-[18px] font-semibold text-ink">📷 사진으로 일정 가져오기</h2>
          <button onClick={close} className="rounded-pill px-3 py-1 text-[13px] text-slate hover:bg-ink/5 hover:text-ink">
            닫기
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {!result ? (
            <div className="flex flex-col gap-4">
              <p className="text-[14px] leading-[1.5] text-slate">
                일정표·공문·카톡 캡처 등 어떤 형태든 됩니다. 일정이 여러 개 섞여 있어도 각각 읽어서 초안을 만들고,
                등록 전에 하나씩 확인·수정할 수 있습니다. (최대 {MAX_FILES}장)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => onPickFiles(e.target.files)}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={files.length >= MAX_FILES}
                className="rounded-[16px] border border-dashed border-ink/30 bg-white px-4 py-6 text-[14px] font-medium text-ink transition-colors hover:border-ink/60 disabled:opacity-50"
              >
                {files.length === 0 ? "사진 선택 / 촬영" : "사진 더 추가"}
              </button>
              {files.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={URL.createObjectURL(f)} alt="" className="h-24 w-24 rounded-[12px] object-cover ring-1 ring-ink/10" />
                      <button
                        onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                        className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-[12px] text-cream"
                        aria-label="사진 제거"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <textarea
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="덧붙일 설명 (선택) — 예: 9월 ○○교육청 강의 일정표, 매주 화요일 수업"
                rows={2}
                className="w-full rounded-[14px] border border-ink/25 bg-white px-4 py-2.5 text-[14px] text-ink outline-none placeholder:text-dust focus:border-ink/60"
              />
              <button
                onClick={analyze}
                disabled={files.length === 0 || analyzing}
                className="flex items-center justify-center gap-2 rounded-[20px] bg-ink px-4 py-3 text-[14px] font-medium text-cream transition-transform active:scale-[0.97] disabled:opacity-50"
              >
                {analyzing ? (
                  <>
                    <Spinner size={18} /> 사진을 읽는 중… (수십 초 걸릴 수 있어요)
                  </>
                ) : (
                  "일정 초안 만들기"
                )}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] text-slate">
                  {rows.length === 0 ? "읽어낸 일정이 없습니다. 직접 추가하거나 다른 사진으로 시도하세요." : `${rows.length}건을 읽었습니다. 확인 후 등록하세요.`}
                </p>
                {costKrw != null && (
                  <span className="text-[12px] text-dust">
                    분석 비용 약 {costKrw}원 · {result.model}
                  </span>
                )}
              </div>
              {result.notes && (
                <p className="rounded-[14px] bg-amber-50 px-4 py-3 text-[13px] leading-[1.5] text-amber-900 ring-1 ring-amber-200">
                  ⚠️ {result.notes}
                </p>
              )}

              <ul className="flex flex-col gap-3">
                {rows.map((r) => {
                  const badge = CONFIDENCE_LABEL[r.confidence];
                  const invalid = r.include && !(isValidIsoDate(r.date) && r.title.trim());
                  return (
                    <li
                      key={r.key}
                      className={`rounded-[16px] bg-white p-4 ring-1 ${invalid ? "ring-rose-300" : r.include ? "ring-ink/10" : "ring-ink/5 opacity-60"}`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={r.include}
                          onChange={(e) => patchRow(r.key, { include: e.target.checked })}
                          className="mt-2 h-4 w-4 accent-ink"
                          aria-label="등록 대상"
                        />
                        <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-[150px_1fr]">
                          <input
                            type="date"
                            value={r.date}
                            onChange={(e) => patchRow(r.key, { date: e.target.value })}
                            className={`rounded-[12px] border bg-white px-3 py-2 text-[14px] text-ink outline-none focus:border-ink/60 ${r.date ? "border-ink/25" : "border-rose-300"}`}
                          />
                          <input
                            value={r.title}
                            onChange={(e) => patchRow(r.key, { title: e.target.value })}
                            placeholder="제목"
                            className="rounded-[12px] border border-ink/25 bg-white px-3 py-2 text-[14px] text-ink outline-none placeholder:text-dust focus:border-ink/60"
                          />
                          <input
                            value={r.time}
                            onChange={(e) => patchRow(r.key, { time: e.target.value })}
                            placeholder="시간 (선택)"
                            className="rounded-[12px] border border-ink/25 bg-white px-3 py-2 text-[13px] text-ink outline-none placeholder:text-dust focus:border-ink/60"
                          />
                          <input
                            value={r.memo}
                            onChange={(e) => patchRow(r.key, { memo: e.target.value })}
                            placeholder="메모 (선택)"
                            className="rounded-[12px] border border-ink/25 bg-white px-3 py-2 text-[13px] text-ink outline-none placeholder:text-dust focus:border-ink/60"
                          />
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                          <span className={`rounded-pill px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.text}</span>
                          <button
                            onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                            className="text-[12px] text-slate hover:text-signal"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                      {invalid && (
                        <p className="mt-2 text-[12px] text-rose-700">날짜와 제목을 채워야 등록할 수 있어요. (등록에서 빼려면 체크 해제)</p>
                      )}
                    </li>
                  );
                })}
              </ul>

              <button onClick={addRow} className="self-start text-[13px] font-medium text-ink underline decoration-ink/40 underline-offset-4">
                + 직접 추가
              </button>

              <div className="rounded-[16px] bg-white p-4 ring-1 ring-ink/10">
                <button
                  onClick={() => setRemindEnabled((v) => !v)}
                  className={`flex w-full items-center justify-between rounded-[14px] border px-4 py-2.5 text-[14px] font-medium transition-colors ${
                    remindEnabled ? "border-transparent bg-signal text-cream" : "border-ink/25 bg-white text-ink"
                  }`}
                >
                  <span>🔔 등록하는 일정 전부 당일 {formatAmPmTime(remindHour, remindMinute)} 알림</span>
                  <span className="text-[12px]">{remindEnabled ? "켜짐" : "꺼짐"}</span>
                </button>
                {remindEnabled && (
                  <div className="mt-2 flex gap-2">
                    <CustomSelect
                      className="w-[84px]"
                      items={[
                        { label: "오전", value: "AM" as const },
                        { label: "오후", value: "PM" as const },
                      ]}
                      value={remindHour < 12 ? "AM" : "PM"}
                      onChange={(period) => {
                        const h12 = remindHour % 12 === 0 ? 12 : remindHour % 12;
                        setRemindHour((h12 % 12) + (period === "PM" ? 12 : 0));
                      }}
                    />
                    <CustomSelect
                      className="flex-1"
                      items={Array.from({ length: 12 }, (_, i) => i + 1).map((h) => ({ label: `${h}시`, value: h }))}
                      value={remindHour % 12 === 0 ? 12 : remindHour % 12}
                      onChange={(h12) => setRemindHour((h12 % 12) + (remindHour >= 12 ? 12 : 0))}
                    />
                    <CustomSelect
                      className="flex-1"
                      items={Array.from({ length: 12 }, (_, i) => i * 5).map((m) => ({ label: `${pad(m)}분`, value: m }))}
                      value={remindMinute - (remindMinute % 5)}
                      onChange={(m) => setRemindMinute(m)}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {result && (
          <div className="flex items-center gap-2 border-t border-ink/10 px-6 py-4">
            <button
              onClick={() => {
                setResult(null);
                setRows([]);
              }}
              disabled={bulk.isPending}
              className="rounded-[20px] border border-ink/25 px-4 py-2.5 text-[14px] text-ink transition-colors hover:border-ink/50 disabled:opacity-50"
            >
              ← 다시 고르기
            </button>
            <button
              onClick={save}
              disabled={ready.length === 0 || blocked.length > 0 || bulk.isPending}
              className="flex flex-1 items-center justify-center gap-2 rounded-[20px] bg-ink px-4 py-2.5 text-[14px] font-medium text-cream transition-transform active:scale-[0.97] disabled:opacity-50"
            >
              {bulk.isPending ? <Spinner size={18} /> : null}
              {ready.length > 0 ? `${ready.length}건 등록` : "등록할 일정을 선택하세요"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
