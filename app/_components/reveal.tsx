"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Fades/slides its content in when it scrolls into view.
 * - `stagger`: children animate one after another instead of the wrapper as a whole.
 * - `delay`: extra delay (ms) before this block starts.
 * Respects `prefers-reduced-motion` (handled in globals.css).
 */
export function Reveal({
  children,
  className = "",
  delay = 0,
  stagger = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  stagger?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      // threshold는 "요소 전체 면적 중 화면에 보이는 비율"이다. 블로그 목록처럼 화면보다 훨씬 긴
      // 요소는 아무리 스크롤해도 그 비율이 몇 %를 못 넘겨서 0.12 같은 값으론 영영 안 켜진다
      // (모바일에서 글 목록이 통째로 투명하게 남던 원인). 1px이라도 보이면 켜지도록 0으로 둔다.
      { threshold: 0, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={`${stagger ? "reveal-stagger" : "reveal"} ${shown ? "reveal-in" : ""} ${className}`}
    >
      {children}
    </div>
  );
}
