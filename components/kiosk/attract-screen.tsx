"use client";

import { Hand, Wallet } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Marquee } from "@/components/ui/marquee";
import { formatPoint } from "@/lib/format";
import type { CategoryDTO } from "@/lib/types";
import { SchoolLogo } from "./school-logo";
import { MenuThumb } from "./menu-thumb";
import { PointCheck } from "./point-check";

/**
 * 대기화면: 입력이 없을 때 표시. 아무 곳이나 터치하면 주문 시작.
 * 오른쪽 아래의 '내 포인트 확인' 버튼만 예외로, 주문 없이 잔액을 보는 화면을 이 위에 연다.
 * 그 화면의 열림 상태는 여기서 들고 있어서, 주문이 시작되거나 영업이 끝나 대기화면이 사라지면 함께 닫힌다.
 *
 * 성능 메모 (태블릿에서 하루 종일 켜져 있는 화면):
 * - 배경 점무늬는 SVG 요소 수천 개 + JS 애니메이션(DotPattern glow) 대신 CSS 그라디언트 한 장으로 그린다.
 * - 계속 움직이는 요소는 transform/opacity만 애니메이션해서 GPU 합성만 일어나게 한다
 *   (backdrop-blur, background-position 애니메이션처럼 매 프레임 repaint를 일으키는 효과는 쓰지 않는다).
 * - 메뉴 이름 바꾸기도 motion(JS로 매 프레임 transform 계산) 대신 CSS 애니메이션(.kiosk-word)으로 한다.
 */
export const AttractScreen = memo(function AttractScreen({
  menu,
  onStart,
  pointCheck,
}: {
  menu: CategoryDTO[];
  onStart: () => void;
  pointCheck: { shuffle: boolean; idleSeconds: number };
}) {
  const [checking, setChecking] = useState(false);
  const closeCheck = useCallback(() => setChecking(false), []);
  const { featured, words } = useMemo(() => {
    const items = menu.flatMap((c) => c.items.map((i) => ({ ...i, emoji: c.emoji })));
    const featured = items.filter((i) => i.badge).concat(items.filter((i) => !i.badge)).slice(0, 10);
    const words = featured.length ? featured.slice(0, 5).map((i) => i.name) : ["아메리카노", "카페라떼", "에이드"];
    return { featured, words };
  }, [menu]);

  return (
    <div className="relative isolate h-dvh w-full overflow-hidden bg-gradient-to-b from-white via-blue-50 to-slate-100 text-center">
      {/* 정적 점무늬 배경: DOM 노드 1개, 애니메이션 없음 */}
      <div aria-hidden className="attract-dots pointer-events-none absolute inset-0 -z-10" />

      {/* 화면 전체가 '주문 시작' 버튼. 포인트 확인 버튼은 이 위에 따로 올린다 */}
      <button onClick={onStart} className="absolute inset-0 flex w-full flex-col items-center justify-center">
        <div className="flex flex-col items-center gap-6 px-6">
          <SchoolLogo className="h-14 w-auto md:h-20" />
          <p className="text-lg font-semibold text-primary md:text-2xl">순천미래과학고 교내 카페</p>
          <div className="flex flex-col items-center text-[2.5rem] leading-tight font-extrabold tracking-tight md:text-h1 md:font-extrabold">
            <span>오늘은</span>
            <RotatingWord words={words} interval={2600} />
            <span>어떠세요?</span>
          </div>
          <div className="mt-6 flex items-center gap-3 rounded-full bg-white px-8 py-4 shadow-lg ring-1 ring-blue-100">
            <Hand className="size-7 animate-bounce text-primary" />
            <span className="attract-pulse text-xl font-bold text-slate-700 md:text-2xl">화면을 터치해 주문하세요</span>
          </div>
          <p className="text-sm text-muted-foreground md:text-base">MIRAEPASS 포인트로 결제할 수 있어요</p>
        </div>

        {featured.length > 0 && (
          <div className="absolute inset-x-0 bottom-6 md:bottom-10">
            {/* 화면을 채우는 데 필요한 2벌만 복제 (기본 4벌) */}
            <Marquee repeat={2} className="[--duration:40s] [--gap:1rem] [&>div]:will-change-transform">
              {featured.map((i) => (
                <div key={i.id} className="flex w-52 items-center gap-3 rounded-2xl bg-white p-2 pr-4 shadow-sm">
                  <MenuThumb imageUrl={i.imageUrl} emoji={i.emoji} name={i.name} className="size-14 shrink-0 rounded-xl [&_span]:text-3xl" />
                  <div className="min-w-0 text-left">
                    <p className="truncate font-semibold">{i.name}</p>
                    <p className="text-sm text-primary">{formatPoint(i.price)}</p>
                  </div>
                </div>
              ))}
            </Marquee>
          </div>
        )}
      </button>

      {/* 주문 없이 잔액만 보기. 메뉴 띠(bottom-6 + 높이 약 4.5rem) 위에 띄우고, 가운데 안내 문구와 겹치지 않게 오른쪽에 둔다 */}
      <button
        onClick={() => setChecking(true)}
        className="absolute right-5 bottom-28 flex h-14 items-center gap-2.5 rounded-full bg-white pr-6 pl-4 text-lg font-bold text-slate-700 shadow-lg ring-1 ring-blue-100 transition-transform active:scale-95 md:right-8 md:bottom-32 md:h-16 md:text-xl"
      >
        <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 md:size-10">
          <Wallet className="size-5 text-primary md:size-6" />
        </span>
        내 포인트 확인
      </button>

      {checking && <PointCheck shuffle={pointCheck.shuffle} idleSeconds={pointCheck.idleSeconds} onClose={closeCheck} />}
    </div>
  );
});

/** 메뉴 이름을 돌아가며 보여준다. key가 바뀔 때마다 CSS 등장 애니메이션(transform·opacity)이 한 번 재생된다 */
function RotatingWord({ words, interval }: { words: string[]; interval: number }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIndex((i) => (i + 1) % words.length), interval);
    return () => clearInterval(t);
  }, [words, interval]);
  return (
    <span className="block overflow-hidden py-2">
      <span key={index} className="kiosk-word block text-primary">
        {words[index % words.length]}
      </span>
    </span>
  );
}
