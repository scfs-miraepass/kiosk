"use client";

import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, Loader2, LockKeyhole, Wallet, X } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import { useIdleTimer } from "@/hooks/use-idle-timer";
import { api, ClientApiError } from "@/lib/fetcher";
import { candidateHonorific, formatPoint } from "@/lib/format";
import { playEffect, speak, stopVoice, VOICE } from "@/lib/kiosk-sound";
import type { PointBalance, TeacherOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { type IdentifyMode, IdentifyModeTabs } from "./mode-tabs";
import { NumericKeypad } from "./numeric-keypad";
import { PIN_LENGTH, PinBoxes } from "./pin-parts";
import { TeacherSearch } from "./teacher-search";

const ID_LENGTH = 4;
/** 잔액을 보여 준 뒤 자동으로 닫히기까지. 공용 화면이라 오래 남겨 두지 않는다 */
const RESULT_SECONDS = 15;

type Stage = "identify" | "pin" | "result";
/** 순서대로 떠오르는 효과(.kiosk-rise)의 지연 시간 */
const delay = (s: number) => ({ "--delay": `${s}s` }) as CSSProperties;
/** 본인 확인에서 고른 사람. 이름은 선생님 이름 찾기로 골랐을 때만 안다 */
type Target = { id: number; name?: string };

export type PointCheckOptions = { shuffle: boolean; idleSeconds: number };

/**
 * '내 포인트 확인' 플로팅 버튼 + 그 버튼으로 여는 화면.
 * 대기화면과 영업 종료 화면이 함께 쓴다. 열림 상태를 여기서 들고 있어서 버튼이 있는 화면이 사라지면 함께 닫힌다.
 * className으로 자리만 정한다 (예: absolute right-5 bottom-28).
 */
export function PointCheckButton({ shuffle, idleSeconds, className }: PointCheckOptions & { className?: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-14 items-center gap-2.5 rounded-full bg-white pr-6 pl-4 text-lg font-bold text-slate-700 shadow-lg ring-1 ring-blue-100 transition-transform active:scale-95 md:h-16 md:text-xl",
          className,
        )}
      >
        <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 md:size-10">
          <Wallet className="size-5 text-primary md:size-6" />
        </span>
        내 포인트 확인
      </button>
      {open && <PointCheck shuffle={shuffle} idleSeconds={idleSeconds} onClose={close} />}
    </>
  );
}

/** ID 쪽 문제라 비밀번호가 아니라 ID를 다시 받아야 하는 오류 */
const ID_ERRORS = new Set(["USER_NOT_FOUND", "PIN_NOT_SET", "NOT_REGISTERED"]);

/**
 * 포인트 잔액 확인: 대기화면이나 영업 종료 화면에서 주문 없이 연다 (영업시간 밖에도 잔액은 볼 수 있다).
 * 본인 확인(학번·ID 또는 선생님 이름) → 결제 비밀번호 → 잔액 순서로, 주문 흐름의 화면 구성을 그대로 따른다.
 * 주문 상태(장바구니·단계)는 건드리지 않고, 닫으면 입력한 값은 모두 버린다.
 */
