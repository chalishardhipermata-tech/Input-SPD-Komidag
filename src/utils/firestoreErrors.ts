import { FIRESTORE_DATABASE_ID, FIREBASE_PROJECT_ID, auth } from '../firebase';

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
  path: string | null
): never {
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
  throw new Error(JSON.stringify(errInfo));
}

export function getFirestoreUpgradeUrl(): string {
  return `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;
}

export function formatFirestoreUiError(
  error: unknown,
  fallback = 'Gagal memproses operasi database Firebase.'
): string {
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  let inner = rawMessage;
  try {
    const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      inner = parsed.error;
    }
  } catch {
    // Gunakan pesan asli
  }

  const lower = inner.toLowerCase();
  if (lower.includes('free daily') || lower.includes('quota exceeded')) {
    return `Kuota harian gratis Firebase Firestore telah tercapai (reset otomatis setiap hari pukul 00.00 waktu Pasifik). Upgrade melalui: ${getFirestoreUpgradeUrl()}`;
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Akses Firebase ditolak. Pastikan Anda sudah menghubungkan akun Google yang terdaftar dan memiliki izin sesuai bidang kerja atau Administrator.';
  }
  if (lower.includes('the client is offline') || lower.includes('network')) {
    return 'Koneksi ke Firebase sedang terputus. Periksa jaringan internet Anda.';
  }
  return inner || fallback;
}
