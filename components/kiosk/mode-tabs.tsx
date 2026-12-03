"use client";

import { GraduationCap, Search } from "lucide-react";
import type React from "react";
import { cn } from "@/lib/utils";

export type IdentifyMode = "id" | "teacher";

/**
 * 본인 확인 방법 고르기: '학번·ID 입력' / '선생님 이름으로 찾기'.
 * 이름 찾기 버튼이 화면 아래에 있을 때는 선생님들이 잘 찾지 못해서, 맨 위에 크게 둘로 나눈다.
 * 주문의 본인 확인 화면과 포인트 확인에서 같은 모양으로 쓴다.
 */
export function IdentifyModeTabs({
  mode,
  disabled,
  onChange,
}: {
  mode: IdentifyMode;
  disabled?: boolean;
  onChange: (mode: IdentifyMode) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-3xl bg-slate-200/70 p-1.5" role="tablist" aria-label="본인 확인 방법">
      <ModeTab
        active={mode === "id"}
        disabled={disabled}
        onClick={() => mode !== "id" && onChange("id")}
        icon={<GraduationCap className="size-7" />}
        title="학번·ID 입력"
        sub="학생 / ID를 아는 선생님"
      />
      <ModeTab
        active={mode === "teacher"}
        disabled={disabled}
        onClick={() => mode !== "teacher" && onChange("teacher")}
        icon={<Search className="size-7" />}
        title="선생님 이름으로 찾기"
        sub="ID를 모르는 선생님"
      />
    </div>
  );
}

function ModeTab({
  active,
  disabled,
  onClick,
  icon,
  title,
  sub,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  sub: string;
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-18 items-center justify-center gap-3 rounded-2xl px-3 text-left transition-colors active:scale-[0.98] disabled:opacity-60 lg:h-20",
        active ? "bg-primary text-primary-foreground shadow-md" : "bg-transparent text-slate-600",
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-lg font-bold lg:text-xl">{title}</span>
        <span className={cn("block truncate text-sm font-medium lg:text-base", active ? "text-primary-foreground/80" : "text-slate-500")}>{sub}</span>
      </span>
    </button>
  );
}