export function PointCheck({ shuffle, idleSeconds, onClose }: { shuffle: boolean; idleSeconds: number; onClose: () => void }) {
  const [stage, setStage] = useState<Stage>("identify");
  const [mode, setMode] = useState<IdentifyMode>("id");
  const [id, setId] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<{ message: string; at: number } | null>(null);

  const query = useMutation({
    mutationFn: (input: { id: number; pin: string }) => api<PointBalance>("/api/customers/balance", { method: "POST", kiosk: true, body: input }),
    onSuccess: () => {
      setPin("");
      setStage("result");
    },
    onError: (e) => {
      setPin("");
      const message = e instanceof ClientApiError ? e.message : "포인트를 확인하지 못했어요. 잠시 후 다시 시도해 주세요";
      setError({ message, at: Date.now() });
      playEffect("error");
      if (e instanceof ClientApiError && ID_ERRORS.has(e.code)) {
        setTarget(null);
        setStage("identify");
      } else if (e instanceof ClientApiError && e.code === "INVALID_PIN") {
        void speak(VOICE.pinWrong());
      }
    },
  });
  const busy = query.isPending;

  // 무입력이면 닫는다 (대기화면은 원래 무입력 타이머가 돌지 않아서 여기서 따로 센다)
  useIdleTimer(idleSeconds, onClose, stage !== "result");

  useEffect(() => {
    if (stage === "identify") void speak(VOICE.identify());
    else if (stage === "pin") void speak(VOICE.pin());
    else stopVoice();
  }, [stage]);
  useEffect(() => () => stopVoice(), []);

  const clearError = () => setError(null);
  const pick = (next: Target) => {
    clearError();
    setTarget(next);
    setStage("pin");
  };
  const typeId = (d: string) => {
    clearError();
    setId((v) => (v.length < ID_LENGTH ? v + d : v));
  };
  const switchMode = (next: IdentifyMode) => {
    clearError();
    setId("");
    setMode(next);
  };
  const typePin = (d: string) => {
    if (busy || pin.length >= PIN_LENGTH || !target) return;
    clearError();
    const next = pin + d;
    setPin(next);
    if (next.length === PIN_LENGTH) query.mutate({ id: target.id, pin: next });
  };
  const back = () => {
    clearError();
    setPin("");
    setTarget(null);
    setStage("identify");
  };

  return (
    <div className="kiosk-surface fixed inset-0 z-40 flex flex-col bg-background" role="dialog" aria-modal="true" aria-label="내 포인트 확인">
      <Header
        title={stage === "result" ? "내 포인트" : stage === "pin" ? "키오스크 결제 비밀번호" : mode === "id" ? "학번(ID)을 입력해 주세요" : "선생님 성함을 찾아 주세요"}
        onBack={stage === "pin" && !busy ? back : undefined}
        onClose={busy ? undefined : onClose}
      />

      {stage === "identify" && (
        <>
          <div className="mx-auto w-full max-w-4xl shrink-0 px-4 pb-4 md:px-8 lg:max-w-6xl">
            <IdentifyModeTabs mode={mode} onChange={switchMode} />
          </div>
          <div className="mx-auto grid min-h-0 w-full max-w-4xl flex-1 gap-6 overflow-y-auto px-4 pb-6 md:grid-cols-2 md:items-center md:gap-10 md:px-8 lg:max-w-6xl lg:gap-16">
            {mode === "teacher" ? (
              <TeacherSearch busy={false} error={error?.message ?? null} onPick={(t: TeacherOption) => pick({ id: t.id, name: t.name })} onInput={clearError} />
            ) : (
              <>
                <div className="flex flex-col items-center gap-4 text-center">
                  <div className="space-y-1.5">
                    <p className="text-xl font-semibold lg:text-2xl">숫자 4자리를 눌러 주세요</p>
                    <p className="text-lg text-muted-foreground">
                      학생은 학번이에요. 예) 3학년 4반 12번 → <b className="text-foreground">3412</b>
                    </p>
                  </div>
                  <div className="mt-1 flex gap-2.5" aria-label={`입력한 ID ${id}`}>
                    {Array.from({ length: ID_LENGTH }).map((_, i) => (
                      <span
                        key={i}
                        className={cn(
                          "flex size-16 items-center justify-center rounded-2xl bg-white text-4xl font-bold tabular-nums shadow-sm md:size-18 lg:size-20 lg:text-5xl",
                          i === id.length && "ring-2 ring-primary",
                        )}
                      >
                        {id[i] ?? ""}
                      </span>
                    ))}
                  </div>
                  <StatusLine error={error?.message ?? null} />
                  <button
                    disabled={id.length !== ID_LENGTH}
                    onClick={() => pick({ id: Number(id) })}
                    className="flex h-16 w-full max-w-sm items-center justify-center gap-2 rounded-2xl bg-primary text-xl font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-40 lg:h-20 lg:text-2xl"
                  >
                    다음
                  </button>
                  <p className="text-base text-muted-foreground">ID는 MIRAEPASS 앱 설정 화면 맨 아래에서도 확인할 수 있어요</p>
                </div>
                <NumericKeypad
                  onDigit={typeId}
                  onDelete={() => {
                    clearError();
                    setId((v) => v.slice(0, -1));
                  }}
                  onClear={() => {
                    clearError();
                    setId("");
                  }}
                />
              </>
            )}
          </div>
        </>
      )}

      {stage === "pin" && target && (
        <div className="mx-auto grid min-h-0 w-full max-w-4xl flex-1 gap-6 overflow-y-auto px-4 pb-6 md:grid-cols-2 md:items-center md:gap-10 md:px-8 lg:max-w-6xl lg:gap-16">
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 lg:size-20">
              <LockKeyhole className="size-8 text-primary lg:size-10" />
            </span>
            <div>
              <p className="text-2xl font-bold lg:text-3xl">{target.name ? `${target.name} 선생님` : `ID ${target.id}`}</p>
              <p className="mt-1 text-lg text-muted-foreground lg:text-xl">
                키오스크 비밀번호 <b className="text-foreground">숫자 6자리</b>를 눌러 주세요
              </p>
            </div>
            <PinBoxes value={pin} error={Boolean(error)} shakeKey={error?.at} />
            <StatusLine busy={busy} busyText="비밀번호를 확인하는 중이에요" error={error?.message ?? null} />
            <p className="text-base text-muted-foreground">결제할 때 쓰는 비밀번호와 같아요. MIRAEPASS 앱에서 다시 정할 수 있어요</p>
          </div>
          <NumericKeypad
            // 비밀번호가 틀릴 때마다 숫자 배열을 새로 섞는다 (키패드만 바뀌고 화면은 그대로)
            key={error?.at ?? 0}
            shuffle={shuffle}
            onDigit={typePin}
            onDelete={() => !busy && setPin((v) => v.slice(0, -1))}
            onClear={() => !busy && setPin("")}
            className={cn("transition-opacity", busy && "pointer-events-none opacity-60")}
          />
        </div>
      )}

      {stage === "result" && query.data && <Result balance={query.data} onClose={onClose} />}
    </div>
  );
}

