import { AuthStatusInfo, AuthUser, BidangPembuatSpd } from '../types/spd';
import { getFirebaseIdToken, signOutFirebase } from '../firebase';

const GOOGLE_ONLY_SESSION_MARKER = 'firebase-google-session';

// Simpan token sesi hanya di memori JS (tidak pernah di localStorage/sessionStorage)
let memoryAdminToken = '';
let memoryAdminName = 'Administrator';
let memoryUserToken = '';
let memoryUserProfile: AuthUser | null = null;

// Bersihkan sisa key lama di sessionStorage bila ada
try {
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem('spd_trenggalek_admin_token_v1');
    window.sessionStorage.removeItem('spd_trenggalek_admin_name_v1');
  }
} catch {
  // Abaikan
}

export interface AdminSessionStatus {
  authenticated: boolean;
  adminName?: string;
  expiresAt?: number;
  needsAdminSetup?: boolean;
}

export interface VerifyCodeResult {
  ok: boolean;
  adminName?: string;
  locked?: boolean;
  needsAdminSetup?: boolean;
  retryAfterSeconds?: number;
  remainingAttempts?: number;
  message?: string;
}

export interface ChangeCodeResult {
  ok: boolean;
  message: string;
  sessionExpired?: boolean;
}

export interface UserLoginResult {
  ok: boolean;
  user?: AuthUser;
  locked?: boolean;
  retryAfterSeconds?: number;
  remainingAttempts?: number;
  message?: string;
}

export function getStoredAdminToken(): string {
  return memoryAdminToken;
}

export function getStoredAdminName(): string {
  return memoryAdminName || 'Administrator';
}

export function getStoredUserToken(): string {
  return memoryUserToken;
}

export function getStoredUserProfile(): AuthUser | null {
  return memoryUserProfile;
}

export function setStoredAdminSession(token: string, adminName?: string): void {
  memoryAdminToken = token;
  if (adminName && adminName.trim()) {
    memoryAdminName = adminName.trim();
  }
}

export function clearStoredAdminToken(): void {
  memoryAdminToken = '';
  memoryAdminName = 'Administrator';
  try {
    window.sessionStorage.removeItem('spd_trenggalek_admin_token_v1');
    window.sessionStorage.removeItem('spd_trenggalek_admin_name_v1');
  } catch {
    // Abaikan
  }
}

export function setStoredUserSession(token: string, user: AuthUser): void {
  memoryUserToken = token;
  memoryUserProfile = user;
}

export function setGoogleBidangSession(user: AuthUser): void {
  memoryUserToken = GOOGLE_ONLY_SESSION_MARKER;
  memoryUserProfile = user;
}

export function clearStoredUserSession(): void {
  memoryUserToken = '';
  memoryUserProfile = null;
}

export function adminAuthHeaders(): Record<string, string> {
  if (!memoryAdminToken) return {};
  return {
    Authorization: `Bearer ${memoryAdminToken}`,
    'x-admin-token': memoryAdminToken,
  };
}

export async function adminAuthHeadersAsync(): Promise<Record<string, string>> {
  const headers = adminAuthHeaders();
  const fbToken = await getFirebaseIdToken();
  if (fbToken) {
    headers['x-firebase-id-token'] = fbToken;
  }
  return headers;
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (memoryAdminToken) {
    headers['x-admin-token'] = memoryAdminToken;
    headers.Authorization = `Bearer ${memoryAdminToken}`;
  }
  if (memoryUserToken && memoryUserToken !== GOOGLE_ONLY_SESSION_MARKER) {
    headers['x-user-token'] = memoryUserToken;
    if (!headers.Authorization) {
      headers.Authorization = `Bearer ${memoryUserToken}`;
    }
  }
  return headers;
}

export async function getAuthHeadersAsync(): Promise<Record<string, string>> {
  const headers = getAuthHeaders();
  const fbToken = await getFirebaseIdToken();
  if (fbToken) {
    headers['x-firebase-id-token'] = fbToken;
  }
  return headers;
}

export async function fetchAuthStatus(): Promise<AuthStatusInfo> {
  try {
    const res = await fetch('/api/auth/status');
    if (!res.ok) {
      return { hasUsers: false, needsAdminSetup: false };
    }
    const data = (await res.json()) as Partial<AuthStatusInfo>;
    return {
      hasUsers: Boolean(data.hasUsers),
      needsAdminSetup: Boolean(data.needsAdminSetup),
    };
  } catch {
    return { hasUsers: false, needsAdminSetup: false };
  }
}

export async function loginUserByBidang(
  username: string,
  password: string
): Promise<UserLoginResult> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username, password }),
    });
    const data = (await res.json()) as UserLoginResult & { token?: string };
    if (res.ok && data.ok && data.token && data.user) {
      setStoredUserSession(data.token, data.user);
      return { ok: true, user: data.user };
    }
    return {
      ok: false,
      locked: Boolean(data.locked || res.status === 429),
      retryAfterSeconds: data.retryAfterSeconds,
      remainingAttempts: data.remainingAttempts,
      message: data.message || 'Username atau kata sandi tidak sesuai.',
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server autentikasi. Pastikan server berjalan.',
    };
  }
}

