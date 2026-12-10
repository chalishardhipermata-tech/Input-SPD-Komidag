import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import type {
  AuditLogRecord,
  LifecycleStatus,
  PegawaiMasterRecord,
  SpdDocumentRecord,
  UserAccountRecord,
  UserNotificationRecord,
} from './server/database.ts';
import {
  ALLOWED_BIDANG_PEMBUAT,
  AUTH_FILE,
  addAuditLogTx,
  countUsers,
  deleteDocumentCascadeTx,
  deleteUserTx,
  ensureDataDirectories,
  ensureDatabasePersistenceOnStartup,
  exportLegacyDatabaseSnapshot,
  findDocumentById,
  findUserById,
  findUserByUsername,
  getAdminCredential,
  getSettings,
  importDocumentsTx,
  isPegawaiSeeded,
  listAuditLogs,
  listDocuments,
  listNotifications,
  listPegawaiMaster,
  listUsers,
  markNotificationsReadTx,
  normalizeBidangValue,
  normalizeServerDoc,
  replacePegawaiMasterTx,
  runDatabaseBackup,
  saveAdminCredentialTx,
  saveUserTx,
  updateSettingsTx,
  updateUserLastLoginTx,
  upsertDocumentTx,
  writeJsonAtomic,
} from './server/database.ts';
import {
  deleteUserFromFirestoreRest,
  fetchAdminCredentialFromFirestore,
  fetchUsersFromFirestoreRest,
  saveAdminCredentialToFirestore,
  upsertUserToFirestoreRest,
} from './server/firestoreRest.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 menit Admin
const USER_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 jam Pengguna Bidang
const MAX_ATTEMPTS = 3;
const MAX_USER_LOGIN_ATTEMPTS = 5;
const BASE_LOCK_MS = 30 * 1000; // 30 detik

interface StoredAuthRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface RateLimitState {
  failures: number;
  lockCount: number;
  lockedUntil: number;
}

interface AdminSession {
  token: string;
  adminName: string;
  expiresAt: number;
}

