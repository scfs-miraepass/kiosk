import { ApiError } from "./api";
import { miraepass } from "./miraepass";
import { mapMiraepassError, NOT_REGISTERED_MESSAGE } from "./orders";
import { lockedFor, type PinScope, recordFailure, recordSuccess } from "./pin-guard";

/**
 * 결제 비밀번호 준비 상태 (고객 조회와 비밀번호 만들기에서 함께 사용).
 * - ready: 결제 비밀번호가 있다
 * - setup: 아직 없고, 키오스크에서 지금 만들 수 있다
 *
 * 결제할 수 없는 경우는 예외로 알린다.
 * - NOT_REGISTERED: MIRAEPASS에 가입하지 않았다 (계정 비밀번호도 없다)
 * - PIN_NOT_SET: 결제 비밀번호가 없는데 키오스크에서 만들 수도 없다 (게이트웨이의 canSetKioskPin이 false일 때)
 */
export async function pinReadiness(customerId: number): Promise<"ready" | "setup"> {
  const gateway = miraepass();
  let status;
  try {
    status = await gateway.kioskPinStatus(customerId);
  } catch (e) {
    throw mapMiraepassError(e);
  }
  if (status === "ready") return "ready";
  if (status === "unregistered") {
    throw new ApiError("NOT_REGISTERED", NOT_REGISTERED_MESSAGE, 409);
  }
  if (!gateway.canSetKioskPin) {
    throw new ApiError("PIN_NOT_SET", "키오스크 비밀번호가 설정되지 않았어요. MIRAEPASS에서 먼저 설정해 주세요", 409);
  }
  return "setup";
}

/** 잠금 안내에 들어갈 동작 이름: "…분 동안 결제할 수 없어요" / "…포인트를 확인할 수 없어요" */
const LOCKED_ACTION: Record<PinScope, string> = { payment: "결제할", balance: "포인트를 확인할" };

/**
 * 결제 비밀번호 검증. 틀리면 scope별로 실패를 세고, 허용 횟수를 넘기면 10분 동안 그 scope만 잠근다.
 * 맞으면 그 scope의 실패 기록을 지운다.
 */
export async function checkPin(customerId: number, pin: string, scope: PinScope = "payment") {
  const action = LOCKED_ACTION[scope];
  const locked = lockedFor(customerId, Date.now(), scope);
  if (locked > 0) {
    const minutes = Math.ceil(locked / 60_000);
    throw new ApiError("PIN_LOCKED", `비밀번호를 여러 번 틀려서 ${minutes}분 동안 ${action} 수 없어요`, 429, { retryAfterSec: Math.ceil(locked / 1000) });
  }
  let ok: boolean;
  try {
    ok = await miraepass().verifyKioskPin(customerId, pin);
  } catch (e) {
    throw mapMiraepassError(e);
  }
  if (ok) return recordSuccess(customerId, scope);
  const remaining = recordFailure(customerId, Date.now(), scope);
  if (remaining === 0) {
    throw new ApiError("PIN_LOCKED", `비밀번호를 여러 번 틀려서 10분 동안 ${action} 수 없어요`, 429, { retryAfterSec: 600 });
  }
  throw new ApiError("INVALID_PIN", `비밀번호가 맞지 않아요 (${remaining}번 더 시도할 수 있어요)`, 401, { remainingAttempts: remaining });
}
