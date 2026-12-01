import { createHash, ECDH } from "node:crypto";
import { db } from "@/lib/db";
import { defaultPushPreferences, type PushPreferences } from "@/lib/push-preferences";
import { ensureSchema } from "@/lib/store.shared";

export const PUSH_DEVICE_COOKIE = "tokoebo_push_device";

type Device = {
  device_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

function isProvider(host: string) {
  return host === "fcm.googleapis.com" ||
    host === "push.services.mozilla.com" || host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" || host.endsWith(".web.push.apple.com") ||
    host === "notify.windows.com" || host.endsWith(".notify.windows.com");
}

export function readPushSubscription(value: unknown): Device | null {
  if (typeof value !== "object" || !value) return null;
  const { endpoint, keys } = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (
    typeof endpoint !== "string" || endpoint.length > 2048 || endpoint !== endpoint.trim() ||
    typeof p256dh !== "string" || !/^[\w-]{87}$/.test(p256dh) ||
    typeof auth !== "string" || !/^[\w-]{22}$/.test(auth)
  ) return null;

  try {
    const target = new URL(endpoint);
    if (
      target.protocol !== "https:" || target.port || target.username || target.password ||
      target.hash || (target.pathname === "/" && !target.search) || !isProvider(target.hostname)
    ) return null;
    const publicKey = Buffer.from(p256dh, "base64url");
    const authKey = Buffer.from(auth, "base64url");
    if (publicKey[0] !== 4 || publicKey.toString("base64url") !== p256dh ||
      authKey.toString("base64url") !== auth) return null;
    ECDH.convertKey(publicKey, "prime256v1");
    return { device_id: createHash("sha256").update(target.href).digest("hex"), endpoint: target.href, p256dh, auth };
  } catch {
    return null;
  }
}

export async function getPushDevicePreferences(username: string, deviceId: string | undefined) {
  if (!deviceId || !/^[a-f0-9]{64}$/.test(deviceId)) return null;
  await ensureSchema();
  const result = await db.query<PushPreferences>(
    `select dispatch_reminders as dispatch, payment_reminders as payment
     from push_subscriptions where device_id = $1 and username = $2`, [deviceId, username],
  );
  return result.rows[0] ?? null;
}

export async function rememberPushDevice(
  username: string,
  device: Device,
  previousId: string | undefined,
  preferences: PushPreferences = defaultPushPreferences,
) {
  await ensureSchema();
  const result = await db.query(
    `
      with enrolled as (
        insert into push_subscriptions (device_id, username, endpoint, p256dh, auth, dispatch_reminders, payment_reminders)
        select $1, username, $3, $4, $5, $7, $8 from public.users where username = $2 and is_active
        on conflict (device_id) do update set
          username = excluded.username, endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
          dispatch_reminders = excluded.dispatch_reminders, payment_reminders = excluded.payment_reminders
        returning device_id
      ), retired as (
        delete from push_subscriptions
        where device_id = $6 and username = $2 and device_id <> $1 and exists (select 1 from enrolled)
      )
      select device_id from enrolled
    `,
    [
      device.device_id, username, device.endpoint, device.p256dh, device.auth,
      previousId ?? null, preferences.dispatch, preferences.payment,
    ],
  );
  return Boolean(result.rowCount);
}

export async function updatePushDevicePreferences(username: string, deviceId: string | undefined, preferences: PushPreferences) {
  if (!deviceId || !/^[a-f0-9]{64}$/.test(deviceId)) return false;
  await ensureSchema();
  const result = await db.query(
    `update push_subscriptions as device
     set dispatch_reminders = $3, payment_reminders = $4
     where device.device_id = $1 and device.username = $2
       and exists (select 1 from public.users where username = device.username and is_active)`,
    [deviceId, username, preferences.dispatch, preferences.payment],
  );
  return Boolean(result.rowCount);
}

export async function forgetPushDevice(username: string, deviceId: string | undefined) {
  if (!deviceId || !/^[a-f0-9]{64}$/.test(deviceId)) return;
  await ensureSchema();
  await db.query("delete from push_subscriptions where device_id = $1 and username = $2", [deviceId, username]);
}

export async function claimPushDevices(date: string, available: PushPreferences) {
  await ensureSchema();
  const result = await db.query<Device & PushPreferences>(
    `
      update push_subscriptions as device
      set last_reminder_date = $1
      where device.last_reminder_date is distinct from $1::date
        and ((device.dispatch_reminders and $2) or (device.payment_reminders and $3))
        and exists (select 1 from public.users where username = device.username and is_active)
      returning device_id, endpoint, p256dh, auth, dispatch_reminders as dispatch, payment_reminders as payment
    `,
    [date, available.dispatch, available.payment],
  );
  return result.rows;
}

export async function releasePushDevice(device: Device, date: string, expired: boolean) {
  // A concurrent re-enrollment with different keys should keep its subscription.
  const params = [device.device_id, date, device.p256dh, device.auth];
  const match = "where device_id = $1 and last_reminder_date = $2 and p256dh = $3 and auth = $4";
  await db.query(expired ? `delete from push_subscriptions ${match}` :
    `update push_subscriptions set last_reminder_date = null ${match}`, params);
}
