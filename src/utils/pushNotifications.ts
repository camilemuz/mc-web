import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { getMessaging, getToken, onMessage, isSupported, MessagePayload } from 'firebase/messaging';
import { app, db, OperationType, handleFirestoreError } from '../firebase';
import { ClubAlert, ClubAlertCategory, PushTopic } from '../types';

const PREFS_STORAGE_KEY = 'mc_push_prefs_v1';

export interface StoredPushPrefs {
  enabled: boolean;
  subId: string | null;
  mode: 'fcm' | 'browser';
  token?: string;
  topics: PushTopic[];
  lastSeenAlertId?: string;
}

export interface SubscribeResult {
  ok: boolean;
  mode: 'fcm' | 'browser';
  permission: NotificationPermission | 'unsupported';
  token?: string;
  subId?: string;
  message: string;
}

export const DEFAULT_PUSH_TOPICS: PushTopic[] = ['partidos', 'noticias', 'avisos'];

export function getVapidKey(): string {
  const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FIREBASE_VAPID_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function hasVapidKeyConfigured(): boolean {
  return getVapidKey().length >= 20;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function loadPushPrefs(): StoredPushPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPushPrefs>;
      const validTopics = Array.isArray(parsed.topics)
        ? (parsed.topics.filter((t): t is PushTopic =>
            t === 'partidos' || t === 'noticias' || t === 'avisos'
          ) as PushTopic[])
        : DEFAULT_PUSH_TOPICS;
      return {
        enabled: Boolean(parsed.enabled),
        subId: typeof parsed.subId === 'string' && parsed.subId.length >= 16 ? parsed.subId : null,
        mode: parsed.mode === 'fcm' ? 'fcm' : 'browser',
        token: typeof parsed.token === 'string' ? parsed.token : undefined,
        topics: validTopics.length > 0 ? validTopics : DEFAULT_PUSH_TOPICS,
        lastSeenAlertId:
          typeof parsed.lastSeenAlertId === 'string' ? parsed.lastSeenAlertId : undefined,
      };
    }
  } catch {
    // Ignore storage parse error
  }
  return {
    enabled: false,
    subId: null,
    mode: 'browser',
    topics: [...DEFAULT_PUSH_TOPICS],
  };
}

export function savePushPrefs(prefs: StoredPushPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage write error
  }
}

function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Web';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Web';
  if (/Windows/i.test(ua)) return 'Windows Web';
  if (/Mac/i.test(ua)) return 'macOS Web';
  return 'Web';
}

