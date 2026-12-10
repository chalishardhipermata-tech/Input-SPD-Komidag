import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup as sqliteBackup } from 'node:sqlite';

export type LifecycleStatus = 'Aktif' | 'Tidak Aktif';
export type RequestState =
  | 'none'
  | 'Menunggu Persetujuan Admin'
  | 'Disetujui'
  | 'Ditolak';

export interface StatusRequestRecord {
  state: RequestState;
  requestedStatus?: LifecycleStatus;
  requestedBy?: string;
  requestedById?: string;
  requestedAt?: string;
  requestReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionNote?: string;
}

export interface UserAccountRecord {
  id: string;
  username: string;
  fullName: string;
  bidang: string;
  googleEmail?: string;
  passwordSalt: string;
  passwordHash: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

export interface SpdDocumentRecord {
  id: string;
  nomorSurat: string;
  dalamRangka: string;
  tujuan: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  tanggalSurat: string;
  pegawai: Array<Record<string, unknown>>;
  ownerId?: string;
  ownerName?: string;
  createdByUserId?: string;
  createdByUsername?: string;
  docStatus?: LifecycleStatus;
  inactiveAt?: string | null;
  hideFromUserAt?: string | null;
  hiddenFromUser?: boolean;
  statusRequest?: StatusRequestRecord;
  showSptFooterSignature?: boolean;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}

export interface PegawaiMasterRecord {
  id: string;
  nama: string;
  nip: string;
  pangkatGol: string;
  jabatan: string;
  unitKerja?: string;
}

export interface AuditLogRecord {
  id: string;
  documentId: string;
  documentName: string;
  nomorSurat: string;
  bidang?: string;
  action:
    | 'PENGAJUAN_NONAKTIF'
    | 'DISETUJUI_NONAKTIF'
    | 'DITOLAK_NONAKTIF'
    | 'AKTIFKAN_KEMBALI'
    | 'NONAKTIF_ADMIN'
    | 'EDIT_ADMIN'
    | 'HAPUS_ADMIN'
    | 'IMPOR_EXCEL_ADMIN'
    | 'TAMBAH_DOKUMEN'
    | 'UBAH_DOKUMEN'
    | 'EKSPOR_EXCEL_USER'
    | 'EKSPOR_EXCEL_ADMIN'
    | 'KELOLA_AKUN_ADMIN'
    | 'LOGIN_BERHASIL';
  requestedBy: string;
  requestedAt: string;
  statusBefore: LifecycleStatus;
  statusAfter: LifecycleStatus;
  actorName: string;
  actorRole: 'USER' | 'ADMIN' | 'SYSTEM';
  actedAt: string;
  note?: string;
}

export interface UserNotificationRecord {
  id: string;
  targetUserId: string;
  bidang?: string;
  documentId: string;
  nomorSurat: string;
  documentTitle: string;
  type: 'approved' | 'rejected' | 'reactivated';
  message: string;
  adminName: string;
  note?: string;
  createdAt: string;
  read: boolean;
}

export interface AdminCredentialRecord {
  id: string;
  adminUsername: string;
  passwordSalt: string;
  passwordHash: string;
  updatedAt: string;
}

interface LegacyJsonDatabase {
  schemaVersion?: number;
  documents?: SpdDocumentRecord[];
  users?: UserAccountRecord[];
  settings?: Record<string, unknown>;
  pegawaiDb?: PegawaiMasterRecord[];
  pegawaiSeeded?: boolean;
  auditLogs?: AuditLogRecord[];
  notifications?: UserNotificationRecord[];
}

interface UsersBackupSnapshot {
  updatedAt: string;
  allowEmpty?: boolean;
  users: UserAccountRecord[];
}

export const ALLOWED_BIDANG_PEMBUAT = new Set([
  'Sekretariat',
  'Bidang Perdagangan',
  'Bidang Promosi, Pengembangan Ekspor dan Kemetrologian',
  'Bidang Koperasi dan Usaha Mikro',
]);

export function normalizeBidangValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const canonicalize = (s: string) =>
    s.toLowerCase().replace(/[,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const target = canonicalize(trimmed);
  for (const allowed of ALLOWED_BIDANG_PEMBUAT) {
    if (canonicalize(allowed) === target) {
      return allowed;
    }
  }
  return '';
}

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  pemerintah: 'PEMERINTAH KABUPATEN TRENGGALEK',
  dinasBaris1: 'DINAS KOPERASI DAN USAHA MIKRO',
  dinasBaris2: 'DAN PERDAGANGAN',
  alamat: 'Jalan Raya Buluagung Nomor 8 Buluagung, Karangan, Trenggalek 66361,',
  teleponFaksimile: 'Telepon (0355) 791689, Faksimile - ,',
  teleponFaksimileSppd: 'Telepon (0355) 791689, Faksimile (0355) 793355,',
  lamanPosel: 'Laman - , Pos-el komidagtrenggalekkab@gmail.com',
  kota: 'Trenggalek',
  kepalaJudulBaris1: 'KEPALA DINAS KOPERASI DAN',
  kepalaJudulBaris2: 'USAHA MIKRO DAN PERDAGANGAN',
  kepalaJudulBaris3: 'KABUPATEN TRENGGALEK',
  namaPejabat: 'SANIRAN, S.Pd, M.Si',
  pangkatPejabat: 'Pembina Utama Muda',
  nipPejabat: 'NIP. 19690805 199803 1 012',
  ppkJabatan: 'Kepala Dinas',
  namaPpk: 'MISRAN, S,Sos',
  nipPpk: 'NIP. 19690108 199803 1 005',
  namaKpa: 'MISRAN, S,Sos',
  nipKpa: 'NIP. 19690801 199803 1 005',
  namaPptk: 'RENNY RATNAWATI S.Hut.',
  nipPptk: 'NIP. 198301052011012013',
  skpdDefault: 'Dinas Komidag Kabupaten Trenggalek',
  kodeRekeningDefault: '2.17.01.2.06.09.5.1.02.04.01.0001',
  subKegiatanDefault: 'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD',
  kegiatanDefault: 'Administrasi Umum Perangkat Daerah',
  logoUrl: '/assets/logo-trenggalek.png',
};

export const SAMPLE_DOCUMENT: SpdDocumentRecord = {
  id: 'spd-sample-4054-2026',
  nomorSurat: '000.1.2.3/ 4054 /406.021/2026',
  bidangPembuat: 'Sekretariat',
  lembarKe: '...............',
  kodeNo: '...............',
  dasar:
    'Surat dari Sekretariat Daerah Kabupaten Trenggalek Nomor : 000.7.2.2/613/406.027/2026 tanggal 16 Oktober 2026 Perihal Undangan Rapat Koordinasi Persiapan Penyusunan Ranwal RKPD Tahun 2028',
  jenisPerjalanan: 'Perjalanan dinas Luar daerah',
  dalamRangka:
    'menghadiri acara Undangan Rapat Koordinasi Persiapan Penyusunan Ranwal RKPD Tahun 2028',
  tujuan: 'Grand HAP Kintamani Hotel, Jl. Raya Telaga Sarangan, Kec. Plaosan, Kab. Magetan',
  tempatBerangkat: 'Diskomidag Kab. Trenggalek',
  tempatTujuanSingkat: 'Grand HAP Kintamani Hotel, Sarangan, Magetan',
  alatAngkutan: 'Bus',
  tanggalMulai: '2026-10-22',
  tanggalSelesai: '2026-10-23',
  tanggalSurat: '2026-10-20',
  skpd: 'Dinas Komidag Kabupaten Trenggalek',
  kodeRekening: '2.17.01.2.06.09.5.1.02.04.01.0001',
  tahunAnggaran: '2026',
  noKuitansi: '',
  sudahTerimaDari: 'Pejabat Pelaksana Teknis Kegiatan',
  subKegiatan: 'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD',
  kegiatan: 'Administrasi Umum Perangkat Daerah',
  keteranganLain: '-',
  penerimaKuitansiIndex: 0,
  pegawai: [
    {
      id: 'peg-sample-1',
      nama: 'IKA SETYOWATI STP',
      nip: '19840911 201101 2 007',
      pangkatGol: 'Penata Tingkat I',
      jabatan: 'Kasubbag. Keuangan Perencanaan dan Pelaporan',
      tingkatBiaya: 'III/d',
      tanggalLahir: '11 September 1984',
      biaya: {
        uangHarian: 0,
        ketUangHarian: '2 (dua) hari',
        biayaTransportasi: 0,
        ketTransportasi: '',
        biayaPenginapan: 0,
        ketPenginapan: '',
        uangRepresentasi: 0,
        ketRepresentasi: '',
        biayaTaksi: 0,
        ketTaksi: '',
        lainLain: 0,
        ketLainLain: '',
        dibayarSemula: 0,
      },
    },
    {
      id: 'peg-sample-2',
      nama: 'CHALISH ARDHI PERMATA',
      nip: '19930421 202521 1 015',
      pangkatGol: 'V',
      jabatan: 'Pengadministrasi Perkantoran',
      tingkatBiaya: 'V',
      tanggalLahir: '21 April 1993',
      biaya: {
        uangHarian: 0,
        ketUangHarian: '2 (dua) hari',
        biayaTransportasi: 0,
        ketTransportasi: '',
        biayaPenginapan: 0,
        ketPenginapan: '',
        uangRepresentasi: 0,
        ketRepresentasi: '',
        biayaTaksi: 0,
        ketTaksi: '',
        lainLain: 0,
        ketLainLain: '',
        dibayarSemula: 0,
      },
    },
  ],
  signature: { mode: 'none' },
  showSptFooterSignature: false,
  ownerId: 'shared',
  ownerName: 'Dinas Komidag',
  docStatus: 'Aktif',
  inactiveAt: null,
  statusRequest: { state: 'none' },
  createdAt: '2026-10-20T08:00:00.000Z',
  updatedAt: '2026-10-20T08:00:00.000Z',
};

export function resolveDataDir(): string {
  const configured = process.env.SPD_DATA_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), '.data');
}

