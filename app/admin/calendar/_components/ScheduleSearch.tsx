"use client";

import { useMemo, useState } from "react";
import { Spinner } from "../../../_components/spinner";
import { useAllSchedules } from "../_hooks/schedules";
import { searchSchedules, splitByMatch, type MatchRange } from "../_lib/scheduleSearch";
import { toISO, WEEKDAYS } from "../_lib/shared";

function fmtDate(iso: string, todayYear: number): string {
  const d = new Date(`${iso}T00:00:00`);
  const year = d.getFullYear() !== todayYear ? `${d.getFullYear()}년 ` : "";
  return `${year}${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

function Highlighted({ text, match }: { text: string; match: MatchRange | null }) {
  const [before, hit, after] = splitByMatch(text, match);
  return (
    <>
      {before}
      {hit && <mark className="rounded-sm bg-signal/15 px-0.5 text-inherit">{hit}</mark>}
      {after}
    </>
  );
}

/**
 * 일정 검색 — 전체 일정을 한 번 받아두고 브라우저에서 거른다(공백 무시·초성 검색, _lib/scheduleSearch).
 * 결과를 누르면 달력이 그 날짜로 이동한다.
 */
export function ScheduleSearch({ onPick }: { onPick: (iso: string) => void }) {
    const [query, setQuery] = useState("");
    const [focused, setFocused] = useState(false);
    const today = useMemo(() => new Date(), []);
    const todayIso = toISO(today);
    const active = query.trim().length > 0;
    // 검색창에 손을 대는 순간 받아두면 첫 글자를 칠 때 바로 결과가 나온다.
    const { data, isPending, isError, error } = useAllSchedules(focused || active);

    const hits = useMemo(() => (active && data ? searchSchedules(data, query, todayIso) : []), [active, data, query, todayIso]);
    const upcoming = hits.filter((h) => h.item.date >= todayIso);
    const past = hits.filter((h) => h.item.date < todayIso);

    function pick(iso: string) {
        setQuery("");
        onPick(iso);
    }

    const group = (label: string, items: typeof hits) =>
        items.length === 0 ? null : (
            <li>
                <p className="mt-3 mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-slate">{label} {items.length}건</p>
                <ul className="flex flex-col gap-1.5">
                    {items.map((h) => (
                        <li key={h.item.id}>
                            <button
                                onClick={() => pick(h.item.date)}
                                className="w-full rounded-[14px] border-l-[2.5px] border-signal bg-white px-4 py-3 text-left transition-colors hover:bg-cream"
                            >
                                <p className={`text-[12px] font-semibold ${h.item.date < todayIso ? "text-slate" : "text-signal"}`}>
                                    {fmtDate(h.item.date, today.getFullYear())}
                                </p>
                                <p className="text-[15px] font-semibold leading-snug text-ink">
                                    <Highlighted text={h.item.title} match={h.titleMatch} />
                                </p>
                                {h.item.memo && (
                                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-slate">
                                        <Highlighted text={h.item.memo} match={h.memoMatch} />
                                    </p>
                                )}
                            </button>
                        </li>
                    ))}
                </ul>
            </li>
        );

    return (
        <div className="mt-8">
            <label className="flex items-center gap-3 rounded-[18px] border border-ink/25 bg-white px-4 py-3 focus-within:border-ink/60">
                <span aria-hidden>🔍</span>
                <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onFocus={() => setFocused(true)}
                    placeholder="일정 검색 — 제목·메모, 띄어쓰기 무시, 초성(ㅎㅂㅊ)도 됩니다"
                    className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-dust"
                    autoComplete="off"
                />
                {query && (
                    <button onClick={() => setQuery("")} className="text-[13px] text-slate hover:text-ink" aria-label="지우기">
                        ✕
                    </button>
                )}
            </label>
            {active && (
                <div className="mt-3 max-h-[420px] overflow-y-auto rounded-[20px] bg-lifted p-4 shadow-card ring-1 ring-ink/[0.06]">
                    {isPending ? (
                        <div className="flex justify-center py-8"><Spinner size={32} /></div>
                    ) : isError ? (
                        <p className="py-6 text-center text-[14px] text-slate">일정을 불러오지 못했습니다 — {(error as Error).message}</p>
                    ) : hits.length === 0 ? (
                        <p className="py-6 text-center text-[14px] text-slate">&quot;{query.trim()}&quot;에 맞는 일정이 없습니다.</p>
                    ) : (
                        <ul className="flex flex-col">
                            {group("다가오는 일정", upcoming)}
                            {group("지난 일정", past)}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}
