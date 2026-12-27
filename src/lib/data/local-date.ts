import "server-only";
import { cookies } from "next/headers";
import { localDateInTimeZone } from "@/lib/domain/scheduling/expand-class-schedule";
import { TIME_ZONE_COOKIE } from "@/lib/time-zone-cookie";

/** Today where the athlete is; UTC until their browser has reported its time zone. */
export async function getLocalToday(): Promise<string> {
  const now = new Date();
  const timeZone = (await cookies()).get(TIME_ZONE_COOKIE)?.value ?? "UTC";
  try {
    return localDateInTimeZone(now, timeZone);
  } catch {
    // The cookie is client-controlled, so it may not name a real time zone.
    return localDateInTimeZone(now, "UTC");
  }
}
