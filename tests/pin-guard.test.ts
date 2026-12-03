import { beforeEach, describe, expect, it } from "vitest";
import { lockedFor, MAX_FAILURES, MAX_FAILURES_BY_SCOPE, recordFailure, recordSuccess, resetPinGuard } from "@/lib/pin-guard";

const MIN = 60_000;

describe("pin-guard", () => {
  beforeEach(() => resetPinGuard());

  it("남은 시도 횟수를 줄이고 마지막 실패에서 잠근다", () => {
    const t = 1_000_000;
    for (let i = 1; i < MAX_FAILURES; i++) expect(recordFailure(3412, t + i)).toBe(MAX_FAILURES - i);
    expect(lockedFor(3412, t + 10)).toBe(0);
    expect(recordFailure(3412, t + 20)).toBe(0);
    expect(lockedFor(3412, t + 21)).toBeGreaterThan(9 * MIN);
    expect(lockedFor(3412, t + 20 + 10 * MIN)).toBe(0);
  });

  it("10분이 지난 실패는 세지 않는다", () => {
    const t = 1_000_000;
    for (let i = 0; i < MAX_FAILURES - 1; i++) recordFailure(2307, t);
    expect(recordFailure(2307, t + 11 * MIN)).toBe(MAX_FAILURES - 1);
  });

  it("성공하면 실패 기록을 지우고, 사용자별로 따로 센다", () => {
    recordFailure(1101);
    recordFailure(1101);
    recordSuccess(1101);
    expect(recordFailure(1101)).toBe(MAX_FAILURES - 1);
    expect(recordFailure(4001)).toBe(MAX_FAILURES - 1);
  });

  it("포인트 확인(balance)은 더 적은 횟수에 잠기고, 결제(payment) 잠금과는 따로 센다", () => {
    const t = 1_000_000;
    const limit = MAX_FAILURES_BY_SCOPE.balance;
    expect(limit).toBeLessThan(MAX_FAILURES);
    for (let i = 1; i < limit; i++) expect(recordFailure(3412, t + i, "balance")).toBe(limit - i);
    expect(recordFailure(3412, t + limit, "balance")).toBe(0);
    expect(lockedFor(3412, t + limit + 1, "balance")).toBeGreaterThan(9 * MIN);
    // 같은 ID의 결제는 잠기지 않고, 실패 횟수도 처음부터 센다
    expect(lockedFor(3412, t + limit + 1)).toBe(0);
    expect(recordFailure(3412, t + limit + 2)).toBe(MAX_FAILURES - 1);
    // 결제 성공이 포인트 확인 잠금을 풀지는 않는다
    recordSuccess(3412);
    expect(lockedFor(3412, t + limit + 3, "balance")).toBeGreaterThan(0);
  });
});