function generateRandomHex(bytesLength = 16): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(bytesLength);
    crypto.getRandomValues(buf);
    return Array.from(buf)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2).padEnd(20, '0')}`.slice(
    0,
    bytesLength * 2
  );
}

async function deriveSubscriptionId(prefix: 'fcm' | 'web', source: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const encoded = new TextEncoder().encode(source);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32);
      return `${prefix}_${hex}`;
    } catch {
      // Fall through to deterministic fallback
    }
  }
  const clean = source.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return `${prefix}_${clean.padEnd(24, '0')}`;
}

export function alertCategoryToTopic(category: ClubAlertCategory): PushTopic {
  if (category === 'partido') return 'partidos';
  if (category === 'noticia') return 'noticias';
  return 'avisos';
}

export function alertMatchesTopics(category: ClubAlertCategory, topics: PushTopic[]): boolean {
  return topics.includes(alertCategoryToTopic(category));
}

async function persistSubscriptionInFirestore(params: {
  subId: string;
  token: string;
  mode: 'fcm' | 'browser';
  topics: PushTopic[];
}): Promise<void> {
  const cleanTopics: PushTopic[] =
    params.topics.length > 0 ? params.topics.slice(0, 3) : ['partidos', 'noticias'];
  const docData = {
    id: params.subId,
    token: params.token.slice(0, 512),
    mode: params.mode,
    topics: cleanTopics,
    platform: detectPlatformLabel().slice(0, 80),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'push_subscriptions', params.subId), docData);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') return;
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `push_subscriptions/${params.subId}`,
      false
    );
  }
}

/**
 * Requests notification permission, registers the FCM Service Worker when supported
 * and configured with VITE_FIREBASE_VAPID_KEY, and stores the subscription in Firestore.
 */
export async function subscribeToClubPush(
  selectedTopics: PushTopic[] = DEFAULT_PUSH_TOPICS
): Promise<SubscribeResult> {
  const topics: PushTopic[] =
    selectedTopics.length > 0 ? selectedTopics : ['partidos', 'noticias'];
  const currentPrefs = loadPushPrefs();

  if (typeof window === 'undefined' || !('Notification' in window)) {
    const subId = currentPrefs.subId || `web_${generateRandomHex(16)}`;
    const fallbackToken = `browser-inapp-${subId}`;
    await persistSubscriptionInFirestore({
      subId,
      token: fallbackToken,
      mode: 'browser',
      topics,
    });
    savePushPrefs({
      ...currentPrefs,
      enabled: true,
      subId,
      mode: 'browser',
      token: fallbackToken,
      topics,
    });
    return {
      ok: true,
      mode: 'browser',
      permission: 'unsupported',
      subId,
      message: 'Alertas en vivo activadas en el sitio (este navegador no soporta Web Push nativo).',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = 'denied';
    }
  }

  if (permission === 'denied') {
    return {
      ok: false,
      mode: 'browser',
      permission: 'denied',
      message:
        'Las notificaciones están bloqueadas en tu navegador. Habilítalas desde el candado de la barra de direcciones.',
    };
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      mode: 'browser',
      permission,
      message: 'No se otorgó permiso para mostrar notificaciones.',
    };
  }

  const vapidKey = getVapidKey();
  if (vapidKey.length >= 20 && 'serviceWorker' in navigator) {
    try {
      const fcmSupported = await isSupported();
      if (fcmSupported) {
        const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
          scope: '/',
        });
        await navigator.serviceWorker.ready;
        const messaging = getMessaging(app);
        const fcmToken = await getToken(messaging, {
          vapidKey,
          serviceWorkerRegistration: registration,
        });

        if (fcmToken && fcmToken.length >= 16) {
          const subId = await deriveSubscriptionId('fcm', fcmToken);
          await persistSubscriptionInFirestore({
            subId,
            token: fcmToken,
            mode: 'fcm',
            topics,
          });
          savePushPrefs({
            ...currentPrefs,
            enabled: true,
            subId,
            mode: 'fcm',
            token: fcmToken,
            topics,
          });
          return {
            ok: true,
            mode: 'fcm',
            permission: 'granted',
            token: fcmToken,
            subId,
            message: 'Notificaciones Push FCM activadas. Recibirás avisos incluso con la web cerrada.',
          };
        }
      }
    } catch (err) {
      console.warn('FCM token registration fallback to browser notifications:', err);
    }
  }

  // Graceful browser-notification subscription (works immediately even before VAPID key is set)
  const subId = currentPrefs.subId || `web_${generateRandomHex(16)}`;
  const browserToken = `browser-notif-${subId}`;
  await persistSubscriptionInFirestore({
    subId,
    token: browserToken,
    mode: 'browser',
    topics,
  });
  savePushPrefs({
    ...currentPrefs,
    enabled: true,
    subId,
    mode: 'browser',
    token: browserToken,
    topics,
  });

  return {
    ok: true,
    mode: 'browser',
    permission: 'granted',
    subId,
    message:
      'Alertas activadas en tu navegador. Recibirás avisos inmediatos de nuevos partidos y noticias urgentes.',
  };
}

export async function updateClubPushTopics(topics: PushTopic[]): Promise<void> {
  const safeTopics: PushTopic[] = topics.length > 0 ? topics : ['partidos'];
  const current = loadPushPrefs();
  const next: StoredPushPrefs = {
    ...current,
    topics: safeTopics,
  };
  savePushPrefs(next);

  if (next.enabled && next.subId && next.token) {
    await persistSubscriptionInFirestore({
      subId: next.subId,
      token: next.token,
      mode: next.mode,
      topics: safeTopics,
    });
  }
}

export async function unsubscribeFromClubPush(): Promise<void> {
  const current = loadPushPrefs();
  if (current.subId && current.subId.length >= 24) {
    try {
      await deleteDoc(doc(db, 'push_subscriptions', current.subId));
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'permission-denied') {
        handleFirestoreError(
          error,
          OperationType.DELETE,
          `push_subscriptions/${current.subId}`,
          false
        );
      }
    }
  }
  savePushPrefs({
    ...current,
    enabled: false,
    token: undefined,
  });
}

/**
 * Listens for foreground Firebase Cloud Messaging messages while the tab is open.
 */
export function listenForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void
): () => void {
  let active = true;
  let unsubscribeFn: (() => void) | null = null;

  if (typeof window === 'undefined') return () => {};

  isSupported()
    .then((supported) => {
      if (!active || !supported) return;
      try {
        const messaging = getMessaging(app);
        unsubscribeFn = onMessage(messaging, (payload) => {
          onPayload(payload);
        });
      } catch {
        // Ignore messaging init error in unsupported/sandboxed contexts
      }
    })
    .catch(() => {});

  return () => {
    active = false;
    if (unsubscribeFn) {
      unsubscribeFn();
    }
  };
}

/**
 * Displays a native OS/browser notification for a newly published Club MC alert.
 */
export async function showBrowserClubNotification(alert: {
  id: string;
  title: string;
  body: string;
  linkSection?: string;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const targetSection =
    alert.linkSection && alert.linkSection.startsWith('#') ? alert.linkSection : '#match-center';

  const options: NotificationOptions = {
    body: alert.body,
    icon: '/logo-mc-shield.png',
    badge: '/logo-mc-shield.png',
    tag: alert.id,
    data: { linkSection: targetSection },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(alert.title, options);
        return;
      }
    }
    const notif = new Notification(alert.title, options);
    notif.onclick = () => {
      window.focus();
      const targetId = targetSection.replace(/^#/, '');
      const el = document.getElementById(targetId);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      notif.close();
    };
  } catch {
    // Ignore browser notification errors in restricted contexts
  }
}

export function formatAlertTimestamp(date = new Date()): string {
  try {
    return date.toLocaleString('es-BO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Hace un momento';
  }
}

export function isClubAlertRecent(alert: ClubAlert, maxAgeMs = 1000 * 60 * 5): boolean {
  if (!alert.createdAtMs) return false;
  return Date.now() - alert.createdAtMs <= maxAgeMs;
}
