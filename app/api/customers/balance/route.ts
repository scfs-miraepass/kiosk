import { z } from "zod";
import { ApiError, handler, ok, parseBody, rateLimit, requireKiosk } from "@/lib/api";
import { maskName } from "@/lib/format";
import { checkPin, pinReadiness } from "@/lib/kiosk-pin";
import { miraepass } from "@/lib/miraepass";
import { mapMiraepassError } from "@/lib/orders";
import type { PointBalance } from "@/lib/types";

const Body = z.object({
  id: z.coerce.number().int().min(1000).max(9999),
  pin: z.string().regex(/^\d{6}$/, "결제 비밀번호는 6자리 숫자예요"),
});

/** 같은 ID 조회 제한: 비밀번호 잠금(3회)과 별개로, 잠금이 풀린 뒤에도 끝없이 되풀이하지 못하게 한다 */
const PER_ID_LIMIT = 10;
const PER_ID_WINDOW_MS = 10 * 60_000;

/**
 * 포인트 잔액 확인: 공용 기기라 ID만으로는 잔액을 보여 주지 않고, 결제 비밀번호까지 맞아야 실제 숫자를 준다.
 * 비밀번호 잠금은 결제와 따로 센다 (여기서 잠겨도 주문·결제는 막히지 않는다).
 * 결제 비밀번호가 없는 사용자는 여기서 만들게 하지 않는다 (본인 확인 없이 만들 수 있는 것은 결제 흐름에서만 허용).
 */
export const POST = handler(async (req) => {
  const token = requireKiosk(req);
  rateLimit(`balance:${token}`, 30, 60_000);
  const { id, pin } = await parseBody(req, Body);
  rateLimit(`balance-id:${id}`, PER_ID_LIMIT, PER_ID_WINDOW_MS);

  let user;
  try {
    user = await miraepass().findUser(id);
  } catch (e) {
    throw mapMiraepassError(e);
  }
  if (!user || user.type === "service") throw new ApiError("USER_NOT_FOUND", "해당 ID의 사용자를 찾을 수 없어요", 404);

  if ((await pinReadiness(user.id)) !== "ready") {
    throw new ApiError("PIN_NOT_SET", "결제 비밀번호가 아직 없어요. 주문할 때 만들거나 MIRAEPASS 앱에서 설정해 주세요", 409);
  }
  await checkPin(user.id, pin, "balance");

  const balance: PointBalance = {
    id: user.id,
    type: user.type,
    displayName: maskName(user.name),
    grade: user.grade,
    classNo: user.classNo,
    point: user.point,
  };
  return ok(balance);
});
