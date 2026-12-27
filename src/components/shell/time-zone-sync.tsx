"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { TIME_ZONE_COOKIE } from "@/lib/time-zone-cookie";

const ONE_YEAR_SECONDS = 31_536_000;

/** Reports the browser's time zone, re-rendering server data when it changes. */
export function TimeZoneSync() {
  const router = useRouter();

  React.useEffect(() => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    const cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(timeZone)}`;
    if (document.cookie.split("; ").includes(cookie)) return;
    document.cookie = `${cookie}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    // With cookies blocked, refreshing would change nothing.
    if (document.cookie.split("; ").includes(cookie)) router.refresh();
  }, [router]);

  return null;
}
