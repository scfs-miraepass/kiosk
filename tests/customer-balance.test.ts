import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const tmp = process.env.TMPDIR ?? process.env.TEMP ?? "/tmp";
  process.env.DATABASE_PATH = `${tmp}/cafe-balance-${process.pid}-${Date.now()}/cafe.db`;
  process.env.MIRAEPASS_MOCK = "1";
  process.env.MIRAEPASS_MOCK_LATENCY = "0";
  process.env.KIOSK_DEVICE_TOKEN = "test-token";
  globalThis.__cafeDb = undefined;
});

import { POST } from "@/app/api/customers/balance/route";
import { resetRateLimit } from "@/lib/api";
import { db } from "@/lib/db";
import { lockedFor, MAX_FAILURES_BY_SCOPE, resetPinGuard } from "@/lib/pin-guard";

const PIN = "123456";

beforeEach(() => {
  resetRateLimit();
  resetPinGuard();
});
afterAll(() => {
  db.$client.close();
  fs.rmSync(path.dirname(process.env.DATABASE_PATH!), { recursive: true, force: true });
});

const balance = async (body: unknown, token = "test-token") => {
  const req = new Request("http://local/api/customers/balance", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Kiosk-Token": token },
    body: JSON.stringify(body),
  });
  const res = await POST(req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json() };
};

describe("POST /api/customers/balance", () => {
  it("결제 비밀번호가 맞으면 가린 이름과 실제 잔액을 준다", async () => {
    const res = await balance({ id: 3412, pin: PIN });
    expect(res.status).toBe(200);
    expect(res.json.data).toEqual({ id: 3412, type: "student", displayName: "최*딩", grade: 3, classNo: 4, point: 12000 });
  });

  it("선생님도 같은 방식으로 확인한다", async () => {
    const res = await balance({ id: 4001, pin: PIN });
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({ type: "teacher", displayName: "홍*동", point: 20000 });
  });

  it("비밀번호가 틀리면 잔액을 주지 않고 남은 횟수를 알린다", async () => {
    const res = await balance({ id: 3412, pin: "000000" });
    expect(res.status).toBe(401);
    expect(res.json.code).toBe("INVALID_PIN");
    expect(res.json.remainingAttempts).toBe(MAX_FAILURES_BY_SCOPE.balance - 1);
    expect(res.json.data).toBeUndefined();
  });

  it("허용 횟수만큼 틀리면 포인트 확인만 잠기고 결제는 잠기지 않는다", async () => {
    for (let i = 1; i < MAX_FAILURES_BY_SCOPE.balance; i++) expect((await balance({ id: 3412, pin: "000000" })).status).toBe(401);
    const last = await balance({ id: 3412, pin: "000000" });
    expect(last.status).toBe(429);
    expect(last.json.code).toBe("PIN_LOCKED");
    expect(last.json.message).toContain("포인트를 확인할 수 없어요");

    // 맞는 비밀번호로도 잠금 중에는 볼 수 없다
    const locked = await balance({ id: 3412, pin: PIN });
    expect(locked.status).toBe(429);
    expect(locked.json.code).toBe("PIN_LOCKED");

    expect(lockedFor(3412, Date.now(), "balance")).toBeGreaterThan(0);
    expect(lockedFor(3412, Date.now(), "payment")).toBe(0);
  });

  it("비밀번호 입력 없이 ID만으로는 조회할 수 없다", async () => {
    expect((await balance({ id: 3412 })).status).toBe(422);
    expect((await balance({ id: 3412, pin: "1234" })).status).toBe(422);
  });

  it("없는 사용자는 404", async () => {
    const res = await balance({ id: 9999, pin: PIN });
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("USER_NOT_FOUND");
  });

  it("결제 비밀번호가 없는 사용자는 여기서 만들게 하지 않고 안내만 한다", async () => {
    const res = await balance({ id: 3105, pin: PIN });
    expect(res.status).toBe(409);
    expect(res.json.code).toBe("PIN_NOT_SET");
  });

  it("MIRAEPASS에 가입하지 않은 사용자는 이용할 수 없다고 안내한다", async () => {
    const res = await balance({ id: 3106, pin: PIN });
    expect(res.status).toBe(409);
    expect(res.json.code).toBe("NOT_REGISTERED");
  });

  it("등록되지 않은 키오스크는 거부한다", async () => {
    const res = await balance({ id: 3412, pin: PIN }, "wrong-token");
    expect(res.status).toBe(401);
    expect(res.json.code).toBe("KIOSK_UNREGISTERED");
  });

  it("같은 ID를 반복 조회하면 막는다", async () => {
    for (let i = 0; i < 10; i++) expect((await balance({ id: 2307, pin: PIN })).status).toBe(200);
    expect((await balance({ id: 2307, pin: PIN })).status).toBe(429);
    // 다른 ID는 영향 없음
    expect((await balance({ id: 1101, pin: PIN })).status).toBe(200);
  });
});