export const DATA_DIR = resolveDataDir();
export const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const SQLITE_FILE = path.join(DATA_DIR, 'spd-database.sqlite');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const LEGACY_DB_FILE = path.join(DATA_DIR, 'spd-database.json');
const DB_BACKUP_FILE = path.join(DATA_DIR, 'spd-database.backup.json');
const USERS_BACKUP_FILE = path.join(DATA_DIR, 'users-backup.json');

const CURRENT_SCHEMA_VERSION = 3;
const MAX_SQLITE_BACKUPS = 10;
const BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 jam

let dbInstance: DatabaseSync | null = null;
let backupTimer: NodeJS.Timeout | null = null;

export function ensureDataDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

export function writeJsonAtomic(filePath: string, payload: unknown): void {
  ensureDataDirectories();
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpFile, filePath);
}

export function normalizeUserRecord(raw: UserAccountRecord): UserAccountRecord {
  const rawBidang = typeof raw.bidang === 'string' ? raw.bidang.trim() : '';
  const normalizedBidang = normalizeBidangValue(rawBidang) || rawBidang || 'Sekretariat';
  const cleanEmail =
    typeof raw.googleEmail === 'string' && raw.googleEmail.trim()
      ? raw.googleEmail.trim().toLowerCase()
      : undefined;
  return {
    ...raw,
    id: raw.id || `usr-${crypto.randomUUID()}`,
    username: String(raw.username || '').trim().toLowerCase(),
    fullName: String(raw.fullName || raw.username || 'Pengguna SPD').trim(),
    bidang: normalizedBidang,
    googleEmail: cleanEmail,
    passwordSalt: String(raw.passwordSalt || ''),
    passwordHash: String(raw.passwordHash || ''),
    isActive: raw.isActive !== false,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    lastLoginAt: raw.lastLoginAt ?? null,
  };
}

export function normalizeServerDoc(raw: SpdDocumentRecord): SpdDocumentRecord {
  const status: LifecycleStatus = raw.docStatus === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif';
  const reqState: RequestState =
    raw.statusRequest?.state === 'Menunggu Persetujuan Admin' ||
    raw.statusRequest?.state === 'Disetujui' ||
    raw.statusRequest?.state === 'Ditolak'
      ? raw.statusRequest.state
      : 'none';
  const rawBidang = typeof raw.bidangPembuat === 'string' ? raw.bidangPembuat.trim() : '';
  const bidangPembuat = normalizeBidangValue(rawBidang) || rawBidang;

  return {
    ...raw,
    bidangPembuat,
    ownerId: raw.ownerId || 'shared',
    ownerName: raw.ownerName || 'Pengguna SPD',
    docStatus: status,
    inactiveAt: raw.inactiveAt ?? null,
    hideFromUserAt: null,
    hiddenFromUser: false,
    showSptFooterSignature: Boolean(raw.showSptFooterSignature),
    pegawai: Array.isArray(raw.pegawai) ? raw.pegawai : [],
    statusRequest: {
      ...(raw.statusRequest || {}),
      state: reqState,
    },
  };
}

