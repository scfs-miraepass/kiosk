"use client";

import { AlertTriangle, Loader2 } from "lucide-react";

/**
 * 입력 화면의 상태 줄: 확인 중 → 오류 안내 → (기본 안내) 순으로 하나만 보여 준다.
 * 높이를 미리 잡아 두어 안내가 바뀌거나 사라져도 아래의 버튼·키패드가 움직이지 않는다.
 * 미가입·비밀번호 미설정 안내처럼 두 줄로 접히는 문장이 있어서 두 줄 높이(text-lg 2줄 + 여백)를 기준으로 잡는다.
 */
export function StatusLine({
  busy = false,
  busyText,
  error,
  hint,
}: {
  busy?: boolean;
  busyText?: string;
  error: string | null;
  /** 확인 중도 오류도 아닐 때 보여 줄 기본 안내 */
  hint?: string;
}) {
  return (
    <div className="flex min-h-18 items-center justify-center" role="status" aria-live="polite">
      {busy ? (
        <p className="flex items-center gap-2 text-lg font-semibold text-primary">
          <Loader2 className="size-5 shrink-0 animate-spin" />
          {busyText}
        </p>
      ) : error ? (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-destructive/10 px-4 py-2 text-lg font-semibold text-destructive">
          <AlertTriangle className="size-5 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p className="text-lg font-semibold text-slate-600">{hint}</p>
      ) : null}
    </div>
  );
}
