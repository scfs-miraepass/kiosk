/**
 * 키오스크 결제 비밀번호 무차별 대입 방지.
 * 같은 MIRAEPASS ID로 WINDOW_MS 안에 허용 횟수만큼 틀리면 LOCK_MS 동안 막는다.
 * 키오스크 서버 메모리에만 보관하므로 서버를 다시 시작하면 초기화된다.
 *
 * scope마다 따로 센다. 포인트 확인(balance)에서 여러 번 틀려도 결제(payment)는 막히지 않는다.
 * 대신 포인트 확인은 허용 횟수를 더 적게 둔다 (결제 밖에서 비밀번호를 맞춰 볼 기회를 늘리지 않기 위해).
 */
export type PinScope = "payment" | "balance";

export const MAX_FAILURES = 5;
export const MAX_FAILURES_BY_SCOPE: Record<PinScope, number> = { payment: MAX_FAILURES, balance: 3 };
const WINDOW_MS = 10 * 60_000;
const LOCK_MS = 10 * 60_000;

type Entry = { failures: number[]; lockedUntil: number };

declare global {
  var __pinGuard: Map<string, Entry> | undefined;
}
const store = (globalThis.__pinGuard ??= new Map<string, Entry>());

const keyOf = (scope: PinScope, id: number) => `${scope}:${id}`;

function entry(key: string, now: number): Entry {
  const e = store.get(key) ?? { failures: [], lockedUntil: 0 };
  e.failures = e.failures.filter((t) => now - t < WINDOW_MS);
  store.set(key, e);
  return e;
}

/** 잠겨 있으면 남은 잠금 시간(ms), 아니면 0 */
export function lockedFor(id: number, now = Date.now(), scope: PinScope = "payment"): number {
  const e = entry(keyOf(scope, id), now);
  return e.lockedUntil > now ? e.lockedUntil - now : 0;
}

/** 실패 기록 → 남은 시도 횟수 (0이면 방금 잠김) */
export function recordFailure(id: number, now = Date.now(), scope: PinScope = "payment"): number {
  const e = entry(keyOf(scope, id), now);
  e.failures.push(now);
  const remaining = Math.max(0, MAX_FAILURES_BY_SCOPE[scope] - e.failures.length);
  if (remaining === 0) {
    e.lockedUntil = now + LOCK_MS;
    e.failures = [];
  }
  return remaining;
}

export function recordSuccess(id: number, scope: PinScope = "payment") {
  store.delete(keyOf(scope, id));
}

/** 테스트용 */
export function resetPinGuard() {
  store.clear();
}
