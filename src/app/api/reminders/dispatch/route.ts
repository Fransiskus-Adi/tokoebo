import { timingSafeEqual } from "node:crypto";
import { getPushConfig, sendTransactionReminders } from "@/lib/push-reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = getPushConfig();
  if (!config) return Response.json({ error: "Push notifications are not configured" }, { status: 503 });
  try {
    const result = await sendTransactionReminders(config);
    return Response.json(result, { status: result.failed > 0 ? 503 : 200 });
  } catch {
    // Push errors can include the subscription endpoint and encryption credentials.
    return Response.json({ error: "Reminder delivery could not be completed" }, { status: 503 });
  }
}
