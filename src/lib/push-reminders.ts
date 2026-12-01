import { createECDH } from "node:crypto";
import { sendNotification } from "web-push";
import { claimPushDevices, releasePushDevice } from "@/lib/push-subscriptions";
import { listTransactions } from "@/lib/store.transaction";
import { getTransactionReminders } from "@/lib/transaction-reminders";

export function getPushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  try {
    const contact = new URL(subject);
    if (contact.protocol !== "mailto:" && contact.protocol !== "https:") return null;
    const key = createECDH("prime256v1");
    key.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (key.getPublicKey().toString("base64url") !== publicKey ||
      key.getPrivateKey().length > 32 || !/^[\w-]{43}$/.test(privateKey)) return null;
    return { subject, publicKey, privateKey };
  } catch {
    return null;
  }
}

export async function sendTransactionReminders(config: NonNullable<ReturnType<typeof getPushConfig>>) {
  const { today, dispatch, payment } = getTransactionReminders(await listTransactions());
  if (!dispatch.length && !payment.length) return { sent: 0, expired: 0, failed: 0 };

  const devices = await claimPushDevices(today, { dispatch: dispatch.length > 0, payment: payment.length > 0 });
  const results = await Promise.all(devices.map(async (device) => {
    const body = [
      device.dispatch && dispatch.length && `${dispatch.length} paket perlu dikirim.`,
      device.payment && payment.length && `${payment.length} tagihan jatuh tempo.`,
    ].filter(Boolean).join(" ");
    try {
      await sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({ title: "Pengingat transaksi Eboo Bakery", body }),
        { vapidDetails: config, TTL: 12 * 60 * 60, topic: "transaction-reminders", timeout: 8000 },
      );
      return "sent";
    } catch (error) {
      const statusCode = (error as { statusCode?: number })?.statusCode;
      const expired = statusCode === 404 || statusCode === 410;
      await releasePushDevice(device, today, expired);
      return expired ? "expired" : "failed";
    }
  }));
  return {
    sent: results.filter((result) => result === "sent").length,
    expired: results.filter((result) => result === "expired").length,
    failed: results.filter((result) => result === "failed").length,
  };
}
