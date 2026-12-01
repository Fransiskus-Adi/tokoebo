self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  try {
    const data = event.data.json();
    if (typeof data?.title !== 'string' || typeof data.body !== 'string') return;
    event.waitUntil(self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon-192x192.png',
      tag: 'transaction-reminders',
    }));
  } catch {
    // Ignore invalid push payloads.
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#reminders'));
});
