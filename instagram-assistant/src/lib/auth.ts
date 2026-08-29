import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { getEnv } from "@/lib/env";

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function isDashboardAuthorizationValid(authorization: string | null) {
  const { DASHBOARD_USERNAME, DASHBOARD_PASSWORD } = getEnv();
  if (!DASHBOARD_USERNAME || !DASHBOARD_PASSWORD || !authorization) return false;
  if (!authorization.startsWith("Basic ")) return false;

  try {
    const decoded = Buffer.from(authorization.slice(6), "base64").toString("utf8");
    const separator = decoded.indexOf(":");
    if (separator < 0) return false;
    return (
      safeEqual(decoded.slice(0, separator), DASHBOARD_USERNAME) &&
      safeEqual(decoded.slice(separator + 1), DASHBOARD_PASSWORD)
    );
  } catch {
    return false;
  }
}

export async function assertDashboardAuth() {
  const requestHeaders = await headers();
  if (!isDashboardAuthorizationValid(requestHeaders.get("authorization"))) {
    throw new Error("Unauthorized");
  }
}