function readUsersBackupSnapshot(): UsersBackupSnapshot | null {
  if (!fs.existsSync(USERS_BACKUP_FILE)) return null;
  try {
    const raw = fs.readFileSync(USERS_BACKUP_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<UsersBackupSnapshot>;
    if (Array.isArray(parsed.users)) {
      return {
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        allowEmpty: Boolean(parsed.allowEmpty),
        users: parsed.users.map(normalizeUserRecord),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function syncUsersBackupSnapshot(users: UserAccountRecord[], allowEmpty = false): void {
  if (users.length === 0 && !allowEmpty) {
    return;
  }
  const snapshot: UsersBackupSnapshot = {
    updatedAt: new Date().toISOString(),
    allowEmpty,
    users,
  };
  writeJsonAtomic(USERS_BACKUP_FILE, snapshot);
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeBiayaRecord(raw: unknown): Record<string, unknown> {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    uangHarian: Number(b.uangHarian) || 0,
    ketUangHarian: typeof b.ketUangHarian === 'string' ? b.ketUangHarian : '',
    biayaTransportasi: Number(b.biayaTransportasi) || 0,
    ketTransportasi: typeof b.ketTransportasi === 'string' ? b.ketTransportasi : '',
    biayaPenginapan: Number(b.biayaPenginapan) || 0,
    ketPenginapan: typeof b.ketPenginapan === 'string' ? b.ketPenginapan : '',
    uangRepresentasi: Number(b.uangRepresentasi) || 0,
    ketRepresentasi: typeof b.ketRepresentasi === 'string' ? b.ketRepresentasi : '',
    biayaTaksi: Number(b.biayaTaksi) || 0,
    ketTaksi: typeof b.ketTaksi === 'string' ? b.ketTaksi : '',
    lainLain: Number(b.lainLain) || 0,
    ketLainLain: typeof b.ketLainLain === 'string' ? b.ketLainLain : '',
    dibayarSemula: Number(b.dibayarSemula) || 0,
  };
}

function computeBiayaTotal(biaya: Record<string, unknown>): number {
  return (
    (Number(biaya.uangHarian) || 0) +
    (Number(biaya.biayaTransportasi) || 0) +
    (Number(biaya.biayaPenginapan) || 0) +
    (Number(biaya.uangRepresentasi) || 0) +
    (Number(biaya.biayaTaksi) || 0) +
    (Number(biaya.lainLain) || 0)
  );
}

function openSqliteConnection(filePath: string): DatabaseSync {
  const conn = new DatabaseSync(filePath, {
    enableForeignKeyConstraints: true,
    timeout: 5000,
  });
  conn.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  return conn;
}

function checkSqliteIntegrity(conn: DatabaseSync): boolean {
  try {
    const row = conn.prepare('PRAGMA integrity_check;').get() as
      | Record<string, unknown>
      | undefined;
    const status = row ? String(Object.values(row)[0] || '').toLowerCase() : '';
    if (status !== 'ok') return false;
    const fkRows = conn.prepare('PRAGMA foreign_key_check;').all();
    return fkRows.length === 0;
  } catch {
    return false;
  }
}

function applySchemaMigrations(conn: DatabaseSync): void {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      bidang TEXT NOT NULL,
      google_email TEXT,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS spd_documents (
      id TEXT PRIMARY KEY,
      nomor_surat TEXT NOT NULL,
      bidang_pembuat TEXT NOT NULL,
      owner_id TEXT,
      owner_name TEXT,
      created_by_user_id TEXT,
      created_by_username TEXT,
      doc_status TEXT NOT NULL DEFAULT 'Aktif',
      inactive_at TEXT,
      show_spt_footer_signature INTEGER NOT NULL DEFAULT 0,
      tanggal_mulai TEXT,
      tanggal_selesai TEXT,
      tanggal_surat TEXT,
      dalam_rangka TEXT,
      tujuan TEXT,
      tahun_anggaran TEXT,
      no_kuitansi TEXT,
      signature_json TEXT,
      status_request_json TEXT,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spd_pegawai (
      document_id TEXT NOT NULL REFERENCES spd_documents(id) ON DELETE CASCADE,
      id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      nama TEXT NOT NULL,
      nip TEXT,
      pangkat_gol TEXT,
      jabatan TEXT,
      tingkat_biaya TEXT,
      tanggal_lahir TEXT,
      unit_kerja TEXT,
      PRIMARY KEY (document_id, id)
    );

    CREATE TABLE IF NOT EXISTS spd_rincian_biaya (
      document_id TEXT NOT NULL REFERENCES spd_documents(id) ON DELETE CASCADE,
      pegawai_id TEXT NOT NULL,
      uang_harian REAL NOT NULL DEFAULT 0,
      ket_uang_harian TEXT,
      biaya_transportasi REAL NOT NULL DEFAULT 0,
      ket_transportasi TEXT,
      biaya_penginapan REAL NOT NULL DEFAULT 0,
      ket_penginapan TEXT,
      uang_representasi REAL NOT NULL DEFAULT 0,
      ket_representasi TEXT,
      biaya_taksi REAL NOT NULL DEFAULT 0,
      ket_taksi TEXT,
      lain_lain REAL NOT NULL DEFAULT 0,
      ket_lain_lain TEXT,
      dibayar_semula REAL NOT NULL DEFAULT 0,
      total_biaya REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (document_id, pegawai_id)
    );

    CREATE TABLE IF NOT EXISTS spd_kuitansi_pendukung (
      document_id TEXT PRIMARY KEY REFERENCES spd_documents(id) ON DELETE CASCADE,
      no_kuitansi TEXT,
      sudah_terima_dari TEXT,
      sub_kegiatan TEXT,
      kegiatan TEXT,
      kode_rekening TEXT,
      tahun_anggaran TEXT,
      keterangan_lain TEXT,
      penerima_kuitansi_index INTEGER NOT NULL DEFAULT 0,
      pengikut_json TEXT,
      signature_json TEXT,
      show_spt_footer_signature INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pegawai_master (
      id TEXT PRIMARY KEY,
      nama TEXT NOT NULL,
      nip TEXT,
      pangkat_gol TEXT,
      jabatan TEXT,
      unit_kerja TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      document_id TEXT,
      document_name TEXT,
      nomor_surat TEXT,
      bidang TEXT,
      action TEXT NOT NULL,
      requested_by TEXT,
      requested_at TEXT,
      status_before TEXT,
      status_after TEXT,
      actor_name TEXT,
      actor_role TEXT,
      acted_at TEXT NOT NULL,
      note TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      target_user_id TEXT NOT NULL,
      bidang TEXT,
      document_id TEXT REFERENCES spd_documents(id) ON DELETE CASCADE,
      nomor_surat TEXT,
      document_title TEXT,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      admin_name TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id TEXT PRIMARY KEY,
      admin_username TEXT NOT NULL DEFAULT 'administrator',
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_spd_documents_bidang ON spd_documents(bidang_pembuat);
    CREATE INDEX IF NOT EXISTS idx_spd_documents_status ON spd_documents(doc_status);
    CREATE INDEX IF NOT EXISTS idx_spd_documents_updated ON spd_documents(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_spd_pegawai_doc ON spd_pegawai(document_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_acted ON audit_logs(acted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_doc ON notifications(document_id);
  `);

  // Non-destructive column check for legacy SQLite files
  const userCols = conn.prepare('PRAGMA table_info(users);').all() as Array<{ name?: string }>;
  if (!userCols.some((c) => c.name === 'google_email')) {
    conn.exec('ALTER TABLE users ADD COLUMN google_email TEXT;');
  }

  const existingMigration = conn
    .prepare('SELECT version FROM schema_migrations WHERE version = ?')
    .get(CURRENT_SCHEMA_VERSION);
  if (!existingMigration) {
    conn
      .prepare(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)'
      )
      .run(
        CURRENT_SCHEMA_VERSION,
        new Date().toISOString(),
        'Relational SQLite schema with foreign key cascade and transactional SPD persistence'
      );
  }
}

export function withTransaction<T>(fn: (conn: DatabaseSync) => T): T {
  const conn = getDb();
  conn.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(conn);
    conn.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      conn.exec('ROLLBACK;');
    } catch {
      // Abaikan jika rollback gagal
    }
    throw err;
  }
}

function upsertUserRow(conn: DatabaseSync, raw: UserAccountRecord): UserAccountRecord {
  const u = normalizeUserRecord(raw);
  conn
    .prepare(
      `INSERT INTO users (
        id, username, full_name, bidang, google_email, password_salt, password_hash,
        is_active, created_at, updated_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        username = excluded.username,
        full_name = excluded.full_name,
        bidang = excluded.bidang,
        google_email = excluded.google_email,
        password_salt = excluded.password_salt,
        password_hash = excluded.password_hash,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at,
        last_login_at = excluded.last_login_at`
    )
    .run(
      u.id,
      u.username,
      u.fullName,
      u.bidang,
      u.googleEmail ?? null,
      u.passwordSalt,
      u.passwordHash,
      u.isActive ? 1 : 0,
      u.createdAt,
      u.updatedAt,
      u.lastLoginAt ?? null
    );
  return u;
}

function upsertSpdDocumentRows(
  conn: DatabaseSync,
  rawDoc: SpdDocumentRecord
): SpdDocumentRecord {
  const doc = normalizeServerDoc(rawDoc);
  const nowIso = doc.updatedAt || new Date().toISOString();

  conn
    .prepare(
      `INSERT INTO spd_documents (
        id, nomor_surat, bidang_pembuat, owner_id, owner_name,
        created_by_user_id, created_by_username, doc_status, inactive_at,
        show_spt_footer_signature, tanggal_mulai, tanggal_selesai, tanggal_surat,
        dalam_rangka, tujuan, tahun_anggaran, no_kuitansi,
        signature_json, status_request_json, payload_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        nomor_surat = excluded.nomor_surat,
        bidang_pembuat = excluded.bidang_pembuat,
        owner_id = excluded.owner_id,
        owner_name = excluded.owner_name,
        created_by_user_id = excluded.created_by_user_id,
        created_by_username = excluded.created_by_username,
        doc_status = excluded.doc_status,
        inactive_at = excluded.inactive_at,
        show_spt_footer_signature = excluded.show_spt_footer_signature,
        tanggal_mulai = excluded.tanggal_mulai,
        tanggal_selesai = excluded.tanggal_selesai,
        tanggal_surat = excluded.tanggal_surat,
        dalam_rangka = excluded.dalam_rangka,
        tujuan = excluded.tujuan,
        tahun_anggaran = excluded.tahun_anggaran,
        no_kuitansi = excluded.no_kuitansi,
        signature_json = excluded.signature_json,
        status_request_json = excluded.status_request_json,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at`
    )
    .run(
      doc.id,
      String(doc.nomorSurat || ''),
      String(doc.bidangPembuat || ''),
      String(doc.ownerId || 'shared'),
      String(doc.ownerName || 'Pengguna SPD'),
      typeof doc.createdByUserId === 'string' ? doc.createdByUserId : null,
      typeof doc.createdByUsername === 'string' ? doc.createdByUsername : null,
      doc.docStatus || 'Aktif',
      doc.inactiveAt ?? null,
      doc.showSptFooterSignature ? 1 : 0,
      String(doc.tanggalMulai || ''),
      String(doc.tanggalSelesai || ''),
      String(doc.tanggalSurat || ''),
      String(doc.dalamRangka || ''),
      String(doc.tujuan || ''),
      typeof doc.tahunAnggaran === 'string' ? doc.tahunAnggaran : '',
      typeof doc.noKuitansi === 'string' ? doc.noKuitansi : '',
      JSON.stringify(doc.signature || { mode: 'none' }),
      JSON.stringify(doc.statusRequest || { state: 'none' }),
      JSON.stringify(doc),
      doc.createdAt || nowIso,
      nowIso
    );

  // Sinkronkan relasi anak pegawai & rincian biaya secara atomik
  conn.prepare('DELETE FROM spd_rincian_biaya WHERE document_id = ?').run(doc.id);
  conn.prepare('DELETE FROM spd_pegawai WHERE document_id = ?').run(doc.id);

  const insertPegawaiStmt = conn.prepare(
    `INSERT INTO spd_pegawai (
      document_id, id, sort_order, nama, nip, pangkat_gol,
      jabatan, tingkat_biaya, tanggal_lahir, unit_kerja
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertBiayaStmt = conn.prepare(
    `INSERT INTO spd_rincian_biaya (
      document_id, pegawai_id, uang_harian, ket_uang_harian,
      biaya_transportasi, ket_transportasi, biaya_penginapan, ket_penginapan,
      uang_representasi, ket_representasi, biaya_taksi, ket_taksi,
      lain_lain, ket_lain_lain, dibayar_semula, total_biaya
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const usedEmpIds = new Set<string>();
  const pegawaiList = Array.isArray(doc.pegawai) ? doc.pegawai : [];
  pegawaiList.forEach((empRaw, idx) => {
    const emp = (empRaw && typeof empRaw === 'object' ? empRaw : {}) as Record<string, unknown>;
    let empId =
      typeof emp.id === 'string' && emp.id.trim()
        ? emp.id.trim()
        : `peg-${idx + 1}-${crypto.randomUUID().slice(0, 8)}`;
    while (usedEmpIds.has(empId)) {
      empId = `${empId}-${idx + 1}`;
    }
    usedEmpIds.add(empId);

    insertPegawaiStmt.run(
      doc.id,
      empId,
      idx,
      String(emp.nama || ''),
      String(emp.nip || ''),
      String(emp.pangkatGol || ''),
      String(emp.jabatan || ''),
      typeof emp.tingkatBiaya === 'string' ? emp.tingkatBiaya : '',
      typeof emp.tanggalLahir === 'string' ? emp.tanggalLahir : '',
      typeof emp.unitKerja === 'string' ? emp.unitKerja : ''
    );

    const biaya = normalizeBiayaRecord(emp.biaya);
    const total = computeBiayaTotal(biaya);
    insertBiayaStmt.run(
      doc.id,
      empId,
      Number(biaya.uangHarian) || 0,
      String(biaya.ketUangHarian || ''),
      Number(biaya.biayaTransportasi) || 0,
      String(biaya.ketTransportasi || ''),
      Number(biaya.biayaPenginapan) || 0,
      String(biaya.ketPenginapan || ''),
      Number(biaya.uangRepresentasi) || 0,
      String(biaya.ketRepresentasi || ''),
      Number(biaya.biayaTaksi) || 0,
      String(biaya.ketTaksi || ''),
      Number(biaya.lainLain) || 0,
      String(biaya.ketLainLain || ''),
      Number(biaya.dibayarSemula) || 0,
      total
    );
  });

  // Sinkronkan kuitansi & dokumen pendukung (TTD / pengikut)
  conn
    .prepare(
      `INSERT INTO spd_kuitansi_pendukung (
        document_id, no_kuitansi, sudah_terima_dari, sub_kegiatan,
        kegiatan, kode_rekening, tahun_anggaran, keterangan_lain,
        penerima_kuitansi_index, pengikut_json, signature_json,
        show_spt_footer_signature, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(document_id) DO UPDATE SET
        no_kuitansi = excluded.no_kuitansi,
        sudah_terima_dari = excluded.sudah_terima_dari,
        sub_kegiatan = excluded.sub_kegiatan,
        kegiatan = excluded.kegiatan,
        kode_rekening = excluded.kode_rekening,
        tahun_anggaran = excluded.tahun_anggaran,
        keterangan_lain = excluded.keterangan_lain,
        penerima_kuitansi_index = excluded.penerima_kuitansi_index,
        pengikut_json = excluded.pengikut_json,
        signature_json = excluded.signature_json,
        show_spt_footer_signature = excluded.show_spt_footer_signature,
        updated_at = excluded.updated_at`
    )
    .run(
      doc.id,
      typeof doc.noKuitansi === 'string' ? doc.noKuitansi : '',
      typeof doc.sudahTerimaDari === 'string' ? doc.sudahTerimaDari : '',
      typeof doc.subKegiatan === 'string' ? doc.subKegiatan : '',
      typeof doc.kegiatan === 'string' ? doc.kegiatan : '',
      typeof doc.kodeRekening === 'string' ? doc.kodeRekening : '',
      typeof doc.tahunAnggaran === 'string' ? doc.tahunAnggaran : '',
      typeof doc.keteranganLain === 'string' ? doc.keteranganLain : '-',
      Number(doc.penerimaKuitansiIndex) || 0,
      JSON.stringify(Array.isArray(doc.pengikut) ? doc.pengikut : []),
      JSON.stringify(doc.signature || { mode: 'none' }),
      doc.showSptFooterSignature ? 1 : 0,
      nowIso
    );

  return doc;
}

function insertAuditLogRow(conn: DatabaseSync, log: AuditLogRecord): void {
  conn
    .prepare(
      `INSERT OR REPLACE INTO audit_logs (
        id, document_id, document_name, nomor_surat, bidang, action,
        requested_by, requested_at, status_before, status_after,
        actor_name, actor_role, acted_at, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      log.id,
      log.documentId,
      log.documentName,
      log.nomorSurat,
      log.bidang ?? null,
      log.action,
      log.requestedBy,
      log.requestedAt,
      log.statusBefore,
      log.statusAfter,
      log.actorName,
      log.actorRole,
      log.actedAt,
      log.note ?? null
    );
}

function insertNotificationRow(conn: DatabaseSync, notif: UserNotificationRecord): void {
  conn
    .prepare(
      `INSERT OR REPLACE INTO notifications (
        id, target_user_id, bidang, document_id, nomor_surat,
        document_title, type, message, admin_name, note, created_at, read
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      notif.id,
      notif.targetUserId,
      notif.bidang ?? null,
      notif.documentId,
      notif.nomorSurat,
      notif.documentTitle,
      notif.type,
      notif.message,
      notif.adminName,
      notif.note ?? null,
      notif.createdAt,
      notif.read ? 1 : 0
    );
}

function saveSettingsRows(
  conn: DatabaseSync,
  settings: Record<string, unknown>,
  pegawaiSeeded?: boolean
): void {
  const nowIso = new Date().toISOString();
  conn
    .prepare(
      `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    )
    .run('kop_settings', JSON.stringify({ ...DEFAULT_SETTINGS, ...settings }), nowIso);

  if (typeof pegawaiSeeded === 'boolean') {
    conn
      .prepare(
        `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('pegawai_seeded', JSON.stringify(pegawaiSeeded), nowIso);
  }
}

function tryReadLegacyJsonFile(filePath: string): LegacyJsonDatabase | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as LegacyJsonDatabase;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function migrateLegacyDataIfNeeded(conn: DatabaseSync): void {
  const userCountRow = conn.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  const docCountRow = conn.prepare('SELECT COUNT(*) AS cnt FROM spd_documents').get() as {
    cnt: number;
  };
  const pegawaiCountRow = conn.prepare('SELECT COUNT(*) AS cnt FROM pegawai_master').get() as {
    cnt: number;
  };
  const settingsRow = conn
    .prepare("SELECT value_json FROM app_settings WHERE key = 'kop_settings'")
    .get();

  const isEmptySqlite =
    userCountRow.cnt === 0 &&
    docCountRow.cnt === 0 &&
    pegawaiCountRow.cnt === 0 &&
    !settingsRow;

  const legacyPrimary =
    tryReadLegacyJsonFile(LEGACY_DB_FILE) || tryReadLegacyJsonFile(DB_BACKUP_FILE);
  const usersBackup = readUsersBackupSnapshot();

  if (isEmptySqlite && legacyPrimary) {
    conn.exec('BEGIN IMMEDIATE;');
    try {
      const legacyUsers = Array.isArray(legacyPrimary.users)
        ? legacyPrimary.users
        : usersBackup?.users || [];
      for (const u of legacyUsers) {
        upsertUserRow(conn, u);
      }

      const legacyDocs = Array.isArray(legacyPrimary.documents)
        ? legacyPrimary.documents
        : [SAMPLE_DOCUMENT];
      for (const d of legacyDocs) {
        upsertSpdDocumentRows(conn, d);
      }

      saveSettingsRows(
        conn,
        legacyPrimary.settings && typeof legacyPrimary.settings === 'object'
          ? legacyPrimary.settings
          : DEFAULT_SETTINGS,
        Boolean(legacyPrimary.pegawaiSeeded)
      );

      if (Array.isArray(legacyPrimary.pegawaiDb)) {
        const insertPeg = conn.prepare(
          `INSERT OR IGNORE INTO pegawai_master (id, nama, nip, pangkat_gol, jabatan, unit_kerja)
          VALUES (?, ?, ?, ?, ?, ?)`
        );
        for (const p of legacyPrimary.pegawaiDb) {
          if (!p?.nama) continue;
          insertPeg.run(
            p.id || `ref-${crypto.randomUUID()}`,
            String(p.nama).trim(),
            String(p.nip || '').trim(),
            String(p.pangkatGol || '').trim(),
            String(p.jabatan || '').trim(),
            String(p.unitKerja || '').trim()
          );
        }
      }

      if (Array.isArray(legacyPrimary.auditLogs)) {
        for (const log of legacyPrimary.auditLogs) {
          if (log?.id && log?.action) {
            insertAuditLogRow(conn, log);
          }
        }
      }

      const docIds = new Set(legacyDocs.map((d) => d.id));
      if (Array.isArray(legacyPrimary.notifications)) {
        for (const notif of legacyPrimary.notifications) {
          if (notif?.id && notif?.documentId && docIds.has(notif.documentId)) {
            insertNotificationRow(conn, notif);
          }
        }
      }

      conn.exec('COMMIT;');
      console.log(
        `[DB] Migrated legacy JSON database cleanly (${legacyUsers.length} users, ${legacyDocs.length} SPD docs).`
      );
      return;
    } catch (err) {
      try {
        conn.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  // Pastikan pengaturan default & sampel tersedia bila baru inisialisasi kosong total
  if (!settingsRow) {
    conn.exec('BEGIN IMMEDIATE;');
    try {
      saveSettingsRows(conn, DEFAULT_SETTINGS, false);
      if (docCountRow.cnt === 0) {
        upsertSpdDocumentRows(conn, SAMPLE_DOCUMENT);
      }
      if (userCountRow.cnt === 0 && usersBackup && !usersBackup.allowEmpty && usersBackup.users.length > 0) {
        for (const u of usersBackup.users) {
          upsertUserRow(conn, u);
        }
      }
      conn.exec('COMMIT;');
    } catch (err) {
      try {
        conn.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  // Migrasi kredensial Admin dari file admin-auth.json bila ada dan belum masuk SQLite
  const existingAdminCred = conn
    .prepare("SELECT id FROM admin_credentials WHERE id = 'primary-admin'")
    .get();
  if (!existingAdminCred && fs.existsSync(AUTH_FILE)) {
    try {
      const rawAuth = fs.readFileSync(AUTH_FILE, 'utf8');
      const parsedAuth = JSON.parse(rawAuth) as {
        salt?: string;
        hash?: string;
        updatedAt?: string;
      };
      if (parsedAuth.salt && parsedAuth.hash) {
        conn
          .prepare(
            `INSERT OR IGNORE INTO admin_credentials (
              id, admin_username, password_salt, password_hash, updated_at
            ) VALUES ('primary-admin', 'administrator', ?, ?, ?)`
          )
          .run(
            String(parsedAuth.salt),
            String(parsedAuth.hash),
            String(parsedAuth.updatedAt || new Date().toISOString())
          );
      }
    } catch {
      // Abaikan jika gagal membaca file auth lama
    }
  }

  // Pengaman tambahan: jika tabel users kosong tak terduga padahal backup user ada & tidak allowEmpty, pulihkan
  const currentUserCount = (
    conn.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }
  ).cnt;
  if (
    currentUserCount === 0 &&
    usersBackup &&
    !usersBackup.allowEmpty &&
    usersBackup.users.length > 0
  ) {
    conn.exec('BEGIN IMMEDIATE;');
    try {
      for (const u of usersBackup.users) {
        upsertUserRow(conn, u);
      }
      conn.exec('COMMIT;');
      console.log(`[DB] Restored ${usersBackup.users.length} user accounts from backup snapshot.`);
    } catch (err) {
      try {
        conn.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  // Jika SPD_DATA_DIR diarahkan ke direktori baru yang masih kosong akun (tanpa allowEmpty),
  // pulihkan akun pengguna, dokumen SPD, dan kredensial admin dari .data bawaan agar tidak hilang.
  const afterLocalRestoreUserCount = (
    conn.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }
  ).cnt;
  const defaultDataDir = path.resolve(process.cwd(), '.data');
  if (
    afterLocalRestoreUserCount === 0 &&
    !usersBackup?.allowEmpty &&
    DATA_DIR !== defaultDataDir &&
    fs.existsSync(defaultDataDir)
  ) {
    try {
      let recoveredUsers: UserAccountRecord[] = [];
      let recoveredDocs: SpdDocumentRecord[] = [];
      let recoveredAdminCred: {
        admin_username?: string;
        password_salt: string;
        password_hash: string;
        updated_at: string;
      } | null = null;

      const defaultSqlitePath = path.join(defaultDataDir, 'spd-database.sqlite');
      if (fs.existsSync(defaultSqlitePath)) {
        try {
          const defaultConn = openSqliteConnection(defaultSqlitePath);
          const uRows = defaultConn.prepare('SELECT * FROM users').all() as Record<string, unknown>[];
          recoveredUsers = uRows.map((r) =>
            normalizeUserRecord({
              id: String(r.id),
              username: String(r.username),
              fullName: String(r.full_name),
              bidang: String(r.bidang),
              passwordSalt: String(r.password_salt),
              passwordHash: String(r.password_hash),
              isActive: Number(r.is_active) === 1,
              createdAt: String(r.created_at),
              updatedAt: String(r.updated_at),
              lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
            })
          );
          const dRows = defaultConn
            .prepare('SELECT payload_json FROM spd_documents')
            .all() as Array<{ payload_json?: string }>;
          recoveredDocs = dRows
            .map((r) => safeParseJson<SpdDocumentRecord | null>(r.payload_json, null))
            .filter((d): d is SpdDocumentRecord => Boolean(d && d.id));
          try {
            const cRow = defaultConn
              .prepare(
                "SELECT admin_username, password_salt, password_hash, updated_at FROM admin_credentials WHERE id = 'primary-admin'"
              )
              .get() as
              | {
                  admin_username?: string;
                  password_salt: string;
                  password_hash: string;
                  updated_at: string;
                }
              | undefined;
            if (cRow?.password_salt && cRow?.password_hash) {
              recoveredAdminCred = cRow;
            }
          } catch {
            // Tabel admin_credentials mungkin belum ada di DB lama
          }
          defaultConn.close();
        } catch {
          // Lanjut ke fallback JSON bila SQLite default tidak bisa dibuka
        }
      }

      if (recoveredUsers.length === 0) {
        const defaultUsersFile = path.join(defaultDataDir, 'users-backup.json');
        if (fs.existsSync(defaultUsersFile)) {
          const raw = fs.readFileSync(defaultUsersFile, 'utf8');
          const parsed = JSON.parse(raw) as Partial<UsersBackupSnapshot>;
          if (Array.isArray(parsed.users) && parsed.users.length > 0) {
            recoveredUsers = parsed.users.map(normalizeUserRecord);
          }
        }
      }

      if (recoveredDocs.length === 0) {
        const defaultBackupJson = tryReadLegacyJsonFile(
          path.join(defaultDataDir, 'spd-database.backup.json')
        );
        if (defaultBackupJson?.documents && Array.isArray(defaultBackupJson.documents)) {
          recoveredDocs = defaultBackupJson.documents;
        }
        if (recoveredUsers.length === 0 && defaultBackupJson?.users && Array.isArray(defaultBackupJson.users)) {
          recoveredUsers = defaultBackupJson.users.map(normalizeUserRecord);
        }
      }

      if (recoveredUsers.length > 0 || recoveredAdminCred) {
        conn.exec('BEGIN IMMEDIATE;');
        try {
          for (const u of recoveredUsers) {
            upsertUserRow(conn, u);
          }
          for (const d of recoveredDocs) {
            const exists = conn
              .prepare('SELECT id FROM spd_documents WHERE id = ?')
              .get(d.id);
            if (!exists) {
              upsertSpdDocumentRows(conn, d);
            }
          }
          if (recoveredAdminCred) {
            conn
              .prepare(
                `INSERT OR IGNORE INTO admin_credentials (
                  id, admin_username, password_salt, password_hash, updated_at
                ) VALUES ('primary-admin', ?, ?, ?, ?)`
              )
              .run(
                String(recoveredAdminCred.admin_username || 'administrator'),
                recoveredAdminCred.password_salt,
                recoveredAdminCred.password_hash,
                recoveredAdminCred.updated_at || new Date().toISOString()
              );
          }
          conn.exec('COMMIT;');
          if (recoveredUsers.length > 0) {
            syncUsersBackupSnapshot(recoveredUsers, false);
          }
          console.log(
            `[DB] Synced ${recoveredUsers.length} existing user accounts from .data into ${DATA_DIR}.`
          );
        } catch (err) {
          try {
            conn.exec('ROLLBACK;');
          } catch {
            // ignore
          }
          throw err;
        }
      }
    } catch {
      // Jangan gagalkan startup bila sinkronisasi lintas direktori tidak tersedia
    }
  }
}

function findLatestValidSqliteBackup(): string | null {
  if (!fs.existsSync(BACKUPS_DIR)) return null;
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.sqlite'))
    .sort()
    .reverse();

  for (const file of files) {
    const candidate = path.join(BACKUPS_DIR, file);
    try {
      const testConn = openSqliteConnection(candidate);
      const ok = checkSqliteIntegrity(testConn);
      testConn.close();
      if (ok) return candidate;
    } catch {
      // Coba backup lebih lama
    }
  }
  return null;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  ensureDataDirectories();
  let conn = openSqliteConnection(SQLITE_FILE);

  if (!checkSqliteIntegrity(conn)) {
    conn.close();
    const quarantine = path.join(DATA_DIR, `spd-database.corrupt.${Date.now()}.sqlite`);
    if (fs.existsSync(SQLITE_FILE)) {
      fs.renameSync(SQLITE_FILE, quarantine);
    }
    const validBackup = findLatestValidSqliteBackup();
    if (validBackup) {
      fs.copyFileSync(validBackup, SQLITE_FILE);
      console.warn(`[DB] Recovered SQLite database from backup: ${validBackup}`);
    }
    conn = openSqliteConnection(SQLITE_FILE);
  }

  applySchemaMigrations(conn);
  migrateLegacyDataIfNeeded(conn);

  if (!checkSqliteIntegrity(conn)) {
    throw new Error('Verifikasi integritas database SQLite gagal setelah startup.');
  }

  dbInstance = conn;
  return dbInstance;
}

function rowToUser(row: Record<string, unknown>): UserAccountRecord {
  return normalizeUserRecord({
    id: String(row.id),
    username: String(row.username),
    fullName: String(row.full_name),
    bidang: String(row.bidang),
    googleEmail: row.google_email ? String(row.google_email) : undefined,
    passwordSalt: String(row.password_salt),
    passwordHash: String(row.password_hash),
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  });
}

function buildDocumentFromRows(
  docRow: Record<string, unknown>,
  pegawaiRows: Record<string, unknown>[],
  biayaByPegawaiId: Map<string, Record<string, unknown>>,
  kuitansiRow?: Record<string, unknown>
): SpdDocumentRecord {
  const payload = safeParseJson<Record<string, unknown>>(docRow.payload_json, {});
  const signature = safeParseJson<Record<string, unknown>>(
    kuitansiRow?.signature_json ?? docRow.signature_json,
    (payload.signature as Record<string, unknown>) || { mode: 'none' }
  );
  const statusRequest = safeParseJson<StatusRequestRecord>(
    docRow.status_request_json,
    (payload.statusRequest as StatusRequestRecord) || { state: 'none' }
  );
  const pengikut = safeParseJson<Array<Record<string, unknown>>>(
    kuitansiRow?.pengikut_json,
    Array.isArray(payload.pengikut) ? (payload.pengikut as Array<Record<string, unknown>>) : []
  );

  const pegawai =
    pegawaiRows.length > 0
      ? pegawaiRows.map((p) => {
          const pId = String(p.id);
          const bRow = biayaByPegawaiId.get(pId);
          return {
            id: pId,
            nama: String(p.nama || ''),
            nip: String(p.nip || ''),
            pangkatGol: String(p.pangkat_gol || ''),
            jabatan: String(p.jabatan || ''),
            tingkatBiaya: String(p.tingkat_biaya || ''),
            tanggalLahir: String(p.tanggal_lahir || ''),
            unitKerja: String(p.unit_kerja || ''),
            biaya: bRow
              ? {
                  uangHarian: Number(bRow.uang_harian) || 0,
                  ketUangHarian: String(bRow.ket_uang_harian || ''),
                  biayaTransportasi: Number(bRow.biaya_transportasi) || 0,
                  ketTransportasi: String(bRow.ket_transportasi || ''),
                  biayaPenginapan: Number(bRow.biaya_penginapan) || 0,
                  ketPenginapan: String(bRow.ket_penginapan || ''),
                  uangRepresentasi: Number(bRow.uang_representasi) || 0,
                  ketRepresentasi: String(bRow.ket_representasi || ''),
                  biayaTaksi: Number(bRow.biaya_taksi) || 0,
                  ketTaksi: String(bRow.ket_taksi || ''),
                  lainLain: Number(bRow.lain_lain) || 0,
                  ketLainLain: String(bRow.ket_lain_lain || ''),
                  dibayarSemula: Number(bRow.dibayar_semula) || 0,
                }
              : normalizeBiayaRecord({}),
          };
        })
      : Array.isArray(payload.pegawai)
      ? (payload.pegawai as Array<Record<string, unknown>>)
      : [];

  return normalizeServerDoc({
    ...payload,
    id: String(docRow.id),
    nomorSurat: String(docRow.nomor_surat || ''),
    bidangPembuat: String(docRow.bidang_pembuat || ''),
    ownerId: docRow.owner_id ? String(docRow.owner_id) : 'shared',
    ownerName: docRow.owner_name ? String(docRow.owner_name) : 'Pengguna SPD',
    createdByUserId: docRow.created_by_user_id ? String(docRow.created_by_user_id) : undefined,
    createdByUsername: docRow.created_by_username ? String(docRow.created_by_username) : undefined,
    docStatus: (String(docRow.doc_status || 'Aktif') === 'Tidak Aktif'
      ? 'Tidak Aktif'
      : 'Aktif') as LifecycleStatus,
    inactiveAt: docRow.inactive_at ? String(docRow.inactive_at) : null,
    showSptFooterSignature: Number(docRow.show_spt_footer_signature) === 1,
    tanggalMulai: String(docRow.tanggal_mulai || payload.tanggalMulai || ''),
    tanggalSelesai: String(docRow.tanggal_selesai || payload.tanggalSelesai || ''),
    tanggalSurat: String(docRow.tanggal_surat || payload.tanggalSurat || ''),
    dalamRangka: String(docRow.dalam_rangka || payload.dalamRangka || ''),
    tujuan: String(docRow.tujuan || payload.tujuan || ''),
    tahunAnggaran: String(
      kuitansiRow?.tahun_anggaran ?? docRow.tahun_anggaran ?? payload.tahunAnggaran ?? ''
    ),
    noKuitansi: String(kuitansiRow?.no_kuitansi ?? docRow.no_kuitansi ?? payload.noKuitansi ?? ''),
    sudahTerimaDari: String(
      kuitansiRow?.sudah_terima_dari ?? payload.sudahTerimaDari ?? 'Pejabat Pelaksana Teknis Kegiatan'
    ),
    subKegiatan: String(kuitansiRow?.sub_kegiatan ?? payload.subKegiatan ?? ''),
    kegiatan: String(kuitansiRow?.kegiatan ?? payload.kegiatan ?? ''),
    kodeRekening: String(kuitansiRow?.kode_rekening ?? payload.kodeRekening ?? ''),
    keteranganLain: String(kuitansiRow?.keterangan_lain ?? payload.keteranganLain ?? '-'),
    penerimaKuitansiIndex: Number(
      kuitansiRow?.penerima_kuitansi_index ?? payload.penerimaKuitansiIndex ?? 0
    ),
    pengikut,
    pegawai,
    signature,
    statusRequest,
    createdAt: String(docRow.created_at),
    updatedAt: String(docRow.updated_at),
  });
}

// =========================================================================
// QUERY & TRANSACTIONAL MUTATION API
// =========================================================================

export function listUsers(): UserAccountRecord[] {
  const conn = getDb();
  const rows = conn.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
  return rows.map(rowToUser);
}

export function countUsers(): number {
  const conn = getDb();
  const row = conn.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function getAdminCredential(): AdminCredentialRecord | null {
  const conn = getDb();
  const row = conn
    .prepare("SELECT * FROM admin_credentials WHERE id = 'primary-admin'")
    .get() as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    adminUsername: String(row.admin_username || 'administrator'),
    passwordSalt: String(row.password_salt || ''),
    passwordHash: String(row.password_hash || ''),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function saveAdminCredentialTx(
  salt: string,
  hash: string,
  auditLog?: AuditLogRecord
): AdminCredentialRecord {
  const updatedAt = new Date().toISOString();
  const saved = withTransaction((conn) => {
    conn
      .prepare(
        `INSERT INTO admin_credentials (
          id, admin_username, password_salt, password_hash, updated_at
        ) VALUES ('primary-admin', 'administrator', ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          password_salt = excluded.password_salt,
          password_hash = excluded.password_hash,
          updated_at = excluded.updated_at`
      )
      .run(salt, hash, updatedAt);

    if (auditLog) {
      insertAuditLogRow(conn, auditLog);
    }

    const row = conn
      .prepare("SELECT * FROM admin_credentials WHERE id = 'primary-admin'")
      .get() as Record<string, unknown>;
    return {
      id: String(row.id),
      adminUsername: String(row.admin_username || 'administrator'),
      passwordSalt: String(row.password_salt),
      passwordHash: String(row.password_hash),
      updatedAt: String(row.updated_at),
    };
  });

  writeJsonAtomic(AUTH_FILE, {
    salt: saved.passwordSalt,
    hash: saved.passwordHash,
    updatedAt: saved.updatedAt,
  });

  return saved;
}

export function findUserById(userId: string): UserAccountRecord | null {
  const conn = getDb();
  const row = conn.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return row ? rowToUser(row) : null;
}

export function findUserByUsername(username: string): UserAccountRecord | null {
  const conn = getDb();
  const row = conn
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(username.trim().toLowerCase());
  return row ? rowToUser(row) : null;
}

export function getSettings(): Record<string, unknown> {
  const conn = getDb();
  const row = conn
    .prepare("SELECT value_json FROM app_settings WHERE key = 'kop_settings'")
    .get() as { value_json?: string } | undefined;
  const parsed = safeParseJson<Record<string, unknown>>(row?.value_json, {});
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export function isPegawaiSeeded(): boolean {
  const conn = getDb();
  const row = conn
    .prepare("SELECT value_json FROM app_settings WHERE key = 'pegawai_seeded'")
    .get() as { value_json?: string } | undefined;
  return Boolean(safeParseJson<boolean>(row?.value_json, false));
}

export function updateSettingsTx(
  settings: Record<string, unknown>
): Record<string, unknown> {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  withTransaction((conn) => {
    saveSettingsRows(conn, merged);
  });
  return merged;
}

export function listPegawaiMaster(): PegawaiMasterRecord[] {
  const conn = getDb();
  const rows = conn.prepare('SELECT * FROM pegawai_master ORDER BY rowid ASC').all();
  return rows.map((r) => ({
    id: String(r.id),
    nama: String(r.nama),
    nip: String(r.nip || ''),
    pangkatGol: String(r.pangkat_gol || ''),
    jabatan: String(r.jabatan || ''),
    unitKerja: String(r.unit_kerja || ''),
  }));
}

export function replacePegawaiMasterTx(
  list: PegawaiMasterRecord[],
  seeded = true
): PegawaiMasterRecord[] {
  withTransaction((conn) => {
    conn.prepare('DELETE FROM pegawai_master').run();
    const stmt = conn.prepare(
      `INSERT INTO pegawai_master (id, nama, nip, pangkat_gol, jabatan, unit_kerja)
      VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const p of list) {
      stmt.run(
        p.id,
        p.nama,
        p.nip || '',
        p.pangkatGol || '',
        p.jabatan || '',
        p.unitKerja || ''
      );
    }
    conn
      .prepare(
        `INSERT INTO app_settings (key, value_json, updated_at) VALUES ('pegawai_seeded', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(seeded), new Date().toISOString());
  });
  return list;
}

export function listDocuments(): SpdDocumentRecord[] {
  const conn = getDb();
  const docRows = conn
    .prepare('SELECT * FROM spd_documents ORDER BY updated_at DESC, created_at DESC')
    .all();
  if (docRows.length === 0) return [];

  const pegawaiRows = conn
    .prepare('SELECT * FROM spd_pegawai ORDER BY document_id, sort_order ASC')
    .all();
  const biayaRows = conn.prepare('SELECT * FROM spd_rincian_biaya').all();
  const kuitansiRows = conn.prepare('SELECT * FROM spd_kuitansi_pendukung').all();

  const pegawaiByDoc = new Map<string, Record<string, unknown>[]>();
  for (const row of pegawaiRows) {
    const docId = String(row.document_id);
    const list = pegawaiByDoc.get(docId) || [];
    list.push(row);
    pegawaiByDoc.set(docId, list);
  }

  const biayaByDoc = new Map<string, Map<string, Record<string, unknown>>>();
  for (const row of biayaRows) {
    const docId = String(row.document_id);
    const map = biayaByDoc.get(docId) || new Map<string, Record<string, unknown>>();
    map.set(String(row.pegawai_id), row);
    biayaByDoc.set(docId, map);
  }

  const kuitansiByDoc = new Map<string, Record<string, unknown>>();
  for (const row of kuitansiRows) {
    kuitansiByDoc.set(String(row.document_id), row);
  }

  return docRows.map((docRow) => {
    const docId = String(docRow.id);
    return buildDocumentFromRows(
      docRow,
      pegawaiByDoc.get(docId) || [],
      biayaByDoc.get(docId) || new Map(),
      kuitansiByDoc.get(docId)
    );
  });
}

export function findDocumentById(docId: string): SpdDocumentRecord | null {
  const conn = getDb();
  const docRow = conn.prepare('SELECT * FROM spd_documents WHERE id = ?').get(docId);
  if (!docRow) return null;

  const pegawaiRows = conn
    .prepare('SELECT * FROM spd_pegawai WHERE document_id = ? ORDER BY sort_order ASC')
    .all(docId);
  const biayaRows = conn
    .prepare('SELECT * FROM spd_rincian_biaya WHERE document_id = ?')
    .all(docId);
  const kuitansiRow = conn
    .prepare('SELECT * FROM spd_kuitansi_pendukung WHERE document_id = ?')
    .get(docId);

  const biayaMap = new Map<string, Record<string, unknown>>();
  for (const b of biayaRows) {
    biayaMap.set(String(b.pegawai_id), b);
  }

  return buildDocumentFromRows(docRow, pegawaiRows, biayaMap, kuitansiRow);
}

export function upsertDocumentTx(
  doc: SpdDocumentRecord,
  auditLog?: AuditLogRecord,
  notification?: UserNotificationRecord
): SpdDocumentRecord {
  return withTransaction((conn) => {
    const saved = upsertSpdDocumentRows(conn, doc);
    if (auditLog) {
      insertAuditLogRow(conn, auditLog);
    }
    if (notification) {
      insertNotificationRow(conn, notification);
    }
    return saved;
  });
}

export function importDocumentsTx(
  docs: SpdDocumentRecord[],
  auditLog?: AuditLogRecord
): SpdDocumentRecord[] {
  return withTransaction((conn) => {
    const savedList = docs.map((d) => upsertSpdDocumentRows(conn, d));
    if (auditLog) {
      insertAuditLogRow(conn, auditLog);
    }
    return savedList;
  });
}

export function deleteDocumentCascadeTx(
  docId: string,
  auditLog: AuditLogRecord
): boolean {
  return withTransaction((conn) => {
    // Hapus seluruh komponen terkait secara eksplisit & terjamin dalam 1 transaksi atomik
    conn.prepare('DELETE FROM notifications WHERE document_id = ?').run(docId);
    conn.prepare('DELETE FROM spd_rincian_biaya WHERE document_id = ?').run(docId);
    conn.prepare('DELETE FROM spd_pegawai WHERE document_id = ?').run(docId);
    conn.prepare('DELETE FROM spd_kuitansi_pendukung WHERE document_id = ?').run(docId);
    const deleted = conn.prepare('DELETE FROM spd_documents WHERE id = ?').run(docId);

    if (Number(deleted.changes || 0) === 0) {
      return false;
    }

    insertAuditLogRow(conn, auditLog);
    return true;
  });
}

export function saveUserTx(
  user: UserAccountRecord,
  auditLog?: AuditLogRecord
): UserAccountRecord {
  const saved = withTransaction((conn) => {
    const row = upsertUserRow(conn, user);
    if (auditLog) {
      insertAuditLogRow(conn, auditLog);
    }
    return row;
  });
  syncUsersBackupSnapshot(listUsers(), false);
  return saved;
}

export function updateUserLastLoginTx(
  userId: string,
  lastLoginAt: string,
  auditLog: AuditLogRecord
): void {
  withTransaction((conn) => {
    conn
      .prepare('UPDATE users SET last_login_at = ? WHERE id = ?')
      .run(lastLoginAt, userId);
    insertAuditLogRow(conn, auditLog);
  });
}

export function deleteUserTx(userId: string, auditLog: AuditLogRecord): boolean {
  const removed = withTransaction((conn) => {
    const deleted = conn.prepare('DELETE FROM users WHERE id = ?').run(userId);
    if (Number(deleted.changes || 0) === 0) return false;
    insertAuditLogRow(conn, auditLog);
    return true;
  });
  if (removed) {
    const remaining = listUsers();
    syncUsersBackupSnapshot(remaining, remaining.length === 0);
  }
  return removed;
}

export function listAuditLogs(limit = 500): AuditLogRecord[] {
  const conn = getDb();
  const rows = conn
    .prepare('SELECT * FROM audit_logs ORDER BY acted_at DESC LIMIT ?')
    .all(limit);
  return rows.map((r) => ({
    id: String(r.id),
    documentId: String(r.document_id || ''),
    documentName: String(r.document_name || ''),
    nomorSurat: String(r.nomor_surat || '-'),
    bidang: r.bidang ? String(r.bidang) : undefined,
    action: String(r.action) as AuditLogRecord['action'],
    requestedBy: String(r.requested_by || ''),
    requestedAt: String(r.requested_at || ''),
    statusBefore: (String(r.status_before || 'Aktif') === 'Tidak Aktif'
      ? 'Tidak Aktif'
      : 'Aktif') as LifecycleStatus,
    statusAfter: (String(r.status_after || 'Aktif') === 'Tidak Aktif'
      ? 'Tidak Aktif'
      : 'Aktif') as LifecycleStatus,
    actorName: String(r.actor_name || ''),
    actorRole: (r.actor_role === 'ADMIN' || r.actor_role === 'USER'
      ? r.actor_role
      : 'SYSTEM') as 'USER' | 'ADMIN' | 'SYSTEM',
    actedAt: String(r.acted_at),
    note: r.note ? String(r.note) : undefined,
  }));
}

export function addAuditLogTx(log: AuditLogRecord): void {
  withTransaction((conn) => {
    insertAuditLogRow(conn, log);
  });
}

export function listNotifications(limit = 200): UserNotificationRecord[] {
  const conn = getDb();
  const rows = conn
    .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?')
    .all(limit);
  return rows.map((r) => ({
    id: String(r.id),
    targetUserId: String(r.target_user_id),
    bidang: r.bidang ? String(r.bidang) : undefined,
    documentId: String(r.document_id || ''),
    nomorSurat: String(r.nomor_surat || '-'),
    documentTitle: String(r.document_title || ''),
    type: String(r.type) as UserNotificationRecord['type'],
    message: String(r.message),
    adminName: String(r.admin_name || 'Administrator'),
    note: r.note ? String(r.note) : undefined,
    createdAt: String(r.created_at),
    read: Number(r.read) === 1,
  }));
}

export function markNotificationsReadTx(ids: string[]): number {
  if (ids.length === 0) return 0;
  return withTransaction((conn) => {
    const stmt = conn.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND read = 0');
    let count = 0;
    for (const id of ids) {
      const res = stmt.run(id);
      count += Number(res.changes || 0);
    }
    return count;
  });
}

// =========================================================================
// BACKUP BERKALA & VERIFIKASI INTEGRITAS PASCAPEMBARUAN
// =========================================================================

function pruneOldSqliteBackups(): void {
  try {
    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => f.endsWith('.sqlite'))
      .sort();
    while (files.length > MAX_SQLITE_BACKUPS) {
      const oldest = files.shift();
      if (oldest) {
        fs.unlinkSync(path.join(BACKUPS_DIR, oldest));
      }
    }
  } catch {
    // Abaikan jika gagal membersihkan backup lama
  }
}

export async function runDatabaseBackup(): Promise<void> {
  try {
    ensureDataDirectories();
    const conn = getDb();
    const stamp = new Date()
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 14);
    const destSqlite = path.join(BACKUPS_DIR, `spd-database-${stamp}.sqlite`);
    await sqliteBackup(conn, destSqlite);
    pruneOldSqliteBackups();

    const users = listUsers();
    if (users.length > 0) {
      syncUsersBackupSnapshot(users, false);
    }

    const snapshotPayload: LegacyJsonDatabase = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      documents: listDocuments(),
      users,
      settings: getSettings(),
      pegawaiDb: listPegawaiMaster(),
      pegawaiSeeded: isPegawaiSeeded(),
      auditLogs: listAuditLogs(500),
      notifications: listNotifications(200),
    };
    writeJsonAtomic(DB_BACKUP_FILE, snapshotPayload);
  } catch (err) {
    console.warn('[DB] Backup berkala gagal:', err);
  }
}

export function ensureDatabasePersistenceOnStartup(): void {
  const conn = getDb();
  const ok = checkSqliteIntegrity(conn);
  if (!ok) {
    throw new Error('Integritas database tidak valid.');
  }

  const users = listUsers();
  if (users.length > 0 && !fs.existsSync(USERS_BACKUP_FILE)) {
    syncUsersBackupSnapshot(users, false);
  }

  void runDatabaseBackup();

  if (!backupTimer) {
    backupTimer = setInterval(() => {
      void runDatabaseBackup();
    }, BACKUP_INTERVAL_MS);
    backupTimer.unref();
  }
}

export function exportLegacyDatabaseSnapshot() {
  const cred = getAdminCredential();
  return {
    documents: listDocuments(),
    users: listUsers(),
    settings: getSettings(),
    pegawaiDb: listPegawaiMaster(),
    pegawaiSeeded: isPegawaiSeeded(),
    auditLogs: listAuditLogs(500),
    notifications: listNotifications(200),
    adminCredential: cred
      ? {
          adminUsername: cred.adminUsername,
          passwordSalt: cred.passwordSalt,
          passwordHash: cred.passwordHash,
        }
      : null,
  };
}

