/* eslint-disable no-undef */
// Firebase Cloud Messaging Background Service Worker for Club MC Martín Careaga (club-mc-web)
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyAoQOpbVua0-aFIO7p1JLEk5FsvTg--lWY',
  authDomain: 'club-mc-web.firebaseapp.com',
  projectId: 'club-mc-web',
  storageBucket: 'club-mc-web.firebasestorage.app',
  messagingSenderId: '856788529195',
  appId: '1:856788529195:web:3fce0bfa739d880f503a6e',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title =
    (payload && payload.notification && payload.notification.title) ||
    (payload && payload.data && payload.data.title) ||
    'Club MC Martín Careaga';
  const body =
    (payload && payload.notification && payload.notification.body) ||
    (payload && payload.data && payload.data.body) ||
    'Nueva actualización oficial del Club MC.';
  const linkSection = (payload && payload.data && payload.data.linkSection) || '#match-center';

  const notificationOptions = {
    body,
    icon: '/logo-mc-shield.png',
    badge: '/logo-mc-shield.png',
    tag: (payload && payload.data && payload.data.alertId) || 'club-mc-push',
    data: { linkSection },
  };

  return self.registration.showNotification(title, notificationOptions);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawSection =
    (event.notification && event.notification.data && event.notification.data.linkSection) || '';
  const safeHash =
    typeof rawSection === 'string' && rawSection.startsWith('#') ? rawSection : '#match-center';
  const targetUrl = new URL(`/${safeHash}`, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          if ('navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
