import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  enableNetwork,
  Firestore,
} from 'firebase/firestore';

// Public Web SDK configuration for Firebase project: club-mc-web
const firebaseConfig = {
  apiKey: 'AIzaSyAoQOpbVua0-aFIO7p1JLEk5FsvTg--lWY',
  authDomain: 'club-mc-web.firebaseapp.com',
  projectId: 'club-mc-web',
  storageBucket: 'club-mc-web.firebasestorage.app',
  messagingSenderId: '856788529195',
  appId: '1:856788529195:web:3fce0bfa739d880f503a6e',
};

export const ADMIN_EMAIL = 'lemuzmujiquita@gmail.com';

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

const globalForFirebase = globalThis as typeof globalThis & {
  __MC_FIRESTORE_DB__?: Firestore;
  __MC_ONLINE_LISTENER_BOUND__?: boolean;
};

function createFirestoreInstance(): Firestore {
  if (globalForFirebase.__MC_FIRESTORE_DB__) {
    return globalForFirebase.__MC_FIRESTORE_DB__;
  }
  let instance: Firestore;
  try {
    instance = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      localCache: memoryLocalCache(),
      ignoreUndefinedProperties: true,
    });
  } catch {
    instance = getFirestore(app);
  }
  globalForFirebase.__MC_FIRESTORE_DB__ = instance;
  return instance;
}

export const db = createFirestoreInstance();

if (typeof window !== 'undefined' && !globalForFirebase.__MC_ONLINE_LISTENER_BOUND__) {
  globalForFirebase.__MC_ONLINE_LISTENER_BOUND__ = true;
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });
}

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  rethrow = false
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (rethrow) {
    throw new Error(JSON.stringify(errInfo));
  }
  return errInfo;
}

/**
 * Ensures Firestore document IDs strictly match `^[a-zA-Z0-9_\-]+$` (<= 128 chars).
 */
export function sanitizeId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

/**
 * Recursively removes `undefined` fields (Firestore rejects undefined values).
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Resizes and compresses an uploaded image (from camera, file or gallery)
 * to WebP (preserving transparency or crisp colors) so CMS uploads stay
 * high quality and safely under Firestore's document limit (under ~380KB base64).
 */
export async function compressImageFile(
  file: File,
  maxDim = 640,
  quality = 0.8
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onerror = () => reject(new Error('Formato de imagen inválido o no soportado'));
    i.onload = () => resolve(i);
    i.src = dataUrl;
  });

  const stages = [
    { dim: maxDim, q: quality },
    { dim: Math.min(maxDim, 520), q: 0.74 },
    { dim: 420, q: 0.68 },
    { dim: 340, q: 0.6 }
  ];

  let bestResult = dataUrl;

  for (const stage of stages) {
    const scale = Math.min(1, stage.dim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    let compressed = canvas.toDataURL('image/webp', stage.q);
    if (!compressed.startsWith('data:image/webp') || compressed.length > 400000) {
      const jpeg = canvas.toDataURL('image/jpeg', stage.q);
      if (jpeg.length < compressed.length) {
        compressed = jpeg;
      }
    }

    bestResult = compressed;
    if (compressed.length <= 380000) {
      break;
    }
  }

  return bestResult;
}