interface PublicUserAccount {
  id: string;
  username: string;
  fullName: string;
  bidang: string;
  googleEmail?: string;
  role: 'USER';
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

interface UserSession {
  token: string;
  userId: string;
  username: string;
  fullName: string;
  bidang: string;
  expiresAt: number;
}

const rateLimits = new Map<string, RateLimitState>();
const userLoginRateLimits = new Map<string, RateLimitState>();
const activeSessions = new Map<string, AdminSession>();
const userSessions = new Map<string, UserSession>();
const sseClients = new Set<Response>();

let pendingBackupTimeout: NodeJS.Timeout | null = null;

function scheduleBackgroundBackup(): void {
  if (pendingBackupTimeout) {
    clearTimeout(pendingBackupTimeout);
  }
  pendingBackupTimeout = setTimeout(() => {
    pendingBackupTimeout = null;
    void runDatabaseBackup();
  }, 1500);
  pendingBackupTimeout.unref();
}

function broadcastDbChange(reason = 'sync'): void {
  const payload = `event: db-updated\ndata: ${JSON.stringify({
    reason,
    at: new Date().toISOString(),
  })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function hashCode(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 64).toString('hex');
}

function timingSafeCompareHex(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function timingSafeCompareText(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

function readStoredAdminAuthRecord(): StoredAuthRecord | null {
  ensureDataDirectories();
  if (!fs.existsSync(AUTH_FILE)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (parsed.salt && parsed.hash) {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function needsAdminInitialSetup(): boolean {
  if (getAdminCredential()) return false;
  const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
  if (envCode) return false;
  return readStoredAdminAuthRecord() === null;
}

function verifyAdminPasscode(code: string): boolean {
  const dbCred = getAdminCredential();
  if (dbCred && dbCred.passwordSalt && dbCred.passwordHash) {
    const candidateHash = hashCode(code, dbCred.passwordSalt);
    return timingSafeCompareHex(candidateHash, dbCred.passwordHash);
  }
  const stored = readStoredAdminAuthRecord();
  if (stored) {
    const candidateHash = hashCode(code, stored.salt);
    return timingSafeCompareHex(candidateHash, stored.hash);
  }
  const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
  if (envCode) {
    return timingSafeCompareText(code, envCode);
  }
  return false;
}

function saveAuthRecord(newCode: string, auditLog?: AuditLogRecord): void {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashCode(newCode, salt);
  saveAdminCredentialTx(salt, hash, auditLog);
}

function validateAdminPasswordStrength(password: string): string | null {
  if (password.length < 8 || password.length > 100) {
    return 'Password baru harus terdiri dari 8 hingga 100 karakter.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password baru harus mengandung minimal 1 huruf besar (A-Z).';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password baru harus mengandung minimal 1 huruf kecil (a-z).';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password baru harus mengandung minimal 1 angka (0-9).';
  }
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return 'Password baru harus mengandung minimal 1 karakter simbol (seperti ! @ # $ % & *).';
  }
  return null;
}

function sanitizeUser(user: UserAccountRecord): PublicUserAccount {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    bidang: user.bidang,
    googleEmail: user.googleEmail,
    role: 'USER',
    isActive: Boolean(user.isActive),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt ?? null,
  };
}

function deduplicatePegawai(list: PegawaiMasterRecord[]): PegawaiMasterRecord[] {
  const seenNames = new Set<string>();
  const seenNips = new Set<string>();
  const result: PegawaiMasterRecord[] = [];
  for (const item of list) {
    const nama = (item.nama || '').trim();
    if (!nama) continue;
    const nip = (item.nip || '').trim();
    const normName = nama.toLowerCase().replace(/\s+/g, ' ');
    const normNip = nip.replace(/\D/g, '');
    if (seenNames.has(normName)) continue;
    if (normNip && seenNips.has(normNip)) continue;
    seenNames.add(normName);
    if (normNip) seenNips.add(normNip);
    result.push({
      id: item.id || `ref-${crypto.randomUUID()}`,
      nama,
      nip,
      pangkatGol: (item.pangkatGol || '').trim(),
      jabatan: (item.jabatan || '').trim(),
      unitKerja: (item.unitKerja || '').trim(),
    });
  }
  return result;
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'local-client';
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function extractAdminToken(req: Request): string {
  const customHeader = req.headers['x-admin-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  return extractBearerToken(req);
}

function extractUserToken(req: Request): string {
  const customHeader = req.headers['x-user-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  return extractBearerToken(req);
}

function extractFirebaseIdToken(req: Request): string {
  const fbHeader = req.headers['x-firebase-id-token'];
  if (typeof fbHeader === 'string' && fbHeader.trim()) {
    return fbHeader.trim();
  }
  return '';
}

function getValidAdminSession(req: Request): AdminSession | null {
  const token = extractAdminToken(req);
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(token);
    return null;
  }
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  return session;
}

function getValidUserSession(req: Request): UserSession | null {
  const token = extractUserToken(req);
  if (!token) return null;
  const session = userSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    userSessions.delete(token);
    return null;
  }

  const liveUser = findUserById(session.userId);
  if (!liveUser || !liveUser.isActive) {
    userSessions.delete(token);
    return null;
  }

  // Selalu sinkronkan dengan bidang & nama terbaru di database
  session.bidang = liveUser.bidang;
  session.fullName = liveUser.fullName;
  session.username = liveUser.username;
  session.expiresAt = Date.now() + USER_SESSION_TTL_MS;
  return session;
}

function purgeUserSessions(userId: string): void {
  for (const [token, sess] of userSessions.entries()) {
    if (sess.userId === userId) {
      userSessions.delete(token);
    }
  }
}

interface CallerContext {
  role: 'ADMIN' | 'USER';
  adminSession: AdminSession | null;
  userSession: UserSession | null;
  actorId: string;
  actorName: string;
  bidang: string | null;
}

function resolveCallerContext(req: Request): CallerContext | null {
  const adminSession = getValidAdminSession(req);
  const userSession = getValidUserSession(req);
  if (adminSession) {
    return {
      role: 'ADMIN',
      adminSession,
      userSession,
      actorId: 'admin',
      actorName: adminSession.adminName,
      bidang: null,
    };
  }
  if (userSession) {
    return {
      role: 'USER',
      adminSession: null,
      userSession,
      actorId: userSession.userId,
      actorName: userSession.fullName,
      bidang: userSession.bidang,
    };
  }
  return null;
}

interface AdminAuthenticatedRequest extends Request {
  adminSession?: AdminSession;
}

interface CallerAuthenticatedRequest extends Request {
  caller?: CallerContext;
}

function requireAdminSession(
  req: AdminAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const session = getValidAdminSession(req);
  if (!session) {
    res.status(401).json({
      ok: false,
      message:
        'Akses ditolak. Hanya Administrator yang memiliki izin untuk mengakses fitur ini.',
    });
    return;
  }
  req.adminSession = session;
  next();
}

function requireCallerAuth(
  req: CallerAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const caller = resolveCallerContext(req);
  if (!caller) {
    res.status(401).json({
      ok: false,
      message: 'Sesi login tidak valid atau telah berakhir. Silakan masuk terlebih dahulu.',
    });
    return;
  }
  req.caller = caller;
  next();
}

function isDocOwnedByBidang(doc: SpdDocumentRecord, bidang: string): boolean {
  const docBidang = normalizeBidangValue(doc.bidangPembuat);
  return Boolean(docBidang && docBidang === bidang);
}

function isVisibleToCaller(doc: SpdDocumentRecord, caller: CallerContext): boolean {
  if ((doc.docStatus || 'Aktif') !== 'Aktif') return false;
  if (caller.role === 'ADMIN') return true;
  if (!caller.bidang) return false;
  return isDocOwnedByBidang(doc, caller.bidang);
}

function isNotificationVisibleToCaller(
  notif: UserNotificationRecord,
  caller: CallerContext
): boolean {
  if (caller.role === 'ADMIN') return true;
  if (!caller.userSession) return false;
  if (notif.bidang) {
    return notif.bidang === caller.userSession.bidang;
  }
  return notif.targetUserId === caller.userSession.userId;
}

function buildBidangSummary(documents: SpdDocumentRecord[]) {
  const summary: Array<{
    bidang: string;
    total: number;
    aktif: number;
    tidakAktif: number;
    pending: number;
  }> = [];

  for (const bidang of ALLOWED_BIDANG_PEMBUAT) {
    const matching = documents.filter(
      (d) => normalizeBidangValue(d.bidangPembuat) === bidang
    );
    summary.push({
      bidang,
      total: matching.length,
      aktif: matching.filter((d) => (d.docStatus || 'Aktif') === 'Aktif').length,
      tidakAktif: matching.filter((d) => d.docStatus === 'Tidak Aktif').length,
      pending: matching.filter(
        (d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin'
      ).length,
    });
  }

  const unassigned = documents.filter((d) => !normalizeBidangValue(d.bidangPembuat));
  if (unassigned.length > 0) {
    summary.push({
      bidang: 'Belum Ditentukan (Data Lama)',
      total: unassigned.length,
      aktif: unassigned.filter((d) => (d.docStatus || 'Aktif') === 'Aktif').length,
      tidakAktif: unassigned.filter((d) => d.docStatus === 'Tidak Aktif').length,
      pending: unassigned.filter(
        (d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin'
      ).length,
    });
  }

  return summary;
}

function validateUsernameFormat(username: string): boolean {
  return /^[a-z0-9._-]{3,40}$/.test(username);
}

async function startServer() {
  ensureDatabasePersistenceOnStartup();

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // =========================================================================
  // AUTENTIKASI PENGGUNA BERDASARKAN BIDANG
  // =========================================================================
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const settings = getSettings();
    res.json({
      ok: true,
      hasUsers: countUsers() > 0,
      needsAdminSetup: needsAdminInitialSetup(),
      kota: String(settings?.kota || 'Trenggalek'),
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const adminSession = getValidAdminSession(req);
    const userSession = getValidUserSession(req);
    const liveUser = userSession ? findUserById(userSession.userId) : null;

    if (!adminSession && !liveUser) {
      res.json({ authenticated: false });
      return;
    }

    res.json({
      authenticated: true,
      role: adminSession ? 'ADMIN' : 'USER',
      adminAuthenticated: Boolean(adminSession),
      adminName: adminSession?.adminName,
      user: liveUser ? sanitizeUser(liveUser) : undefined,
    });
  });

  // Setup akun pertama sekali pakai saat belum ada user terdaftar
  app.post('/api/auth/setup-initial-user', (req: Request, res: Response) => {
    if (countUsers() > 0) {
      res.status(403).json({
        ok: false,
        message:
          'Aktivasi akun awal sudah dikunci. Silakan hubungi Administrator untuk pembuatan akun baru.',
      });
      return;
    }

    const username =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';
    const fullName =
      typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 80) : '';
    const bidang = normalizeBidangValue(req.body?.bidang);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!validateUsernameFormat(username)) {
      res.status(400).json({
        ok: false,
        message:
          'Username harus terdiri dari 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
      });
      return;
    }
    if (!fullName) {
      res.status(400).json({ ok: false, message: 'Nama lengkap wajib diisi.' });
      return;
    }
    if (!bidang) {
      res.status(400).json({ ok: false, message: 'Bidang kerja wajib dipilih.' });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({
        ok: false,
        message: 'Kata sandi harus terdiri dari minimal 6 karakter.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashCode(password, salt);
    const newUser: UserAccountRecord = {
      id: `usr-${crypto.randomUUID()}`,
      username,
      fullName,
      bidang,
      passwordSalt: salt,
      passwordHash: hash,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
    };

    const auditEntry: AuditLogRecord = {
      id: `log-${crypto.randomUUID()}`,
      documentId: newUser.id,
      documentName: `Akun Awal: ${newUser.username}`,
      nomorSurat: '-',
      bidang: newUser.bidang,
      action: 'KELOLA_AKUN_ADMIN',
      requestedBy: newUser.fullName,
      requestedAt: nowIso,
      statusBefore: 'Aktif',
      statusAfter: 'Aktif',
      actorName: newUser.fullName,
      actorRole: 'USER',
      actedAt: nowIso,
      note: `Aktivasi akun pengguna bidang pertama (${newUser.username} - ${newUser.bidang}).`,
    };
    saveUserTx(newUser, auditEntry);
    broadcastDbChange('setup-initial-user');
    scheduleBackgroundBackup();

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + USER_SESSION_TTL_MS;
    userSessions.set(token, {
      token,
      userId: newUser.id,
      username: newUser.username,
      fullName: newUser.fullName,
      bidang: newUser.bidang,
      expiresAt,
    });

    res.json({
      ok: true,
      token,
      user: sanitizeUser(newUser),
      expiresAt,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    const now = Date.now();
    const state = userLoginRateLimits.get(clientKey) || {
      failures: 0,
      lockCount: 0,
      lockedUntil: 0,
    };

    if (state.lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((state.lockedUntil - now) / 1000);
      res.status(429).json({
        ok: false,
        locked: true,
        retryAfterSeconds,
        message: `Terlalu banyak percobaan masuk gagal. Silakan tunggu ${retryAfterSeconds} detik.`,
      });
      return;
    }

    const username =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({
        ok: false,
        message: 'Username dan kata sandi wajib diisi.',
      });
      return;
    }

    const user = findUserByUsername(username);
    const validPassword = user
      ? timingSafeCompareHex(hashCode(password, user.passwordSalt), user.passwordHash)
      : false;

    if (!user || !validPassword) {
      const nextFailures = state.failures + 1;
      if (nextFailures >= MAX_USER_LOGIN_ATTEMPTS) {
        const nextLockCount = state.lockCount + 1;
        const lockDuration = BASE_LOCK_MS * Math.min(nextLockCount, 4);
        userLoginRateLimits.set(clientKey, {
          failures: 0,
          lockCount: nextLockCount,
          lockedUntil: now + lockDuration,
        });
        const retryAfterSeconds = Math.ceil(lockDuration / 1000);
        res.status(429).json({
          ok: false,
          locked: true,
          retryAfterSeconds,
          message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${retryAfterSeconds} detik.`,
        });
        return;
      }

      userLoginRateLimits.set(clientKey, {
        ...state,
        failures: nextFailures,
      });

      res.status(401).json({
        ok: false,
        remainingAttempts: MAX_USER_LOGIN_ATTEMPTS - nextFailures,
        message: 'Username atau kata sandi tidak sesuai.',
      });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({
        ok: false,
        message:
          'Akun pengguna ini sedang dinonaktifkan oleh Administrator. Hubungi Administrator untuk mengaktifkan kembali.',
      });
      return;
    }

    userLoginRateLimits.delete(clientKey);
    const nowIso = new Date().toISOString();
    user.lastLoginAt = nowIso;
    updateUserLastLoginTx(user.id, nowIso, {
      id: `log-${crypto.randomUUID()}`,
      documentId: user.id,
      documentName: `Login Pengguna: ${user.username}`,
      nomorSurat: '-',
      bidang: user.bidang,
      action: 'LOGIN_BERHASIL',
      requestedBy: user.fullName,
      requestedAt: nowIso,
      statusBefore: 'Aktif',
      statusAfter: 'Aktif',
      actorName: user.fullName,
      actorRole: 'USER',
      actedAt: nowIso,
      note: `Pengguna ${user.username} berhasil login pada bidang ${user.bidang}.`,
    });

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = now + USER_SESSION_TTL_MS;
    userSessions.set(token, {
      token,
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      bidang: user.bidang,
      expiresAt,
    });

    res.json({
      ok: true,
      token,
      user: sanitizeUser(user),
      expiresAt,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const uToken = extractUserToken(req);
    if (uToken) userSessions.delete(uToken);
    const aToken = extractAdminToken(req);
    if (aToken) activeSessions.delete(aToken);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', (req: Request, res: Response) => {
    const userSession = getValidUserSession(req);
    if (!userSession) {
      res.status(401).json({
        ok: false,
        message: 'Sesi pengguna tidak valid. Silakan masuk kembali.',
      });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({
        ok: false,
        message: 'Kata sandi lama wajib diisi dan kata sandi baru minimal 6 karakter.',
      });
      return;
    }

    const user = findUserById(userSession.userId);
    if (!user) {
      res.status(404).json({ ok: false, message: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const valid = timingSafeCompareHex(
      hashCode(currentPassword, user.passwordSalt),
      user.passwordHash
    );
    if (!valid) {
      res.status(401).json({ ok: false, message: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const updatedUser: UserAccountRecord = {
      ...user,
      passwordSalt: salt,
      passwordHash: hashCode(newPassword, salt),
      updatedAt: new Date().toISOString(),
    };
    saveUserTx(updatedUser);
    broadcastDbChange('user-password');
    scheduleBackgroundBackup();
    res.json({ ok: true, message: 'Kata sandi berhasil diperbarui.' });
  });

  // =========================================================================
  // AUTENTIKASI ADMINISTRATOR
  // =========================================================================
  app.get('/api/admin/session', (req: Request, res: Response) => {
    const session = getValidAdminSession(req);
    if (!session) {
      res.json({
        authenticated: false,
        needsAdminSetup: needsAdminInitialSetup(),
      });
      return;
    }
    res.json({
      authenticated: true,
      adminName: session.adminName,
      expiresAt: session.expiresAt,
      needsAdminSetup: false,
    });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    if (!needsAdminInitialSetup()) {
      res.status(403).json({
        ok: false,
        message: 'Kode akses Administrator sudah dikonfigurasi.',
      });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const adminName =
      typeof req.body?.adminName === 'string' && req.body.adminName.trim()
        ? req.body.adminName.trim().slice(0, 80)
        : 'Administrator';

    if (code.length < 4 || code.length > 64) {
      res.status(400).json({
        ok: false,
        message: 'Kode akses awal harus terdiri dari 4 hingga 64 karakter.',
      });
      return;
    }

    saveAuthRecord(code);
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + SESSION_TTL_MS;
    activeSessions.set(token, { token, adminName, expiresAt });

    res.json({
      ok: true,
      token,
      adminName,
      expiresAt,
    });
  });

  app.post('/api/admin/verify', async (req: Request, res: Response) => {
    const firebaseIdToken = extractFirebaseIdToken(req);
    if (firebaseIdToken) {
      const remoteCred = await fetchAdminCredentialFromFirestore(firebaseIdToken);
      if (remoteCred && remoteCred.passwordSalt && remoteCred.passwordHash) {
        const localCred = getAdminCredential();
        if (
          !localCred ||
          remoteCred.updatedAt > localCred.updatedAt ||
          localCred.passwordHash !== remoteCred.passwordHash
        ) {
          saveAdminCredentialTx(remoteCred.passwordSalt, remoteCred.passwordHash);
        }
      }
    }

    if (needsAdminInitialSetup()) {
      res.status(409).json({
        ok: false,
        needsAdminSetup: true,
        message: 'Silakan atur kode akses Administrator awal terlebih dahulu.',
      });
      return;
    }

    const clientKey = getClientKey(req);
    const now = Date.now();
    const state = rateLimits.get(clientKey) || {
      failures: 0,
      lockCount: 0,
      lockedUntil: 0,
    };

    if (state.lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((state.lockedUntil - now) / 1000);
      res.status(429).json({
        ok: false,
        locked: true,
        retryAfterSeconds,
        message: `Terlalu banyak percobaan gagal. Silakan tunggu ${retryAfterSeconds} detik sebelum mencoba kembali.`,
      });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const adminName =
      typeof req.body?.adminName === 'string' && req.body.adminName.trim()
        ? req.body.adminName.trim().slice(0, 80)
        : 'Administrator';

    if (!code) {
      res.status(400).json({
        ok: false,
        message: 'Masukkan kode akses terlebih dahulu.',
      });
      return;
    }

    const valid = verifyAdminPasscode(code);

    if (!valid) {
      const nextFailures = state.failures + 1;
      if (nextFailures >= MAX_ATTEMPTS) {
        const nextLockCount = state.lockCount + 1;
        const lockDuration = BASE_LOCK_MS * Math.min(nextLockCount, 4);
        rateLimits.set(clientKey, {
          failures: 0,
          lockCount: nextLockCount,
          lockedUntil: now + lockDuration,
        });
        const retryAfterSeconds = Math.ceil(lockDuration / 1000);
        res.status(429).json({
          ok: false,
          locked: true,
          retryAfterSeconds,
          message: `Kode Akses Salah! Anda Tidak Memiliki Izin untuk Mengakses Menu Ini. Percobaan dibatasi sementara (${retryAfterSeconds} detik).`,
        });
        return;
      }

      rateLimits.set(clientKey, {
        ...state,
        failures: nextFailures,
      });

      res.status(401).json({
        ok: false,
        locked: false,
        remainingAttempts: MAX_ATTEMPTS - nextFailures,
        message: 'Kode Akses Salah! Anda Tidak Memiliki Izin untuk Mengakses Menu Ini.',
      });
      return;
    }

    if (firebaseIdToken) {
      const activeCred = getAdminCredential();
      if (activeCred) {
        void saveAdminCredentialToFirestore(
          firebaseIdToken,
          activeCred.passwordSalt,
          activeCred.passwordHash,
          activeCred.adminUsername
        );
      }
    }

    rateLimits.delete(clientKey);
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = now + SESSION_TTL_MS;
    activeSessions.set(token, { token, adminName, expiresAt });

    const nowIso = new Date().toISOString();
    addAuditLogTx({
      id: `log-${crypto.randomUUID()}`,
      documentId: 'admin-session',
      documentName: 'Login Administrator',
      nomorSurat: '-',
      bidang: 'Seluruh Bidang',
      action: 'LOGIN_BERHASIL',
      requestedBy: adminName,
      requestedAt: nowIso,
      statusBefore: 'Aktif',
      statusAfter: 'Aktif',
      actorName: adminName,
      actorRole: 'ADMIN',
      actedAt: nowIso,
      note: `Administrator ${adminName} berhasil masuk dengan akses penuh seluruh bidang.`,
    });

    res.json({
      ok: true,
      token,
      adminName,
      expiresAt,
    });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractAdminToken(req);
    if (token) {
      activeSessions.delete(token);
    }
    res.json({ ok: true });
  });

  const handleAdminPasswordChange = async (
    req: AdminAuthenticatedRequest,
    res: Response
  ): Promise<void> => {
    const adminName = req.adminSession?.adminName || 'Administrator';
    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : typeof req.body?.currentCode === 'string'
        ? req.body.currentCode
        : '';
    const newPassword =
      typeof req.body?.newPassword === 'string'
        ? req.body.newPassword
        : typeof req.body?.newCode === 'string'
        ? req.body.newCode
        : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string'
        ? req.body.confirmPassword
        : undefined;

    if (!currentPassword.trim() || !newPassword) {
      res.status(400).json({
        ok: false,
        message: 'Password lama dan password baru wajib diisi.',
      });
      return;
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      res.status(400).json({
        ok: false,
        message: 'Konfirmasi password baru tidak sama dengan password baru.',
      });
      return;
    }

    if (!verifyAdminPasscode(currentPassword.trim()) && !verifyAdminPasscode(currentPassword)) {
      res.status(401).json({
        ok: false,
        message: 'Password lama salah. Verifikasi gagal.',
      });
      return;
    }

    if (newPassword !== newPassword.trim()) {
      res.status(400).json({
        ok: false,
        message: 'Password baru tidak boleh diawali atau diakhiri dengan spasi.',
      });
      return;
    }

    if (newPassword === currentPassword || newPassword.trim() === currentPassword.trim()) {
      res.status(400).json({
        ok: false,
        message: 'Password baru tidak boleh sama dengan password lama.',
      });
      return;
    }

    const strengthError = validateAdminPasswordStrength(newPassword);
    if (strengthError) {
      res.status(400).json({
        ok: false,
        message: strengthError,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashCode(newPassword, salt);
    saveAdminCredentialTx(salt, hash, {
      id: `log-${crypto.randomUUID()}`,
      documentId: 'admin-credential',
      documentName: 'Perubahan Password Administrator',
      nomorSurat: '-',
      bidang: 'Seluruh Bidang',
      action: 'KELOLA_AKUN_ADMIN',
      requestedBy: adminName,
      requestedAt: nowIso,
      statusBefore: 'Aktif',
      statusAfter: 'Aktif',
      actorName: adminName,
      actorRole: 'ADMIN',
      actedAt: nowIso,
      note: `Administrator (${adminName}) memperbarui password akun Admin secara aman ke database.`,
    });

    const firebaseIdToken = extractFirebaseIdToken(req);
    if (firebaseIdToken) {
      await saveAdminCredentialToFirestore(firebaseIdToken, salt, hash, 'administrator');
    }

    broadcastDbChange('admin-password-updated');
    scheduleBackgroundBackup();
    res.json({
      ok: true,
      message: 'Password Admin berhasil diubah dan disimpan secara aman ke database.',
    });
  };

  app.post('/api/admin/change-password', requireAdminSession, (req, res) => {
    void handleAdminPasswordChange(req, res);
  });
  app.post('/api/admin/change-code', requireAdminSession, (req, res) => {
    void handleAdminPasswordChange(req, res);
  });

  // =========================================================================
  // REAL-TIME SYNC STREAM (SSE - Metadata sinyal sinkronisasi saja)
  // =========================================================================
  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({ ok: true, at: new Date().toISOString() })}\n\n`
    );
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // =========================================================================
  // ENDPOINT TERPROTEKSI PENGGUNA BIDANG & ADMIN (VALIDASI RBAC BACKEND)
  // =========================================================================
  app.get(
    '/api/bootstrap',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      const allDocs = listDocuments();
      const visibleDocs = allDocs.filter((doc) => isVisibleToCaller(doc, caller));
      const userNotifications = listNotifications(200)
        .filter((n) => isNotificationVisibleToCaller(n, caller))
        .slice(0, 30);

      res.json({
        documents: visibleDocs,
        settings: getSettings(),
        pegawaiOptions: listPegawaiMaster(),
        needsPegawaiSeed: !isPegawaiSeeded(),
        notifications: userNotifications,
      });
    }
  );

  app.post(
    '/api/bootstrap/seed',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      let pegawaiList = listPegawaiMaster();
      if (!isPegawaiSeeded() && Array.isArray(req.body?.pegawaiDb) && req.body.pegawaiDb.length > 0) {
        pegawaiList = replacePegawaiMasterTx(
          deduplicatePegawai(req.body.pegawaiDb as PegawaiMasterRecord[]),
          true
        );
        broadcastDbChange('pegawai-seed');
        scheduleBackgroundBackup();
      }

      res.json({
        ok: true,
        documents: listDocuments(),
        pegawaiOptions: pegawaiList,
      });
    }
  );

  app.get(
    '/api/documents',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      let visibleDocs = listDocuments().filter((doc) => isVisibleToCaller(doc, caller));

      // Pengguna biasa tidak dapat memanipulasi parameter ?bidang= untuk membaca bidang lain
      if (caller.role === 'ADMIN') {
        const requestedBidang = normalizeBidangValue(req.query.bidang);
        if (requestedBidang) {
          visibleDocs = visibleDocs.filter((d) => isDocOwnedByBidang(d, requestedBidang));
        }
      }

      const userNotifications = listNotifications(200)
        .filter((n) => isNotificationVisibleToCaller(n, caller))
        .slice(0, 30);

      res.json({ documents: visibleDocs, notifications: userNotifications });
    }
  );

  // Ekspor Excel terproteksi berdasarkan peran & bidang
  app.get(
    '/api/documents/export',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      const nowIso = new Date().toISOString();
      const allDocs = listDocuments();

      if (caller.role === 'USER') {
        const userBidang = caller.bidang!;
        const exportedDocs = allDocs.filter(
          (d) => (d.docStatus || 'Aktif') === 'Aktif' && isDocOwnedByBidang(d, userBidang)
        );

        addAuditLogTx({
          id: `log-${crypto.randomUUID()}`,
          documentId: 'export-user',
          documentName: `Ekspor Excel Bidang ${userBidang}`,
          nomorSurat: '-',
          bidang: userBidang,
          action: 'EKSPOR_EXCEL_USER',
          requestedBy: caller.actorName,
          requestedAt: nowIso,
          statusBefore: 'Aktif',
          statusAfter: 'Aktif',
          actorName: caller.actorName,
          actorRole: 'USER',
          actedAt: nowIso,
          note: `Pengguna bidang ${userBidang} mengekspor ${exportedDocs.length} dokumen aktif bidangnya ke Excel.`,
        });
        broadcastDbChange('export-user');

        res.json({
          ok: true,
          scope: 'USER_BIDANG',
          bidang: userBidang,
          documents: exportedDocs,
        });
        return;
      }

      const rawFilter = typeof req.query.bidang === 'string' ? req.query.bidang.trim() : '';
      const specificBidang =
        rawFilter && rawFilter.toUpperCase() !== 'ALL'
          ? normalizeBidangValue(rawFilter)
          : '';
      if (rawFilter && rawFilter.toUpperCase() !== 'ALL' && !specificBidang) {
        res.status(400).json({ ok: false, message: 'Pilihan bidang ekspor tidak valid.' });
        return;
      }

      const exportedDocs = specificBidang
        ? allDocs.filter((d) => isDocOwnedByBidang(d, specificBidang))
        : allDocs;

      addAuditLogTx({
        id: `log-${crypto.randomUUID()}`,
        documentId: 'export-admin',
        documentName: specificBidang
          ? `Ekspor Excel Admin (${specificBidang})`
          : 'Ekspor Excel Admin (Seluruh Bidang)',
        nomorSurat: '-',
        bidang: specificBidang || 'Seluruh Bidang',
        action: 'EKSPOR_EXCEL_ADMIN',
        requestedBy: caller.actorName,
        requestedAt: nowIso,
        statusBefore: 'Aktif',
        statusAfter: 'Aktif',
        actorName: caller.actorName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Administrator mengekspor ${exportedDocs.length} dokumen (${specificBidang || 'Seluruh Bidang'}).`,
      });
      broadcastDbChange('export-admin');

      res.json({
        ok: true,
        scope: specificBidang ? 'ADMIN_BIDANG' : 'ADMIN_ALL',
        bidang: specificBidang || 'Seluruh Bidang',
        documents: exportedDocs,
      });
    }
  );

  app.get(
    '/api/documents/:id',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      const doc = findDocumentById(req.params.id);

      if (!doc) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      if (caller.role !== 'ADMIN') {
        if ((doc.docStatus || 'Aktif') !== 'Aktif') {
          res.status(403).json({
            ok: false,
            message: 'Dokumen berstatus Tidak Aktif dan hanya dapat diakses oleh Administrator.',
          });
          return;
        }
        if (!caller.bidang || !isDocOwnedByBidang(doc, caller.bidang)) {
          res.status(403).json({
            ok: false,
            message: 'Akses ditolak. Anda tidak memiliki izin untuk melihat dokumen milik bidang lain.',
          });
          return;
        }
      }

      res.json({ ok: true, document: doc });
    }
  );

  app.post(
    '/api/documents',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      const payload = req.body?.document as SpdDocumentRecord | undefined;

      if (!payload || typeof payload.id !== 'string' || !payload.id.trim()) {
        res.status(400).json({ ok: false, message: 'Data dokumen tidak valid.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const existing = findDocumentById(payload.id.trim());

      if (existing) {
        if (caller.role !== 'ADMIN') {
          if (!caller.bidang || !isDocOwnedByBidang(existing, caller.bidang)) {
            res.status(403).json({
              ok: false,
              message:
                'Akses ditolak. Anda tidak memiliki izin untuk mengakses atau mengubah dokumen milik bidang lain.',
            });
            return;
          }
          if (existing.docStatus === 'Tidak Aktif') {
            res.status(403).json({
              ok: false,
              message:
                'Dokumen berstatus Tidak Aktif dan hanya dapat dilihat (View Only). Dokumen tidak dapat diedit sebelum diaktifkan kembali oleh Administrator.',
            });
            return;
          }
        }

        // Pengguna tidak dapat mengganti identitas bidang dokumen secara manual
        const nextBidang =
          caller.role === 'ADMIN'
            ? normalizeBidangValue(payload.bidangPembuat) ||
              (typeof existing.bidangPembuat === 'string'
                ? existing.bidangPembuat.trim()
                : '')
            : normalizeBidangValue(existing.bidangPembuat) || caller.bidang!;

        const updated: SpdDocumentRecord = normalizeServerDoc({
          ...payload,
          id: existing.id,
          bidangPembuat: nextBidang,
          ownerId: existing.ownerId || caller.actorId,
          ownerName: existing.ownerName || caller.actorName,
          createdByUserId: existing.createdByUserId || caller.userSession?.userId,
          createdByUsername: existing.createdByUsername || caller.userSession?.username,
          docStatus: existing.docStatus || 'Aktif',
          inactiveAt: existing.inactiveAt ?? null,
          hideFromUserAt: null,
          hiddenFromUser: false,
          statusRequest: existing.statusRequest || { state: 'none' },
          createdAt: existing.createdAt || payload.createdAt || nowIso,
          updatedAt: nowIso,
        });

        const saved = upsertDocumentTx(updated, {
          id: `log-${crypto.randomUUID()}`,
          documentId: updated.id,
          documentName: updated.dalamRangka || updated.nomorSurat || 'Dokumen SPD',
          nomorSurat: updated.nomorSurat || '-',
          bidang: String(updated.bidangPembuat || '-'),
          action: caller.role === 'ADMIN' ? 'EDIT_ADMIN' : 'UBAH_DOKUMEN',
          requestedBy: caller.actorName,
          requestedAt: nowIso,
          statusBefore: existing.docStatus || 'Aktif',
          statusAfter: updated.docStatus || 'Aktif',
          actorName: caller.actorName,
          actorRole: caller.role,
          actedAt: nowIso,
          note:
            caller.role === 'ADMIN'
              ? `Admin memperbarui dokumen bidang ${updated.bidangPembuat || '-'}.`
              : `Pengguna bidang ${caller.bidang} memperbarui data dokumen SPD.`,
        });

        broadcastDbChange('doc-update');
        scheduleBackgroundBackup();
        res.json({ ok: true, document: saved });
        return;
      }

      // Pembuatan dokumen baru: otomatis pakai bidang akun untuk User, atau pilihan Admin
      let assignedBidang = '';
      if (caller.role === 'ADMIN') {
        assignedBidang = normalizeBidangValue(payload.bidangPembuat);
        if (!assignedBidang) {
          res.status(400).json({
            ok: false,
            message: 'Kolom BIDANG / BAGIAN YANG MEMBUAT SPD wajib dipilih.',
          });
          return;
        }
      } else {
        assignedBidang = caller.bidang!;
      }

      const created: SpdDocumentRecord = normalizeServerDoc({
        ...payload,
        id: payload.id.trim(),
        bidangPembuat: assignedBidang,
        ownerId: caller.actorId,
        ownerName: caller.actorName,
        createdByUserId: caller.userSession?.userId,
        createdByUsername: caller.userSession?.username,
        docStatus: 'Aktif',
        inactiveAt: null,
        hideFromUserAt: null,
        hiddenFromUser: false,
        statusRequest: { state: 'none' },
        createdAt: payload.createdAt || nowIso,
        updatedAt: nowIso,
      });

      const saved = upsertDocumentTx(created, {
        id: `log-${crypto.randomUUID()}`,
        documentId: created.id,
        documentName: created.dalamRangka || created.nomorSurat || 'Dokumen SPD',
        nomorSurat: created.nomorSurat || '-',
        bidang: assignedBidang,
        action: 'TAMBAH_DOKUMEN',
        requestedBy: caller.actorName,
        requestedAt: nowIso,
        statusBefore: 'Aktif',
        statusAfter: 'Aktif',
        actorName: caller.actorName,
        actorRole: caller.role,
        actedAt: nowIso,
        note: `${caller.role === 'ADMIN' ? 'Admin' : 'Pengguna'} menambahkan dokumen SPD baru untuk bidang ${assignedBidang}.`,
      });

      broadcastDbChange('doc-create');
      scheduleBackgroundBackup();
      res.json({ ok: true, document: saved });
    }
  );

  // Fitur Impor Database Excel hanya untuk Administrator (Pengguna biasa ditolak)
  app.post('/api/documents/import', (_req: Request, res: Response) => {
    res.status(403).json({
      ok: false,
      message:
        'Akses ditolak. Fitur Impor Database Excel hanya tersedia pada Menu Administrator.',
    });
  });

  // Pengguna tidak diperbolehkan menghapus dokumen secara langsung
  app.delete('/api/documents/:id', (_req: Request, res: Response) => {
    res.status(403).json({
      ok: false,
      message:
        'Pengguna tidak diperbolehkan menghapus dokumen secara langsung. Ajukan perubahan status menjadi Tidak Aktif melalui fitur Ubah Status.',
    });
  });

  app.post(
    '/api/documents/:id/request-inactive',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      const doc = findDocumentById(req.params.id);

      if (!doc) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      if (caller.role !== 'ADMIN' && (!caller.bidang || !isDocOwnedByBidang(doc, caller.bidang))) {
        res.status(403).json({
          ok: false,
          message:
            'Akses ditolak. Anda tidak memiliki izin untuk mengajukan perubahan pada dokumen milik bidang lain.',
        });
        return;
      }

      if (doc.docStatus === 'Tidak Aktif') {
        res.status(400).json({
          ok: false,
          message: 'Dokumen ini sudah berstatus Tidak Aktif.',
        });
        return;
      }

      if (doc.statusRequest?.state === 'Menunggu Persetujuan Admin') {
        res.status(400).json({
          ok: false,
          message: 'Pengajuan perubahan status sudah dikirim dan sedang menunggu persetujuan Admin.',
        });
        return;
      }

      const requestedBy =
        typeof req.body?.requestedBy === 'string' && req.body.requestedBy.trim()
          ? req.body.requestedBy.trim().slice(0, 100)
          : caller.actorName;
      const reason =
        typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';
      const nowIso = new Date().toISOString();

      // Status dokumen tetap Aktif selama menunggu persetujuan Admin
      const updatedDoc: SpdDocumentRecord = {
        ...doc,
        docStatus: 'Aktif',
        statusRequest: {
          state: 'Menunggu Persetujuan Admin',
          requestedStatus: 'Tidak Aktif',
          requestedBy,
          requestedById: caller.actorId,
          requestedAt: nowIso,
          requestReason: reason,
        },
        updatedAt: nowIso,
      };

      const saved = upsertDocumentTx(updatedDoc, {
        id: `log-${crypto.randomUUID()}`,
        documentId: updatedDoc.id,
        documentName: updatedDoc.dalamRangka || updatedDoc.nomorSurat || 'Dokumen SPD',
        nomorSurat: updatedDoc.nomorSurat || '-',
        bidang: String(updatedDoc.bidangPembuat || caller.bidang || '-'),
        action: 'PENGAJUAN_NONAKTIF',
        requestedBy,
        requestedAt: nowIso,
        statusBefore: 'Aktif',
        statusAfter: 'Aktif',
        actorName: requestedBy,
        actorRole: caller.role,
        actedAt: nowIso,
        note: reason || 'Mengajukan perubahan status dokumen menjadi Tidak Aktif.',
      });

      broadcastDbChange('doc-request-inactive');
      scheduleBackgroundBackup();
      res.json({ ok: true, document: saved });
    }
  );

  app.post(
    '/api/notifications/read',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const caller = req.caller!;
      const idsFilter = Array.isArray(req.body?.ids) ? new Set(req.body.ids as string[]) : null;
      const allNotifs = listNotifications(200);
      const targetIds: string[] = [];

      for (const notif of allNotifs) {
        if (isNotificationVisibleToCaller(notif, caller)) {
          if ((!idsFilter || idsFilter.has(notif.id)) && !notif.read) {
            targetIds.push(notif.id);
          }
        }
      }

      if (targetIds.length > 0) {
        markNotificationsReadTx(targetIds);
        broadcastDbChange('notifications-read');
      }
      res.json({ ok: true });
    }
  );

  // Pengaturan Nama Pejabat Dokumen dari Menu SPPD
  app.put(
    '/api/sppd/pejabat',
    requireCallerAuth,
    (req: CallerAuthenticatedRequest, res: Response) => {
      const patch = req.body?.pejabat as Record<string, unknown> | undefined;
      if (!patch || typeof patch !== 'object') {
        res.status(400).json({ ok: false, message: 'Data pejabat tidak valid.' });
        return;
      }

      const currentSettings = getSettings();
      const allowedKeys = [
        'ppkJabatan',
        'namaPpk',
        'nipPpk',
        'namaKpa',
        'nipKpa',
        'namaPptk',
        'nipPptk',
        'namaPejabat',
        'pangkatPejabat',
        'nipPejabat',
      ];
      for (const key of allowedKeys) {
        if (typeof patch[key] === 'string') {
          currentSettings[key] = patch[key];
        }
      }

      const saved = updateSettingsTx(currentSettings);
      broadcastDbChange('sppd-pejabat');
      scheduleBackgroundBackup();
      res.json({ ok: true, settings: saved });
    }
  );

  // =========================================================================
  // ENDPOINT KHUSUS ADMINISTRATOR (WAJIB SESI ADMIN VALID)
  // =========================================================================
  app.get(
    '/api/admin/overview',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const allDocs = listDocuments();
      const pendingRequests = allDocs.filter(
        (d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin'
      );

      res.json({
        ok: true,
        adminName: req.adminSession?.adminName || 'Administrator',
        documents: allDocs,
        bidangSummary: buildBidangSummary(allDocs),
        users: listUsers().map(sanitizeUser),
        pendingRequestsCount: pendingRequests.length,
        auditLogs: listAuditLogs(500),
        settings: getSettings(),
        pegawaiDb: listPegawaiMaster(),
      });
    }
  );

  // Ekspor snapshot database lama (SQLite) untuk migrasi idempoten ke Cloud Firestore
  app.get(
    '/api/admin/legacy-export',
    requireAdminSession,
    (_req: AdminAuthenticatedRequest, res: Response) => {
      res.json({
        ok: true,
        snapshot: exportLegacyDatabaseSnapshot(),
      });
    }
  );

  // Sinkronisasi daftar user dari Firestore ke cache SQLite agar login username+password tetap aktif
  app.post(
    '/api/admin/sync-users-from-firebase',
    requireAdminSession,
    async (req: AdminAuthenticatedRequest, res: Response) => {
      const firebaseIdToken = extractFirebaseIdToken(req);
      if (!firebaseIdToken) {
        res.json({ ok: true, synced: 0, users: listUsers().map(sanitizeUser) });
        return;
      }
      const remoteUsers = await fetchUsersFromFirestoreRest(firebaseIdToken);
      let synced = 0;
      for (const u of remoteUsers) {
        if (!u.id || !u.username || !u.passwordSalt || !u.passwordHash) continue;
        saveUserTx(u);
        synced++;
      }
      res.json({
        ok: true,
        synced,
        users: listUsers().map(sanitizeUser),
      });
    }
  );

  // Manajemen Akun Pengguna per Bidang (Khusus Admin)
  app.get(
    '/api/admin/users',
    requireAdminSession,
    (_req: AdminAuthenticatedRequest, res: Response) => {
      res.json({
        ok: true,
        users: listUsers().map(sanitizeUser),
      });
    }
  );

  app.post(
    '/api/admin/users',
    requireAdminSession,
    async (req: AdminAuthenticatedRequest, res: Response) => {
      const adminName = req.adminSession?.adminName || 'Administrator';
      const username =
        typeof req.body?.username === 'string'
          ? req.body.username.trim().toLowerCase()
          : '';
      const fullName =
        typeof req.body?.fullName === 'string'
          ? req.body.fullName.trim().slice(0, 80)
          : '';
      const bidang = normalizeBidangValue(req.body?.bidang);
      const googleEmailRaw =
        typeof req.body?.googleEmail === 'string'
          ? req.body.googleEmail.trim().toLowerCase().slice(0, 128)
          : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const isActive = req.body?.isActive !== false;

      if (!validateUsernameFormat(username)) {
        res.status(400).json({
          ok: false,
          message:
            'Username harus terdiri dari 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
        });
        return;
      }
      if (!fullName) {
        res.status(400).json({ ok: false, message: 'Nama lengkap pengguna wajib diisi.' });
        return;
      }
      if (!bidang) {
        res.status(400).json({
          ok: false,
          message: 'Bidang pengguna wajib dipilih dari 4 bidang tersedia.',
        });
        return;
      }
      if (
        googleEmailRaw &&
        !/^[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9-.]+$/.test(googleEmailRaw)
      ) {
        res.status(400).json({
          ok: false,
          message: 'Format alamat Email Google tidak valid.',
        });
        return;
      }
      if (password.length < 6 || password.length > 100) {
        res.status(400).json({
          ok: false,
          message: 'Kata sandi wajib diisi minimal 6 karakter.',
        });
        return;
      }
      if (findUserByUsername(username)) {
        res.status(409).json({
          ok: false,
          message: `Username "${username}" sudah terdaftar. Gunakan username lain.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const salt = crypto.randomBytes(16).toString('hex');
      const newUser: UserAccountRecord = {
        id: `usr-${crypto.randomUUID()}`,
        username,
        fullName,
        bidang,
        googleEmail: googleEmailRaw || undefined,
        passwordSalt: salt,
        passwordHash: hashCode(password, salt),
        isActive,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastLoginAt: null,
      };

      const savedUser = saveUserTx(newUser, {
        id: `log-${crypto.randomUUID()}`,
        documentId: newUser.id,
        documentName: `Akun Baru: ${newUser.username}`,
        nomorSurat: '-',
        bidang: newUser.bidang,
        action: 'KELOLA_AKUN_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore: isActive ? 'Aktif' : 'Tidak Aktif',
        statusAfter: isActive ? 'Aktif' : 'Tidak Aktif',
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Admin membuat akun pengguna "${newUser.username}" (${newUser.fullName}) pada bidang ${newUser.bidang}.`,
      });

      const firebaseIdToken = extractFirebaseIdToken(req);
      if (firebaseIdToken) {
        await upsertUserToFirestoreRest(firebaseIdToken, savedUser, true);
      }

      broadcastDbChange('admin-user-create');
      scheduleBackgroundBackup();

      res.json({
        ok: true,
        user: sanitizeUser(savedUser),
        users: listUsers().map(sanitizeUser),
      });
    }
  );

  app.put(
    '/api/admin/users/:id',
    requireAdminSession,
    async (req: AdminAuthenticatedRequest, res: Response) => {
      const adminName = req.adminSession?.adminName || 'Administrator';
      const userId = req.params.id;
      const user = findUserById(userId);

      if (!user) {
        res.status(404).json({ ok: false, message: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      const username =
        typeof req.body?.username === 'string'
          ? req.body.username.trim().toLowerCase()
          : user.username;
      const fullName =
        typeof req.body?.fullName === 'string'
          ? req.body.fullName.trim().slice(0, 80)
          : user.fullName;
      const bidang =
        req.body?.bidang !== undefined ? normalizeBidangValue(req.body.bidang) : user.bidang;
      const googleEmail =
        req.body?.googleEmail !== undefined
          ? typeof req.body.googleEmail === 'string'
            ? req.body.googleEmail.trim().toLowerCase().slice(0, 128)
            : ''
          : user.googleEmail || '';
      const newPassword =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const isActive =
        typeof req.body?.isActive === 'boolean' ? req.body.isActive : user.isActive;

      if (!validateUsernameFormat(username)) {
        res.status(400).json({
          ok: false,
          message:
            'Username harus terdiri dari 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
        });
        return;
      }
      if (!fullName) {
        res.status(400).json({ ok: false, message: 'Nama lengkap wajib diisi.' });
        return;
      }
      if (!bidang) {
        res.status(400).json({ ok: false, message: 'Bidang pengguna tidak valid.' });
        return;
      }
      if (
        googleEmail &&
        !/^[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9-.]+$/.test(googleEmail)
      ) {
        res.status(400).json({
          ok: false,
          message: 'Format alamat Email Google tidak valid.',
        });
        return;
      }
      if (newPassword && (newPassword.length < 6 || newPassword.length > 100)) {
        res.status(400).json({
          ok: false,
          message: 'Kata sandi baru minimal 6 karakter.',
        });
        return;
      }

      const duplicate = findUserByUsername(username);
      if (duplicate && duplicate.id !== userId) {
        res.status(409).json({
          ok: false,
          message: `Username "${username}" sudah digunakan akun lain.`,
        });
        return;
      }

      const prevBidang = user.bidang;
      const prevActive = user.isActive;
      const prevGoogleEmail = user.googleEmail;
      const nowIso = new Date().toISOString();

      let nextSalt = user.passwordSalt;
      let nextHash = user.passwordHash;
      if (newPassword) {
        nextSalt = crypto.randomBytes(16).toString('hex');
        nextHash = hashCode(newPassword, nextSalt);
      }

      const updatedUser: UserAccountRecord = {
        ...user,
        username,
        fullName,
        bidang,
        googleEmail: googleEmail || undefined,
        passwordSalt: nextSalt,
        passwordHash: nextHash,
        isActive,
        updatedAt: nowIso,
      };

      if (!isActive || prevBidang !== bidang || newPassword) {
        purgeUserSessions(user.id);
      }

      const savedUser = saveUserTx(updatedUser, {
        id: `log-${crypto.randomUUID()}`,
        documentId: updatedUser.id,
        documentName: `Ubah Akun: ${updatedUser.username}`,
        nomorSurat: '-',
        bidang: updatedUser.bidang,
        action: 'KELOLA_AKUN_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore: prevActive ? 'Aktif' : 'Tidak Aktif',
        statusAfter: isActive ? 'Aktif' : 'Tidak Aktif',
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Admin memperbarui akun "${updatedUser.username}" (Bidang: ${updatedUser.bidang}, Status: ${isActive ? 'Aktif' : 'Nonaktif'}${newPassword ? ', kata sandi diperbarui' : ''}).`,
      });

      const firebaseIdToken = extractFirebaseIdToken(req);
      if (firebaseIdToken) {
        await upsertUserToFirestoreRest(
          firebaseIdToken,
          savedUser,
          false,
          prevGoogleEmail
        );
      }

      broadcastDbChange('admin-user-update');
      scheduleBackgroundBackup();

      res.json({
        ok: true,
        user: sanitizeUser(savedUser),
        users: listUsers().map(sanitizeUser),
      });
    }
  );

  app.patch(
    '/api/admin/users/:id/status',
    requireAdminSession,
    async (req: AdminAuthenticatedRequest, res: Response) => {
      const adminName = req.adminSession?.adminName || 'Administrator';
      const userId = req.params.id;
      const user = findUserById(userId);

      if (!user) {
        res.status(404).json({ ok: false, message: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      const nextActive = Boolean(req.body?.isActive);
      const prevActive = user.isActive;
      const nowIso = new Date().toISOString();

      if (!nextActive) {
        purgeUserSessions(user.id);
      }

      const savedUser = saveUserTx(
        {
          ...user,
          isActive: nextActive,
          updatedAt: nowIso,
        },
        {
          id: `log-${crypto.randomUUID()}`,
          documentId: user.id,
          documentName: `Status Akun: ${user.username}`,
          nomorSurat: '-',
          bidang: user.bidang,
          action: 'KELOLA_AKUN_ADMIN',
          requestedBy: adminName,
          requestedAt: nowIso,
          statusBefore: prevActive ? 'Aktif' : 'Tidak Aktif',
          statusAfter: nextActive ? 'Aktif' : 'Tidak Aktif',
          actorName: adminName,
          actorRole: 'ADMIN',
          actedAt: nowIso,
          note: `Admin ${nextActive ? 'mengaktifkan' : 'menonaktifkan'} akun "${user.username}" (${user.bidang}).`,
        }
      );

      const firebaseIdToken = extractFirebaseIdToken(req);
      if (firebaseIdToken) {
        await upsertUserToFirestoreRest(firebaseIdToken, savedUser, false);
      }

      broadcastDbChange('admin-user-status');
      scheduleBackgroundBackup();

      res.json({
        ok: true,
        user: sanitizeUser(savedUser),
        users: listUsers().map(sanitizeUser),
      });
    }
  );

  app.delete(
    '/api/admin/users/:id',
    requireAdminSession,
    async (req: AdminAuthenticatedRequest, res: Response) => {
      const adminName = req.adminSession?.adminName || 'Administrator';
      const userId = req.params.id;
      const target = findUserById(userId);

      if (!target) {
        res.status(404).json({ ok: false, message: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      purgeUserSessions(userId);
      const nowIso = new Date().toISOString();
      deleteUserTx(userId, {
        id: `log-${crypto.randomUUID()}`,
        documentId: target.id,
        documentName: `Hapus Akun: ${target.username}`,
        nomorSurat: '-',
        bidang: target.bidang,
        action: 'KELOLA_AKUN_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore: target.isActive ? 'Aktif' : 'Tidak Aktif',
        statusAfter: 'Tidak Aktif',
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Admin menghapus akun pengguna "${target.username}" (${target.fullName} - ${target.bidang}).`,
      });

      const firebaseIdToken = extractFirebaseIdToken(req);
      if (firebaseIdToken) {
        await deleteUserFromFirestoreRest(firebaseIdToken, userId, target.googleEmail);
      }

      broadcastDbChange('admin-user-delete');
      scheduleBackgroundBackup();

      res.json({
        ok: true,
        deletedId: userId,
        users: listUsers().map(sanitizeUser),
      });
    }
  );

  app.post(
    '/api/admin/documents/:id/approve-inactive',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const doc = findDocumentById(req.params.id);

      if (!doc) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      if (doc.statusRequest?.state !== 'Menunggu Persetujuan Admin') {
        res.status(400).json({
          ok: false,
          message: 'Dokumen ini tidak memiliki pengajuan yang menunggu persetujuan.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      const note =
        typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 400) : '';

      const requestedBy = doc.statusRequest?.requestedBy || doc.ownerName || 'Pengguna';
      const requestedAt = doc.statusRequest?.requestedAt || nowIso;
      const statusBefore: LifecycleStatus = doc.docStatus || 'Aktif';

      const updatedDoc: SpdDocumentRecord = {
        ...doc,
        docStatus: 'Tidak Aktif',
        inactiveAt: nowIso,
        hideFromUserAt: null,
        hiddenFromUser: false,
        statusRequest: {
          ...doc.statusRequest,
          state: 'Disetujui',
          reviewedBy: adminName,
          reviewedAt: nowIso,
          rejectionNote: note || undefined,
        },
        updatedAt: nowIso,
      };

      const saved = upsertDocumentTx(
        updatedDoc,
        {
          id: `log-${crypto.randomUUID()}`,
          documentId: updatedDoc.id,
          documentName: updatedDoc.dalamRangka || updatedDoc.nomorSurat || 'Dokumen SPD',
          nomorSurat: updatedDoc.nomorSurat || '-',
          bidang: String(updatedDoc.bidangPembuat || '-'),
          action: 'DISETUJUI_NONAKTIF',
          requestedBy,
          requestedAt,
          statusBefore,
          statusAfter: 'Tidak Aktif',
          actorName: adminName,
          actorRole: 'ADMIN',
          actedAt: nowIso,
          note:
            note ||
            'Pengajuan perubahan status menjadi Tidak Aktif disetujui Admin.',
        },
        {
          id: `notif-${crypto.randomUUID()}`,
          targetUserId: doc.statusRequest?.requestedById || doc.ownerId || 'shared',
          bidang: String(doc.bidangPembuat || ''),
          documentId: updatedDoc.id,
          nomorSurat: updatedDoc.nomorSurat || '-',
          documentTitle: updatedDoc.dalamRangka || 'Dokumen SPD',
          type: 'approved',
          message: `Pengajuan penonaktifan dokumen ${updatedDoc.nomorSurat || ''} disetujui oleh ${adminName}. Dokumen kini berstatus Tidak Aktif dan otomatis dihilangkan dari Daftar Dokumen Pengguna, namun tetap tersimpan di Daftar Dokumen Admin.`,
          adminName,
          note: note || undefined,
          createdAt: nowIso,
          read: false,
        }
      );

      broadcastDbChange('admin-approve-inactive');
      scheduleBackgroundBackup();
      res.json({ ok: true, document: saved });
    }
  );

  app.post(
    '/api/admin/documents/:id/reject-inactive',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const doc = findDocumentById(req.params.id);

      if (!doc) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      if (doc.statusRequest?.state !== 'Menunggu Persetujuan Admin') {
        res.status(400).json({
          ok: false,
          message: 'Dokumen ini tidak memiliki pengajuan yang menunggu persetujuan.',
        });
        return;
      }

      const reason =
        typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';
      if (!reason) {
        res.status(400).json({
          ok: false,
          message: 'Harap isi catatan atau alasan penolakan.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      const requestedBy = doc.statusRequest?.requestedBy || doc.ownerName || 'Pengguna';
      const requestedAt = doc.statusRequest?.requestedAt || nowIso;

      // Jika ditolak, status dokumen tetap Aktif
      const updatedDoc: SpdDocumentRecord = {
        ...doc,
        docStatus: 'Aktif',
        inactiveAt: null,
        hideFromUserAt: null,
        hiddenFromUser: false,
        statusRequest: {
          ...doc.statusRequest,
          state: 'Ditolak',
          reviewedBy: adminName,
          reviewedAt: nowIso,
          rejectionNote: reason,
        },
        updatedAt: nowIso,
      };

      const saved = upsertDocumentTx(
        updatedDoc,
        {
          id: `log-${crypto.randomUUID()}`,
          documentId: updatedDoc.id,
          documentName: updatedDoc.dalamRangka || updatedDoc.nomorSurat || 'Dokumen SPD',
          nomorSurat: updatedDoc.nomorSurat || '-',
          bidang: String(updatedDoc.bidangPembuat || '-'),
          action: 'DITOLAK_NONAKTIF',
          requestedBy,
          requestedAt,
          statusBefore: 'Aktif',
          statusAfter: 'Aktif',
          actorName: adminName,
          actorRole: 'ADMIN',
          actedAt: nowIso,
          note: reason,
        },
        {
          id: `notif-${crypto.randomUUID()}`,
          targetUserId: doc.statusRequest?.requestedById || doc.ownerId || 'shared',
          bidang: String(doc.bidangPembuat || ''),
          documentId: updatedDoc.id,
          nomorSurat: updatedDoc.nomorSurat || '-',
          documentTitle: updatedDoc.dalamRangka || 'Dokumen SPD',
          type: 'rejected',
          message: `Pengajuan penonaktifan dokumen ${updatedDoc.nomorSurat || ''} ditolak oleh ${adminName}. Dokumen tetap berstatus Aktif.`,
          adminName,
          note: reason,
          createdAt: nowIso,
          read: false,
        }
      );

      broadcastDbChange('admin-reject-inactive');
      scheduleBackgroundBackup();
      res.json({ ok: true, document: saved });
    }
  );

  app.post(
    '/api/admin/documents/:id/status',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const doc = findDocumentById(req.params.id);

      if (!doc) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      const nextStatus = req.body?.status as LifecycleStatus;
      if (nextStatus !== 'Aktif' && nextStatus !== 'Tidak Aktif') {
        res.status(400).json({ ok: false, message: 'Status dokumen harus Aktif atau Tidak Aktif.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      const note =
        typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 400) : '';
      const statusBefore: LifecycleStatus = doc.docStatus || 'Aktif';

      if (nextStatus === 'Aktif') {
        const updatedDoc: SpdDocumentRecord = {
          ...doc,
          docStatus: 'Aktif',
          hiddenFromUser: false,
          inactiveAt: null,
          hideFromUserAt: null,
          statusRequest: {
            state: 'none',
            reviewedBy: adminName,
            reviewedAt: nowIso,
          },
          updatedAt: nowIso,
        };

        const notif: UserNotificationRecord | undefined =
          statusBefore === 'Tidak Aktif'
            ? {
                id: `notif-${crypto.randomUUID()}`,
                targetUserId: doc.ownerId || 'shared',
                bidang: String(doc.bidangPembuat || ''),
                documentId: updatedDoc.id,
                nomorSurat: updatedDoc.nomorSurat || '-',
                documentTitle: updatedDoc.dalamRangka || 'Dokumen SPD',
                type: 'reactivated',
                message: `Dokumen ${updatedDoc.nomorSurat || ''} diaktifkan kembali oleh ${adminName} dan kini muncul kembali pada Daftar Dokumen Pengguna.`,
                adminName,
                note: note || undefined,
                createdAt: nowIso,
                read: false,
              }
            : undefined;

        const saved = upsertDocumentTx(
          updatedDoc,
          {
            id: `log-${crypto.randomUUID()}`,
            documentId: updatedDoc.id,
            documentName: updatedDoc.dalamRangka || updatedDoc.nomorSurat || 'Dokumen SPD',
            nomorSurat: updatedDoc.nomorSurat || '-',
            bidang: String(updatedDoc.bidangPembuat || '-'),
            action: 'AKTIFKAN_KEMBALI',
            requestedBy: adminName,
            requestedAt: nowIso,
            statusBefore,
            statusAfter: 'Aktif',
            actorName: adminName,
            actorRole: 'ADMIN',
            actedAt: nowIso,
            note: note || 'Admin mengaktifkan kembali status dokumen menjadi Aktif.',
          },
          notif
        );

        broadcastDbChange('admin-status-active');
        scheduleBackgroundBackup();
        res.json({ ok: true, document: saved });
        return;
      }

      const updatedDoc: SpdDocumentRecord = {
        ...doc,
        docStatus: 'Tidak Aktif',
        hiddenFromUser: false,
        inactiveAt: nowIso,
        hideFromUserAt: null,
        statusRequest: {
          state: 'Disetujui',
          requestedStatus: 'Tidak Aktif',
          requestedBy: adminName,
          requestedAt: nowIso,
          reviewedBy: adminName,
          reviewedAt: nowIso,
          rejectionNote: note || undefined,
        },
        updatedAt: nowIso,
      };

      const saved = upsertDocumentTx(updatedDoc, {
        id: `log-${crypto.randomUUID()}`,
        documentId: updatedDoc.id,
        documentName: updatedDoc.dalamRangka || updatedDoc.nomorSurat || 'Dokumen SPD',
        nomorSurat: updatedDoc.nomorSurat || '-',
        bidang: String(updatedDoc.bidangPembuat || '-'),
        action: 'NONAKTIF_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore,
        statusAfter: 'Tidak Aktif',
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: note || 'Admin mengubah status dokumen menjadi Tidak Aktif.',
      });

      broadcastDbChange('admin-status-inactive');
      scheduleBackgroundBackup();
      res.json({ ok: true, document: saved });
    }
  );

  // Admin memiliki kewenangan penuh mengedit dokumen (baik Aktif maupun Tidak Aktif) secara langsung
  app.put(
    '/api/admin/documents/:id',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const existing = findDocumentById(req.params.id);

      if (!existing) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      const payload = req.body?.document as SpdDocumentRecord | undefined;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({ ok: false, message: 'Data dokumen tidak valid.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      const currentStatus: LifecycleStatus = existing.docStatus || 'Aktif';

      const nextBidang =
        normalizeBidangValue(payload.bidangPembuat) ||
        (typeof payload.bidangPembuat === 'string' && payload.bidangPembuat.trim()
          ? payload.bidangPembuat.trim()
          : '') ||
        (typeof existing.bidangPembuat === 'string' ? existing.bidangPembuat.trim() : '');

      const updated: SpdDocumentRecord = normalizeServerDoc({
        ...existing,
        ...payload,
        id: existing.id,
        bidangPembuat: nextBidang,
        ownerId: existing.ownerId || payload.ownerId || 'shared',
        ownerName: existing.ownerName || payload.ownerName || 'Pengguna SPD',
        docStatus: currentStatus,
        inactiveAt: existing.inactiveAt ?? null,
        hideFromUserAt: null,
        hiddenFromUser: false,
        statusRequest: existing.statusRequest || { state: 'none' },
        createdAt: existing.createdAt || payload.createdAt || nowIso,
        updatedAt: nowIso,
      });

      const saved = upsertDocumentTx(updated, {
        id: `log-${crypto.randomUUID()}`,
        documentId: updated.id,
        documentName: updated.dalamRangka || updated.nomorSurat || 'Dokumen SPD',
        nomorSurat: updated.nomorSurat || '-',
        bidang: String(updated.bidangPembuat || '-'),
        action: 'EDIT_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore: currentStatus,
        statusAfter: currentStatus,
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Admin mengedit dokumen (${currentStatus}) secara langsung melalui Daftar Dokumen Admin.`,
      });

      broadcastDbChange('admin-doc-edit');
      scheduleBackgroundBackup();
      res.json({ ok: true, document: saved });
    }
  );

  // Admin memiliki kewenangan penuh menghapus dokumen secara permanen dengan cascade transaksi atomik
  app.delete(
    '/api/admin/documents/:id',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const docId = req.params.id;
      const target = findDocumentById(docId);

      if (!target) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      const statusBefore: LifecycleStatus = target.docStatus || 'Aktif';

      const deleted = deleteDocumentCascadeTx(docId, {
        id: `log-${crypto.randomUUID()}`,
        documentId: target.id,
        documentName: target.dalamRangka || target.nomorSurat || 'Dokumen SPD',
        nomorSurat: target.nomorSurat || '-',
        bidang: String(target.bidangPembuat || '-'),
        action: 'HAPUS_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore,
        statusAfter: statusBefore,
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Admin menghapus dokumen (${statusBefore}) beserta seluruh rincian biaya, kuitansi, data pegawai perjalanan, dan notifikasi terkait secara permanen.`,
      });

      if (!deleted) {
        res.status(404).json({ ok: false, message: 'Dokumen tidak ditemukan.' });
        return;
      }

      broadcastDbChange('admin-doc-delete');
      scheduleBackgroundBackup();
      res.json({ ok: true, deletedId: docId });
    }
  );

  // Ekspor & Impor Database Excel khusus Administrator (Seluruh Bidang / Per Bidang)
  app.get(
    '/api/admin/documents/export',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const rawBidang = typeof req.query.bidang === 'string' ? req.query.bidang.trim() : '';
      const filterBidang =
        rawBidang && rawBidang.toUpperCase() !== 'ALL'
          ? normalizeBidangValue(rawBidang)
          : '';

      if (rawBidang && rawBidang.toUpperCase() !== 'ALL' && !filterBidang) {
        res.status(400).json({ ok: false, message: 'Pilihan bidang ekspor tidak valid.' });
        return;
      }

      const allDocs = listDocuments();
      const exportedDocs = filterBidang
        ? allDocs.filter((d) => isDocOwnedByBidang(d, filterBidang))
        : allDocs;

      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      addAuditLogTx({
        id: `log-${crypto.randomUUID()}`,
        documentId: 'admin-export',
        documentName: filterBidang
          ? `Ekspor Excel Admin (${filterBidang})`
          : 'Ekspor Excel Admin (Seluruh Bidang)',
        nomorSurat: '-',
        bidang: filterBidang || 'Seluruh Bidang',
        action: 'EKSPOR_EXCEL_ADMIN',
        requestedBy: adminName,
        requestedAt: nowIso,
        statusBefore: 'Aktif',
        statusAfter: 'Aktif',
        actorName: adminName,
        actorRole: 'ADMIN',
        actedAt: nowIso,
        note: `Admin mengekspor ${exportedDocs.length} dokumen ke Excel (${filterBidang || 'Seluruh Bidang'}).`,
      });
      broadcastDbChange('admin-export');

      res.json({
        ok: true,
        bidang: filterBidang || 'Seluruh Bidang',
        documents: exportedDocs,
      });
    }
  );

  app.post(
    '/api/admin/documents/import',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const items = Array.isArray(req.body?.documents)
        ? (req.body.documents as SpdDocumentRecord[])
        : [];

      if (items.length === 0) {
        res.status(400).json({ ok: false, message: 'Tidak ada dokumen untuk diimpor.' });
        return;
      }

      const buildDedupKey = (d: SpdDocumentRecord): string =>
        [
          String(d.nomorSurat || '').trim().toLowerCase(),
          String(d.dalamRangka || '').trim().toLowerCase(),
          String(d.tujuan || '').trim().toLowerCase(),
          String(d.tanggalMulai || '').trim(),
          String(d.tanggalSelesai || '').trim(),
        ].join('||');

      const existingDocs = listDocuments();
      const nowIso = new Date().toISOString();
      const adminName = req.adminSession?.adminName || 'Administrator';
      const existingIds = new Set(existingDocs.map((d) => d.id));
      const existingDedupKeys = new Set(existingDocs.map(buildDedupKey));
      const inserted: SpdDocumentRecord[] = [];
      let skippedDuplicates = 0;

      const defaultBidang = normalizeBidangValue(req.body?.defaultBidang);
      for (const item of items) {
        if (!item || typeof item !== 'object') {
          res.status(400).json({ ok: false, message: 'Struktur baris dokumen impor tidak valid.' });
          return;
        }
        const hasCoreData =
          Boolean(String(item.dalamRangka || '').trim()) ||
          Boolean(String(item.tujuan || '').trim()) ||
          (Array.isArray(item.pegawai) && item.pegawai.length > 0);
        if (!hasCoreData) {
          res.status(400).json({
            ok: false,
            message: 'Terdapat dokumen impor yang tidak memiliki kegiatan, tujuan, maupun pegawai.',
          });
          return;
        }

        const dedupKey = buildDedupKey(item);
        if ((item.id && existingIds.has(item.id)) || existingDedupKeys.has(dedupKey)) {
          skippedDuplicates++;
          continue;
        }

        const id = item.id && !existingIds.has(item.id) ? item.id : `spd-${crypto.randomUUID()}`;
        existingIds.add(id);
        existingDedupKeys.add(dedupKey);

        const resolvedBidang =
          normalizeBidangValue(item.bidangPembuat) ||
          defaultBidang ||
          (typeof item.bidangPembuat === 'string' ? item.bidangPembuat.trim() : '');

        const record = normalizeServerDoc({
          ...item,
          id,
          bidangPembuat: resolvedBidang,
          ownerId: item.ownerId || 'shared',
          ownerName: item.ownerName || adminName,
          docStatus: 'Aktif',
          inactiveAt: null,
          hideFromUserAt: null,
          hiddenFromUser: false,
          statusRequest: { state: 'none' },
          createdAt: item.createdAt || nowIso,
          updatedAt: nowIso,
        });
        inserted.push(record);
      }

      if (inserted.length > 0) {
        importDocumentsTx(inserted, {
          id: `log-${crypto.randomUUID()}`,
          documentId: inserted[0].id,
          documentName: `Impor ${inserted.length} Dokumen Excel`,
          nomorSurat: inserted[0].nomorSurat || '-',
          bidang: String(inserted[0].bidangPembuat || defaultBidang || 'Seluruh Bidang'),
          action: 'IMPOR_EXCEL_ADMIN',
          requestedBy: adminName,
          requestedAt: nowIso,
          statusBefore: 'Aktif',
          statusAfter: 'Aktif',
          actorName: adminName,
          actorRole: 'ADMIN',
          actedAt: nowIso,
          note: `Admin mengimpor ${inserted.length} dokumen SPD melalui Manajemen Database Excel (${skippedDuplicates} duplikat dilewati).`,
        });
        broadcastDbChange('admin-import');
        scheduleBackgroundBackup();
      }

      res.json({
        ok: true,
        importedCount: inserted.length,
        skippedDuplicates,
        documents: listDocuments(),
      });
    }
  );

  app.put(
    '/api/admin/settings',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const nextSettings = req.body?.settings as Record<string, unknown> | undefined;
      if (!nextSettings || typeof nextSettings !== 'object') {
        res.status(400).json({ ok: false, message: 'Pengaturan kop tidak valid.' });
        return;
      }
      const saved = updateSettingsTx(nextSettings);
      broadcastDbChange('admin-settings');
      scheduleBackgroundBackup();
      res.json({ ok: true, settings: saved });
    }
  );

  app.put(
    '/api/admin/pegawai',
    requireAdminSession,
    (req: AdminAuthenticatedRequest, res: Response) => {
      const list = req.body?.pegawaiDb as PegawaiMasterRecord[] | undefined;
      if (!Array.isArray(list)) {
        res.status(400).json({ ok: false, message: 'Data pegawai tidak valid.' });
        return;
      }
      const saved = replacePegawaiMasterTx(deduplicatePegawai(list), true);
      broadcastDbChange('admin-pegawai');
      scheduleBackgroundBackup();
      res.json({ ok: true, pegawaiDb: saved });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server SPD running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