function Header({ title, onBack, onClose }: { title: string; onBack?: () => void; onClose?: () => void }) {
  return (
    <header className="flex shrink-0 items-center gap-3 px-4 pt-4 pb-3 md:px-8 md:pt-6">
      {onBack ? (
        <button onClick={onBack} className="flex size-12 items-center justify-center rounded-2xl bg-white shadow-sm active:scale-95 md:size-14" aria-label="이전">
          <ChevronLeft className="size-7" />
        </button>
      ) : (
        <div className="size-12 md:size-14" />
      )}
      <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-primary md:text-base">
          <Wallet className="size-4" />
          포인트 확인
        </p>
        <h1 className="truncate text-2xl font-bold md:text-3xl">{title}</h1>
      </div>
      {onClose ? (
        <button onClick={onClose} className="flex size-12 items-center justify-center rounded-2xl bg-white shadow-sm active:scale-95 md:size-14" aria-label="닫기">
          <X className="size-6" />
        </button>
      ) : (
        <div className="size-12 md:size-14" />
      )}
    </header>
  );
}

/** 상태 줄: 높이를 미리 잡아 두어 안내가 바뀌어도 화면이 움직이지 않는다 */
function StatusLine({ busy, busyText, error }: { busy?: boolean; busyText?: string; error: string | null }) {
  return (
    <div className="flex min-h-11 items-center justify-center" role="status" aria-live="polite">
      {busy ? (
        <p className="flex items-center gap-2 text-lg font-semibold text-primary">
          <Loader2 className="size-5 animate-spin" />
          {busyText}
        </p>
      ) : error ? (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-destructive/10 px-4 py-2 text-lg font-semibold text-destructive">
          <AlertTriangle className="size-5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Result({ balance, onClose }: { balance: PointBalance; onClose: () => void }) {
  const [left, setLeft] = useState(RESULT_SECONDS);
  useEffect(() => {
    if (left <= 0) return void onClose();
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left, onClose]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 pb-10 text-center">
      <div className="kiosk-rise flex size-20 items-center justify-center rounded-full bg-primary/10 md:size-24">
        <Wallet className="size-10 text-primary md:size-12" />
      </div>
      <p className="kiosk-rise text-2xl font-bold md:text-3xl" style={delay(0.08)}>
        {candidateHonorific(balance)}
      </p>
      <div className="kiosk-rise flex flex-col items-center rounded-[2rem] bg-white px-14 py-6 shadow-sm" style={delay(0.16)}>
        <span className="text-lg font-semibold text-muted-foreground">사용할 수 있는 포인트</span>
        <span className="kiosk-pop inline-block text-[4.5rem] leading-none font-black tracking-tight text-primary tabular-nums md:text-[6rem]" style={delay(0.24)}>
          {balance.point === null ? "확인 불가" : formatPoint(balance.point)}
        </span>
      </div>
      <button
        onClick={onClose}
        className="kiosk-rise mt-2 flex h-16 w-full max-w-sm items-center justify-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground active:scale-[0.98] lg:h-20 lg:text-2xl"
        style={delay(0.3)}
      >
        확인
      </button>
      <p className="text-muted-foreground">{left}초 후 처음 화면으로 돌아가요</p>
    </div>
  );
}
