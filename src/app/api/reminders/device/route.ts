import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/auth";
import { defaultPushPreferences, readPushPreferences } from "@/lib/push-preferences";
import { getPushConfig } from "@/lib/push-reminders";
import {
  forgetPushDevice,
  PUSH_DEVICE_COOKIE,
  readPushSubscription,
  rememberPushDevice,
  updatePushDevicePreferences,
} from "@/lib/push-subscriptions";

export const runtime = "nodejs";

function getUsername(request: NextRequest) {
  const host = request.headers.get("host");
  if (!host || request.headers.get("origin") !== `${request.nextUrl.protocol}//${host}`) return null;
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  return token ? verifyAuthToken(token)?.sub ?? null : null;
}

async function readJson(request: Request): Promise<unknown> {
  try {
    const text = await request.text();
    return text.length <= 4096 ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const username = getUsername(request);
  if (!username) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!process.env.CRON_SECRET || !getPushConfig()) {
    return NextResponse.json({ error: "Push notifications are not configured" }, { status: 503 });
  }
  const value = await readJson(request);
  const device = readPushSubscription(value);
  if (!device) return NextResponse.json({ error: "Unsupported or invalid subscription" }, { status: 400 });
  const preferences = value && typeof value === "object" && "preferences" in value
    ? readPushPreferences(value.preferences) : defaultPushPreferences;
  if (!preferences) return NextResponse.json({ error: "Invalid reminder preferences" }, { status: 400 });

  const saved = await rememberPushDevice(username, device, request.cookies.get(PUSH_DEVICE_COOKIE)?.value, preferences);
  if (!saved) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const response = NextResponse.json({ enabled: true });
  response.cookies.set(PUSH_DEVICE_COOKIE, device.device_id, {
    path: "/",
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export async function PATCH(request: NextRequest) {
  const username = getUsername(request);
  if (!username) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const preferences = readPushPreferences(await readJson(request));
  if (!preferences) return NextResponse.json({ error: "Invalid reminder preferences" }, { status: 400 });
  const saved = await updatePushDevicePreferences(username, request.cookies.get(PUSH_DEVICE_COOKIE)?.value, preferences);
  if (!saved) return NextResponse.json({ error: "Device registration not found" }, { status: 404 });
  return NextResponse.json({ preferences });
}

export async function DELETE(request: NextRequest) {
  const username = getUsername(request);
  if (!username) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await forgetPushDevice(username, request.cookies.get(PUSH_DEVICE_COOKIE)?.value);
  const response = NextResponse.json({ enabled: false });
  response.cookies.delete(PUSH_DEVICE_COOKIE);
  return response;
}