export async function setupInitialUser(payload: {
  username: string;
  fullName: string;
  bidang: BidangPembuatSpd;
  password: string;
}): Promise<UserLoginResult> {
  try {
    const res = await fetch('/api/auth/setup-initial-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as UserLoginResult & { token?: string };
    if (res.ok && data.ok && data.token && data.user) {
      setStoredUserSession(data.token, data.user);
      return { ok: true, user: data.user };
    }
    return {
      ok: false,
      message: data.message || 'Gagal mengaktifkan akun pengguna awal.',
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server autentikasi.',
    };
  }
}

export async function changeUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const authHeaders = await getAuthHeadersAsync();
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = (await res.json()) as { ok?: boolean; message?: string };
    return {
      ok: Boolean(res.ok && data.ok),
      message: data.message || (res.ok ? 'Kata sandi diperbarui.' : 'Gagal memperbarui kata sandi.'),
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server.',
    };
  }
}

export async function logoutAllSessions(): Promise<void> {
  const headers = getAuthHeaders();
  clearStoredUserSession();
  clearStoredAdminToken();
  try {
    await signOutFirebase();
  } catch {
    // Abaikan jika tidak ada sesi Firebase aktif
  }
  if (!headers.Authorization && !headers['x-admin-token'] && !headers['x-user-token']) {
    return;
  }
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers,
    });
  } catch {
    // Token memori sudah dibersihkan
  }
}

export async function checkAdminSession(): Promise<AdminSessionStatus> {
  const token = getStoredAdminToken();
  if (!token) {
    return { authenticated: false };
  }

  try {
    const res = await fetch('/api/admin/session', {
      method: 'GET',
      headers: {
        ...adminAuthHeaders(),
      },
    });
    if (!res.ok) {
      clearStoredAdminToken();
      return { authenticated: false };
    }
    const data = (await res.json()) as AdminSessionStatus;
    if (!data.authenticated) {
      clearStoredAdminToken();
      return { authenticated: false, needsAdminSetup: data.needsAdminSetup };
    }
    if (data.adminName) {
      setStoredAdminSession(token, data.adminName);
    }
    return data;
  } catch {
    return { authenticated: false };
  }
}

export async function setupInitialAdminCode(
  code: string,
  adminName = 'Administrator'
): Promise<VerifyCodeResult> {
  try {
    const fbToken = await getFirebaseIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (fbToken) {
      headers['x-firebase-id-token'] = fbToken;
    }
    const res = await fetch('/api/admin/setup', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code, adminName }),
    });
    const data = (await res.json()) as VerifyCodeResult & {
      token?: string;
      adminName?: string;
    };
    if (res.ok && data.ok && data.token) {
      setStoredAdminSession(data.token, data.adminName || adminName);
      return { ok: true, adminName: data.adminName || adminName };
    }
    return {
      ok: false,
      message: data.message || 'Gagal mengatur kode akses awal Administrator.',
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server autentikasi.',
    };
  }
}

export async function verifyAdminCode(
  code: string,
  adminName = 'Administrator'
): Promise<VerifyCodeResult> {
  try {
    const fbToken = await getFirebaseIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (fbToken) {
      headers['x-firebase-id-token'] = fbToken;
    }
    const res = await fetch('/api/admin/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code, adminName }),
    });

    const data = (await res.json()) as VerifyCodeResult & {
      token?: string;
      adminName?: string;
    };

    if (res.ok && data.ok && data.token) {
      setStoredAdminSession(data.token, data.adminName || adminName);
      return { ok: true, adminName: data.adminName || adminName };
    }

    return {
      ok: false,
      locked: Boolean(data.locked || res.status === 429),
      needsAdminSetup: Boolean(data.needsAdminSetup),
      retryAfterSeconds: data.retryAfterSeconds,
      remainingAttempts: data.remainingAttempts,
      message:
        data.message ||
        'Kode Akses Salah! Anda Tidak Memiliki Izin untuk Mengakses Menu Ini.',
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server autentikasi. Pastikan server berjalan.',
    };
  }
}

export async function logoutAdminSession(): Promise<void> {
  const token = getStoredAdminToken();
  clearStoredAdminToken();
  if (!token) return;

  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-admin-token': token,
      },
    });
  } catch {
    // Token client sudah dihapus
  }
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): Promise<ChangeCodeResult> {
  try {
    const headers = await adminAuthHeadersAsync();
    const res = await fetch('/api/admin/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        currentPassword,
        newPassword,
        confirmPassword,
      }),
    });

    const data = (await res.json()) as { ok?: boolean; message?: string };

    if (res.status === 401 && data.message?.toLowerCase().includes('sesi')) {
      clearStoredAdminToken();
      return {
        ok: false,
        sessionExpired: true,
        message: data.message,
      };
    }

    return {
      ok: Boolean(res.ok && data.ok),
      message:
        data.message ||
        (res.ok
          ? 'Password Admin berhasil diperbarui dan disimpan ke database.'
          : 'Gagal memperbarui password Admin.'),
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server autentikasi.',
    };
  }
}

export async function changeAdminCode(
  currentCode: string,
  newCode: string
): Promise<ChangeCodeResult> {
  return changeAdminPassword(currentCode, newCode, newCode);
}
