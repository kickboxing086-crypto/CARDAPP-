/* CARDAPP Service Worker - Real Background & Screen-Off Push Notifications */
const SW_VERSION = 'cardapp-sw-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'CARDAPP • Nova Atualização',
    body: 'Você tem uma atualização importante do seu pedido.',
    url: '/?view=cliente',
    tag: `cardapp-push-${Date.now()}`,
    storeId: '',
    orderId: '',
    role: 'customer',
    status: '',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // ignore
      }
    }
  }

  const title = payload.title || 'CARDAPP';
  const options = {
    body: payload.body || 'Nova atualização em tempo real.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || `cardapp-${payload.orderId || Date.now()}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [240, 120, 240, 120, 360],
    timestamp: Date.now(),
    data: {
      url: payload.url || '/?view=cliente',
      storeId: payload.storeId || '',
      orderId: payload.orderId || '',
      role: payload.role || 'customer',
      status: payload.status || '',
    },
  };

  const notifyClientsPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clientList) => {
      clientList.forEach((client) => {
        try {
          client.postMessage({
            type: 'CARDAPP_PUSH_RECEIVED',
            payload,
          });
        } catch {
          // ignore
        }
      });
    })
    .catch(() => {});

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      notifyClientsPromise,
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/?view=cliente';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url && 'focus' in client) {
            client.focus();
            try {
              client.postMessage({
                type: 'CARDAPP_NOTIFICATION_CLICKED',
                data,
              });
            } catch {
              // ignore
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
