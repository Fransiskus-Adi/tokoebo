import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/auth";
import { forgetPushDevice, PUSH_DEVICE_COOKIE } from "@/lib/push-subscriptions";

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const username = token ? verifyAuthToken(token)?.sub : undefined;
  if (username) {
    try {
      await forgetPushDevice(username, cookieStore.get(PUSH_DEVICE_COOKIE)?.value);
    } catch {
      console.error("Could not remove the device reminder registration during sign-out.");
    }
  }
  cookieStore.delete(PUSH_DEVICE_COOKIE);
  cookieStore.delete(AUTH_COOKIE_NAME);
  return NextResponse.json({ ok: true });
}
