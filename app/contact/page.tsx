"use client";

import { useState } from "react";
import { Arrow, Eyebrow, Section } from "../_components/ui";
import { Reveal } from "../_components/reveal";

const TYPES = ["개인·학부모", "기관·학교 출강", "협업 제안"];

const channels = [
  { label: "카카오톡 아이디", value: "cmss88" },
  { label: "이메일", value: "cmss88@hanmail.net" },
  { label: "인스타그램 DM", value: "@choimiseon.book" },
];

const CONTACT_EMAIL = "cmss88@hanmail.net";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [type, setType] = useState(TYPES[0]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittedText, setSubmittedText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const mailtoHref = submittedText
    ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`[달팽이 마음 뜰] ${type} 문의 — ${name.trim()}`)}&body=${encodeURIComponent(submittedText)}`
    : "#";

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim() || !contact.trim() || !message.trim()) {
      setError("이름, 연락처, 문의 내용을 모두 입력해 주세요.");
      return;
    }
    setError(null);
    const composed = [
      `[문의 유형] ${type}`,
      `[이름] ${name.trim()}`,
      `[연락처] ${contact.trim()}`,
      "",
      message.trim(),
    ].join("\n");
    setSubmittedText(composed);

    try {
      await navigator.clipboard.writeText(composed);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  async function handleCopy() {
    if (!submittedText) return;
    try {
      await navigator.clipboard.writeText(submittedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("클립보드 복사에 실패했습니다. 아래 이메일 보내기 버튼을 이용해 주세요.");
    }
  }

  function handleReset() {
    setName("");
    setContact("");
    setType(TYPES[0]);
    setMessage("");
    setError(null);
    setSubmittedText(null);
    setCopied(false);
  }

  return (
    <Section className="pt-36 sm:pt-44">
      <Reveal stagger className="grid grid-cols-1 gap-14 lg:grid-cols-[1fr_1.1fr]">
        {/* Left — intro + channels */}
        <div>
          <Eyebrow>강의문의</Eyebrow>
          <h1 className="display mt-6 text-[40px] leading-[1.02] sm:text-[56px]">
            어떤 이야기든
            <br />
            환영합니다.
          </h1>
          <p className="mt-6 max-w-[44ch] text-[18px] leading-[1.55] text-slate">
            강의 문의부터 기관·학교 출강, 협업 제안까지. 아래에서 문의 양식을 작성하면
            이메일로 바로 보내거나 카카오톡에 붙여넣을 수 있게 정리해 드립니다.
          </p>

          <div className="mt-10 space-y-3">
            {channels.map((c) => (
              <div
                key={c.label}
                className="flex items-center justify-between rounded-[20px] bg-lifted px-6 py-4 shadow-card"
              >
                <span className="text-[14px] text-slate">{c.label}</span>
                <span className="text-[16px] font-medium">{c.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right — form */}
        <div className="rounded-stadium bg-lifted p-8 shadow-card sm:p-12">
          {submittedText ? (
            <div className="space-y-6">
              <div>
                <p className="text-[14px] font-bold tracking-[0.02em] text-signal">
                  {copied ? "문의 내용이 클립보드에 복사되었습니다" : "문의 내용이 준비되었습니다"}
                </p>
                <p className="mt-2 text-[15px] leading-[1.6] text-slate">
                  이메일 앱으로 바로 발송하거나, 복사된 내용을 카카오톡(ID: cmss88)으로
                  보내주시면 영업일 기준 1~2일 내에 답변드립니다.
                </p>
              </div>
              <pre className="whitespace-pre-wrap rounded-[16px] border border-ink/15 bg-white p-4 font-sans text-[14px] leading-[1.6] text-ink">
                {submittedText}
              </pre>
              {error && <p className="text-[14px] text-mc-red">{error}</p>}
              <div className="flex flex-col gap-3 sm:flex-row">
                <a
                  href={mailtoHref}
                  className="flex flex-1 items-center justify-center gap-2 rounded-[20px] bg-ink px-6 py-4 text-[15px] font-medium text-cream transition-transform active:scale-[0.98]"
                >
                  이메일로 보내기 <Arrow className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="rounded-[20px] border border-ink/20 bg-white px-5 py-4 text-[15px] font-medium text-ink transition-colors hover:border-ink/45"
                >
                  {copied ? "복사됨!" : "다시 복사"}
                </button>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="text-[14px] text-slate underline underline-offset-4 hover:text-ink"
              >
                새 문의 작성하기
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              <Field label="이름">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="성함을 입력해 주세요"
                  className="input"
                  required
                />
              </Field>
              <Field label="연락처">
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="이메일 또는 전화번호"
                  className="input"
                  required
                />
              </Field>

              <div>
                <label className="mb-2.5 block text-[14px] font-medium text-ink">문의 유형</label>
                <div className="flex flex-wrap gap-2">
                  {TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`rounded-pill px-5 py-2 text-[14px] font-medium transition-colors ${
                        type === t
                          ? "bg-ink text-cream"
                          : "bg-white text-ink border border-ink/15 hover:border-ink/40"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <Field label="내용">
                <textarea
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="문의하실 내용을 자유롭게 작성해 주세요"
                  className="input resize-none"
                  required
                />
              </Field>

              {error && <p className="text-[14px] text-mc-red">{error}</p>}

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-[20px] bg-ink px-6 py-4 text-[16px] font-medium tracking-[-0.02em] text-cream transition-transform active:scale-[0.98]"
              >
                문의 내용 정리·보내기 <Arrow className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </Reveal>

      <style>{`
        .input {
          width: 100%;
          border-radius: 16px;
          border: 1px solid rgba(20,20,19,0.15);
          background: #fff;
          padding: 14px 18px;
          font-size: 16px;
          outline: none;
          transition: border-color .15s;
        }
        .input::placeholder { color: var(--color-dust); }
        .input:focus { border-color: rgba(20,20,19,0.5); }
      `}</style>
    </Section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-2.5 block text-[14px] font-medium text-ink">{label}</label>
      {children}
    </div>
  );
}
