import { sqlite } from "@/db";

export const runtime = "nodejs";

export function GET() {
  try {
    sqlite.prepare("select 1").get();
    return Response.json({ status: "ok", database: "ok" });
  } catch {
    return Response.json(
      { status: "error", database: "unavailable" },
      { status: 503 },
    );
  }
}
