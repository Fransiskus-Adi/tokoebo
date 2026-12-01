"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { defaultPushPreferences, type PushPreferences } from "@/lib/push-preferences";

const subscribeToSupport = () => () => {};
const serverSupport = () => null;
const browserSupport = () => window.isSecureContext && "serviceWorker" in navigator &&
  "PushManager" in window && "Notification" in window;
const subscriptionPath = "/api/reminders/device";

function applicationServerKey(publicKey: string) {
  const base64 = publicKey.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function getNotificationRegistration() {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Izinkan notifikasi di pengaturan perangkat atau browser, lalu coba lagi.");
  }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) {
    throw new Error("Aplikasi sedang menyiapkan notifikasi. Coba lagi sebentar.");
  }
  return registration;
}

export function DeviceReminders({
  publicKey, initialPreferences,
}: { publicKey: string | null; initialPreferences: PushPreferences | null }) {
  const supported = useSyncExternalStore(subscribeToSupport, browserSupport, serverSupport);
  const [saved, setSaved] = useState(initialPreferences);
  const [preferences, setPreferences] = useState(initialPreferences ?? defaultPushPreferences);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const selected = preferences.dispatch || preferences.payment;
  const changed = !saved || saved.dispatch !== preferences.dispatch || saved.payment !== preferences.payment;

  async function updateDevice(action: "enable" | "save" | "disable" | "test") {
    setFeedback(null);
    setBusy(true);
    try {
      if (action === "disable") {
        const response = await fetch(subscriptionPath, { method: "DELETE" });
        if (!response.ok) throw new Error("Notifikasi belum dapat dimatikan. Coba lagi.");
        setSaved(null);
        if (supported) {
          await navigator.serviceWorker.getRegistration()
            .then((registration) => registration?.pushManager.getSubscription())
            .then((subscription) => subscription?.unsubscribe())
            .catch(() => {});
        }
        return;
      }

      if (action === "test") {
        const registration = await getNotificationRegistration();
        await registration.showNotification("Notifikasi uji Eboo Bakery", {
          body: "Notifikasi dari aplikasi tampil di perangkat ini.",
          icon: "/icon-192x192.png",
          tag: "transaction-reminders-test",
        });
        setFeedback({ text: "Notifikasi uji telah dibuat. Periksa pusat notifikasi perangkat.", error: false });
        return;
      }

      let payload: PushPreferences | (PushSubscriptionJSON & { preferences: PushPreferences }) = preferences;
      if (action === "enable") {
        if (!publicKey) return;
        const registration = await getNotificationRegistration();
        const key = applicationServerKey(publicKey);
        let subscription = await registration.pushManager.getSubscription();
        const previousKey = subscription?.options.applicationServerKey;
        const previousBytes = previousKey ? new Uint8Array(previousKey) : null;
        if (previousBytes && (previousBytes.length !== key.length || !key.every((byte, index) => byte === previousBytes[index]))) {
          await subscription?.unsubscribe();
          subscription = null;
        }
        subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        payload = { ...subscription.toJSON(), preferences };
      }
      const response = await fetch(subscriptionPath, {
        method: action === "enable" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 404 && action === "save") {
        setSaved(null);
        throw new Error("Pendaftaran perangkat kedaluwarsa. Aktifkan kembali notifikasi.");
      }
      if (!response.ok) throw new Error("Pengaturan notifikasi belum dapat disimpan. Coba lagi.");
      setSaved(preferences);
      setFeedback({ text: "Pengaturan perangkat tersimpan.", error: false });
    } catch (error) {
      const text = error instanceof Error && error.name === "Error"
        ? error.message : "Notifikasi belum dapat diatur. Periksa izin perangkat, lalu coba lagi.";
      setFeedback({ text, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="notification-settings-heading" className="rounded-3xl border border-white/70 bg-white/55 p-4 shadow-[0_18px_50px_rgba(76,65,120,0.10)] backdrop-blur-xl sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 id="notification-settings-heading" className="text-lg font-semibold text-slate-950">Pengaturan notifikasi</h2>
        <span className={`rounded-full px-2 py-1 text-xs font-medium ${saved ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{saved ? "Aktif" : "Nonaktif"}</span>
      </div>
      <div className="space-y-4 text-sm">
        <p className="text-xs text-slate-600">Muncul sebagai notifikasi ponsel. Pengingat terjadwal dikirim sekitar pukul 08.00 WIB.</p>
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="mb-2 text-xs font-semibold text-slate-700">Pengingat untuk perangkat ini</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={preferences.dispatch} onChange={(event) => setPreferences({ ...preferences, dispatch: event.target.checked })} className="size-4 accent-violet-700" />
            Paket perlu dikirim
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={preferences.payment} onChange={(event) => setPreferences({ ...preferences, payment: event.target.checked })} className="size-4 accent-violet-700" />
            Tagihan jatuh tempo
          </label>
        </fieldset>
        {!selected && <p className="text-xs text-slate-600">Pilih minimal satu jenis untuk mengaktifkan pengingat.</p>}
        {!publicKey && <p className="text-xs text-slate-600">Pengingat terjadwal belum dikonfigurasi di server.</p>}
        {supported === false && <p className="text-xs text-slate-600">Di iPhone atau iPad, tambahkan aplikasi ke layar utama dan buka dari sana.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy || !selected || !changed || (!saved && (!publicKey || supported !== true))} onClick={() => updateDevice(saved ? "save" : "enable")}>
            {saved ? "Simpan pengaturan" : "Aktifkan notifikasi"}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy || supported !== true} onClick={() => updateDevice("test")}>Kirim notifikasi uji</Button>
          {saved && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => updateDevice("disable")}>Matikan</Button>}
        </div>
        {feedback && <p role={feedback.error ? "alert" : "status"} className={`text-xs ${feedback.error ? "text-rose-700" : "text-emerald-700"}`}>{feedback.text}</p>}
      </div>
    </section>
  );
}
