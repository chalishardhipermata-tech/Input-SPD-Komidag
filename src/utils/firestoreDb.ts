import {
  Timestamp,
  WriteBatch,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AuditActionType,
  AuthUser,
  BIDANG_PEMBUAT_OPTIONS,
  BidangDocSummary,
  BidangPembuatSpd,
  DatabaseBackupMeta,
  DocumentAuditLog,
  DocumentLifecycleStatus,
  DocumentStatusRequest,
  KopSettings,
  MigrationStatusInfo,
  Pegawai,
  PegawaiMaster,
  PengikutEntry,
  SignatureConfig,
  SpdDocument,
  UserNotificationItem,
} from '../types/spd';
import { auth, db } from '../firebase';
import { OperationType, handleFirestoreError } from './firestoreErrors';
import { DEFAULT_KOP_SETTINGS, generateId } from './storage';

const BATCH_OP_LIMIT = 400;

export function sanitizeFirestoreId(raw: unknown, prefix = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
  if (cleaned.length >= 1) return cleaned;
  return generateId(prefix).slice(0, 128);
}

export function normalizeBidangClient(raw: unknown): BidangPembuatSpd | '' {
  if (typeof raw !== 'string') return '';
  const canonicalize = (s: string) =>
    s.toLowerCase().replace(/[,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const target = canonicalize(raw);
  for (const option of BIDANG_PEMBUAT_OPTIONS) {
    if (canonicalize(option) === target) {
      return option;
    }
  }
  return '';
}

function clampStr(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
}

function toIsoString(value: unknown, fallback = new Date().toISOString()): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallback;
    }
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return fallback;
}

function sanitizeSignature(raw?: SignatureConfig | null): Record<string, unknown> {
  const mode =
    raw?.mode === 'image' || raw?.mode === 'qr' ? raw.mode : 'none';
  const result: Record<string, unknown> = { mode };
  if (typeof raw?.imageDataUrl === 'string' && raw.imageDataUrl) {
    result.imageDataUrl = clampStr(raw.imageDataUrl, 500000);
  }
  if (typeof raw?.signedBy === 'string' && raw.signedBy) {
    result.signedBy = clampStr(raw.signedBy, 120);
  }
  if (typeof raw?.signedAt === 'string' && raw.signedAt) {
    result.signedAt = clampStr(raw.signedAt, 64);
  }
  return result;
}

function sanitizeStatusRequest(
  raw?: DocumentStatusRequest | null
): Record<string, unknown> {
  const state =
    raw?.state === 'Menunggu Persetujuan Admin' ||
    raw?.state === 'Disetujui' ||
    raw?.state === 'Ditolak'
      ? raw.state
      : 'none';
  const result: Record<string, unknown> = { state };
  if (raw?.requestedStatus === 'Aktif' || raw?.requestedStatus === 'Tidak Aktif') {
    result.requestedStatus = raw.requestedStatus;
  }
  if (typeof raw?.requestedBy === 'string' && raw.requestedBy) {
    result.requestedBy = clampStr(raw.requestedBy, 120);
  }
  if (typeof raw?.requestedById === 'string' && raw.requestedById) {
    result.requestedById = clampStr(raw.requestedById, 128);
  }
  if (typeof raw?.requestedAt === 'string' && raw.requestedAt) {
    result.requestedAt = clampStr(raw.requestedAt, 64);
  }
  if (typeof raw?.requestReason === 'string' && raw.requestReason) {
    result.requestReason = clampStr(raw.requestReason, 500);
  }
  if (typeof raw?.reviewedBy === 'string' && raw.reviewedBy) {
    result.reviewedBy = clampStr(raw.reviewedBy, 120);
  }
  if (typeof raw?.reviewedAt === 'string' && raw.reviewedAt) {
    result.reviewedAt = clampStr(raw.reviewedAt, 64);
  }
  if (typeof raw?.rejectionNote === 'string' && raw.rejectionNote) {
    result.rejectionNote = clampStr(raw.rejectionNote, 500);
  }
  return result;
}

function sanitizePegawaiList(raw: unknown): Pegawai[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map((item, idx) => {
    const p = (item && typeof item === 'object' ? item : {}) as Partial<Pegawai>;
    const b = p.biaya || ({} as Record<string, unknown>);
    const clean: Pegawai = {
      id: sanitizeFirestoreId(p.id || `peg-${idx + 1}`, 'peg'),
      nama: clampStr(p.nama, 200),
      nip: clampStr(p.nip, 80),
      pangkatGol: clampStr(p.pangkatGol, 120),
      jabatan: clampStr(p.jabatan, 250),
      tingkatBiaya: clampStr(p.tingkatBiaya, 80),
      tanggalLahir: clampStr(p.tanggalLahir, 80),
      unitKerja: clampStr(p.unitKerja, 250),
      biaya: {
        uangHarian: Number((b as Record<string, unknown>).uangHarian) || 0,
        ketUangHarian: clampStr((b as Record<string, unknown>).ketUangHarian, 200),
        biayaTransportasi: Number((b as Record<string, unknown>).biayaTransportasi) || 0,
        ketTransportasi: clampStr((b as Record<string, unknown>).ketTransportasi, 200),
        biayaPenginapan: Number((b as Record<string, unknown>).biayaPenginapan) || 0,
        ketPenginapan: clampStr((b as Record<string, unknown>).ketPenginapan, 200),
        uangRepresentasi: Number((b as Record<string, unknown>).uangRepresentasi) || 0,
        ketRepresentasi: clampStr((b as Record<string, unknown>).ketRepresentasi, 200),
        biayaTaksi: Number((b as Record<string, unknown>).biayaTaksi) || 0,
        ketTaksi: clampStr((b as Record<string, unknown>).ketTaksi, 200),
        lainLain: Number((b as Record<string, unknown>).lainLain) || 0,
        ketLainLain: clampStr((b as Record<string, unknown>).ketLainLain, 200),
        dibayarSemula: Number((b as Record<string, unknown>).dibayarSemula) || 0,
      },
    };
    return clean;
  });
}

function sanitizePengikutList(raw: unknown): PengikutEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map((item) => {
    const entry = (item && typeof item === 'object' ? item : {}) as Partial<PengikutEntry>;
    return {
      nama: clampStr(entry.nama, 200),
      tanggalLahir: clampStr(entry.tanggalLahir, 80),
      keterangan: clampStr(entry.keterangan, 300),
    };
  });
}

export function buildSpdEditableFields(docData: SpdDocument): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    nomorSurat: clampStr(docData.nomorSurat, 200),
    lembarKe: clampStr(docData.lembarKe, 80),
    kodeNo: clampStr(docData.kodeNo, 80),
    dasar: clampStr(docData.dasar, 4000),
    jenisPerjalanan: clampStr(docData.jenisPerjalanan, 120),
    dalamRangka: clampStr(docData.dalamRangka, 4000),
    tujuan: clampStr(docData.tujuan, 1000),
    tempatBerangkat: clampStr(docData.tempatBerangkat, 300),
    tempatTujuanSingkat: clampStr(docData.tempatTujuanSingkat, 300),
    alatAngkutan: clampStr(docData.alatAngkutan, 200),
    tanggalMulai: clampStr(docData.tanggalMulai, 40),
    tanggalSelesai: clampStr(docData.tanggalSelesai, 40),
    tanggalSurat: clampStr(docData.tanggalSurat, 40),
    skpd: clampStr(docData.skpd, 300),
    kodeRekening: clampStr(docData.kodeRekening, 120),
    tahunAnggaran: clampStr(docData.tahunAnggaran, 20),
    noKuitansi: clampStr(docData.noKuitansi, 120),
    sudahTerimaDari: clampStr(docData.sudahTerimaDari, 300),
    subKegiatan: clampStr(docData.subKegiatan, 500),
    kegiatan: clampStr(docData.kegiatan, 500),
    keteranganLain: clampStr(docData.keteranganLain, 1000),
    penerimaKuitansiIndex: Math.min(
      50,
      Math.max(0, Number(docData.penerimaKuitansiIndex) || 0)
    ),
    pengikut: sanitizePengikutList(docData.pengikut),
    pegawai: sanitizePegawaiList(docData.pegawai),
    signature: sanitizeSignature(docData.signature),
    showSptFooterSignature: Boolean(docData.showSptFooterSignature),
    updatedAt: serverTimestamp(),
  };
  return payload;
}

export function buildSpdCreatePayload(
  docData: SpdDocument,
  docId: string
): Record<string, unknown> {
  const bidang = normalizeBidangClient(docData.bidangPembuat) || '';
  const payload: Record<string, unknown> = {
    id: docId,
    bidangPembuat: bidang,
    ...buildSpdEditableFields(docData),
    ownerId: clampStr(docData.ownerId || 'shared', 128) || 'shared',
    ownerName: clampStr(docData.ownerName || 'Pengguna SPD', 128) || 'Pengguna SPD',
    docStatus: docData.docStatus === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
    inactiveAt:
      typeof docData.inactiveAt === 'string' && docData.inactiveAt
        ? clampStr(docData.inactiveAt, 64)
        : null,
    statusRequest: sanitizeStatusRequest(docData.statusRequest),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof docData.createdByUserId === 'string' && docData.createdByUserId) {
    payload.createdByUserId = clampStr(docData.createdByUserId, 128);
  }
  if (typeof docData.createdByUsername === 'string' && docData.createdByUsername) {
    payload.createdByUsername = clampStr(docData.createdByUsername, 80);
  }
  return payload;
}

function mapFirestoreToSpdDocument(
  id: string,
  data: Record<string, unknown>
): SpdDocument {
  return {
    id,
    nomorSurat: String(data.nomorSurat || ''),
    bidangPembuat: String(data.bidangPembuat || ''),
    lembarKe: typeof data.lembarKe === 'string' ? data.lembarKe : '...............',
    kodeNo: typeof data.kodeNo === 'string' ? data.kodeNo : '...............',
    dasar: String(data.dasar || ''),
    jenisPerjalanan: String(data.jenisPerjalanan || ''),
    dalamRangka: String(data.dalamRangka || ''),
    tujuan: String(data.tujuan || ''),
    tempatBerangkat: typeof data.tempatBerangkat === 'string' ? data.tempatBerangkat : '',
    tempatTujuanSingkat:
      typeof data.tempatTujuanSingkat === 'string' ? data.tempatTujuanSingkat : '',
    alatAngkutan: typeof data.alatAngkutan === 'string' ? data.alatAngkutan : 'Bus',
    tanggalMulai: String(data.tanggalMulai || ''),
    tanggalSelesai: String(data.tanggalSelesai || ''),
    tanggalSurat: String(data.tanggalSurat || ''),
    skpd: typeof data.skpd === 'string' ? data.skpd : '',
    kodeRekening: typeof data.kodeRekening === 'string' ? data.kodeRekening : '',
    tahunAnggaran: typeof data.tahunAnggaran === 'string' ? data.tahunAnggaran : '',
    noKuitansi: typeof data.noKuitansi === 'string' ? data.noKuitansi : '',
    sudahTerimaDari: typeof data.sudahTerimaDari === 'string' ? data.sudahTerimaDari : '',
    subKegiatan: typeof data.subKegiatan === 'string' ? data.subKegiatan : '',
    kegiatan: typeof data.kegiatan === 'string' ? data.kegiatan : '',
    keteranganLain: typeof data.keteranganLain === 'string' ? data.keteranganLain : '-',
    penerimaKuitansiIndex: Number(data.penerimaKuitansiIndex) || 0,
    pengikut: Array.isArray(data.pengikut) ? (data.pengikut as PengikutEntry[]) : [],
    pegawai: Array.isArray(data.pegawai) ? (data.pegawai as Pegawai[]) : [],
    signature:
      data.signature && typeof data.signature === 'object'
        ? (data.signature as SignatureConfig)
        : { mode: 'none' },
    showSptFooterSignature: Boolean(data.showSptFooterSignature),
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : 'shared',
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : 'Pengguna SPD',
    createdByUserId:
      typeof data.createdByUserId === 'string' ? data.createdByUserId : undefined,
    createdByUsername:
      typeof data.createdByUsername === 'string' ? data.createdByUsername : undefined,
    docStatus: data.docStatus === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
    inactiveAt: typeof data.inactiveAt === 'string' ? data.inactiveAt : null,
    statusRequest:
      data.statusRequest && typeof data.statusRequest === 'object'
        ? (data.statusRequest as DocumentStatusRequest)
        : { state: 'none' },
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapFirestoreToUser(id: string, data: Record<string, unknown>): AuthUser {
  const bidang =
    normalizeBidangClient(data.bidang) || BIDANG_PEMBUAT_OPTIONS[0];
  return {
    id,
    username: String(data.username || '').toLowerCase(),
    fullName: String(data.fullName || ''),
    bidang,
    googleEmail:
      typeof data.googleEmail === 'string' && data.googleEmail.trim()
        ? data.googleEmail.trim().toLowerCase()
        : undefined,
    role: 'USER',
    isActive: data.isActive !== false,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : null,
  };
}

function mapFirestoreToSettings(data?: Record<string, unknown>): KopSettings {
  if (!data) return { ...DEFAULT_KOP_SETTINGS };
  return {
    ...DEFAULT_KOP_SETTINGS,
    pemerintah: clampStr(data.pemerintah, 200, DEFAULT_KOP_SETTINGS.pemerintah),
    dinasBaris1: clampStr(data.dinasBaris1, 200, DEFAULT_KOP_SETTINGS.dinasBaris1),
    dinasBaris2: clampStr(data.dinasBaris2, 200, DEFAULT_KOP_SETTINGS.dinasBaris2),
    alamat: clampStr(data.alamat, 300, DEFAULT_KOP_SETTINGS.alamat),
    teleponFaksimile: clampStr(
      data.teleponFaksimile,
      200,
      DEFAULT_KOP_SETTINGS.teleponFaksimile
    ),
    teleponFaksimileSppd: clampStr(
      data.teleponFaksimileSppd,
      200,
      DEFAULT_KOP_SETTINGS.teleponFaksimileSppd || ''
    ),
    lamanPosel: clampStr(data.lamanPosel, 200, DEFAULT_KOP_SETTINGS.lamanPosel),
    kota: clampStr(data.kota, 100, DEFAULT_KOP_SETTINGS.kota),
    kepalaJudulBaris1: clampStr(
      data.kepalaJudulBaris1,
      200,
      DEFAULT_KOP_SETTINGS.kepalaJudulBaris1
    ),
    kepalaJudulBaris2: clampStr(
      data.kepalaJudulBaris2,
      200,
      DEFAULT_KOP_SETTINGS.kepalaJudulBaris2
    ),
    kepalaJudulBaris3: clampStr(
      data.kepalaJudulBaris3,
      200,
      DEFAULT_KOP_SETTINGS.kepalaJudulBaris3
    ),
    namaPejabat: clampStr(data.namaPejabat, 200, DEFAULT_KOP_SETTINGS.namaPejabat),
    pangkatPejabat: clampStr(
      data.pangkatPejabat,
      200,
      DEFAULT_KOP_SETTINGS.pangkatPejabat
    ),
    nipPejabat: clampStr(data.nipPejabat, 120, DEFAULT_KOP_SETTINGS.nipPejabat),
    ppkJabatan: clampStr(
      data.ppkJabatan,
      200,
      DEFAULT_KOP_SETTINGS.ppkJabatan || ''
    ),
    namaPpk: clampStr(data.namaPpk, 200, DEFAULT_KOP_SETTINGS.namaPpk || ''),
    nipPpk: clampStr(data.nipPpk, 120, DEFAULT_KOP_SETTINGS.nipPpk || ''),
    namaKpa: clampStr(data.namaKpa, 200, DEFAULT_KOP_SETTINGS.namaKpa || ''),
    nipKpa: clampStr(data.nipKpa, 120, DEFAULT_KOP_SETTINGS.nipKpa || ''),
    namaPptk: clampStr(data.namaPptk, 200, DEFAULT_KOP_SETTINGS.namaPptk || ''),
    nipPptk: clampStr(data.nipPptk, 120, DEFAULT_KOP_SETTINGS.nipPptk || ''),
    skpdDefault: clampStr(
      data.skpdDefault,
      250,
      DEFAULT_KOP_SETTINGS.skpdDefault || ''
    ),
    kodeRekeningDefault: clampStr(
      data.kodeRekeningDefault,
      120,
      DEFAULT_KOP_SETTINGS.kodeRekeningDefault || ''
    ),
    subKegiatanDefault: clampStr(
      data.subKegiatanDefault,
      300,
      DEFAULT_KOP_SETTINGS.subKegiatanDefault || ''
    ),
    kegiatanDefault: clampStr(
      data.kegiatanDefault,
      300,
      DEFAULT_KOP_SETTINGS.kegiatanDefault || ''
    ),
    logoUrl: clampStr(data.logoUrl, 300000, DEFAULT_KOP_SETTINGS.logoUrl),
    defaultSignature:
      data.defaultSignature && typeof data.defaultSignature === 'object'
        ? (data.defaultSignature as SignatureConfig)
        : undefined,
  };
}

function buildKopSettingsPayload(settings: KopSettings): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    key: 'kop_settings',
    pemerintah: clampStr(settings.pemerintah, 200),
    dinasBaris1: clampStr(settings.dinasBaris1, 200),
    dinasBaris2: clampStr(settings.dinasBaris2, 200),
    alamat: clampStr(settings.alamat, 300),
    teleponFaksimile: clampStr(settings.teleponFaksimile, 200),
    teleponFaksimileSppd: clampStr(settings.teleponFaksimileSppd, 200),
    lamanPosel: clampStr(settings.lamanPosel, 200),
    kota: clampStr(settings.kota, 100),
    kepalaJudulBaris1: clampStr(settings.kepalaJudulBaris1, 200),
    kepalaJudulBaris2: clampStr(settings.kepalaJudulBaris2, 200),
    kepalaJudulBaris3: clampStr(settings.kepalaJudulBaris3, 200),
    namaPejabat: clampStr(settings.namaPejabat, 200),
    pangkatPejabat: clampStr(settings.pangkatPejabat, 200),
    nipPejabat: clampStr(settings.nipPejabat, 120),
    ppkJabatan: clampStr(settings.ppkJabatan, 200),
    namaPpk: clampStr(settings.namaPpk, 200),
    nipPpk: clampStr(settings.nipPpk, 120),
    namaKpa: clampStr(settings.namaKpa, 200),
    nipKpa: clampStr(settings.nipKpa, 120),
    namaPptk: clampStr(settings.namaPptk, 200),
    nipPptk: clampStr(settings.nipPptk, 120),
    skpdDefault: clampStr(settings.skpdDefault, 250),
    kodeRekeningDefault: clampStr(settings.kodeRekeningDefault, 120),
    subKegiatanDefault: clampStr(settings.subKegiatanDefault, 300),
    kegiatanDefault: clampStr(settings.kegiatanDefault, 300),
    logoUrl: clampStr(settings.logoUrl, 300000),
    updatedAt: serverTimestamp(),
  };
  if (settings.defaultSignature) {
    payload.defaultSignature = sanitizeSignature(settings.defaultSignature);
  }
  return payload;
}

export function buildBidangSummaryClient(documents: SpdDocument[]): BidangDocSummary[] {
  const summary: BidangDocSummary[] = BIDANG_PEMBUAT_OPTIONS.map((bidang) => {
    const matching = documents.filter(
      (d) => normalizeBidangClient(d.bidangPembuat) === bidang
    );
    return {
      bidang,
      total: matching.length,
      aktif: matching.filter((d) => (d.docStatus || 'Aktif') === 'Aktif').length,
      tidakAktif: matching.filter((d) => d.docStatus === 'Tidak Aktif').length,
      pending: matching.filter(
        (d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin'
      ).length,
    };
  });

  const unassigned = documents.filter((d) => !normalizeBidangClient(d.bidangPembuat));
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

export async function appendAuditLogFirestore(entry: {
  documentId: string;
  documentName: string;
  nomorSurat: string;
  bidang?: string;
  action: AuditActionType;
  requestedBy: string;
  requestedAt?: string;
  statusBefore: DocumentLifecycleStatus;
  statusAfter: DocumentLifecycleStatus;
  actorName: string;
  actorRole: 'USER' | 'ADMIN' | 'SYSTEM';
  note?: string;
}): Promise<void> {
  if (!auth.currentUser) return;
  const logId = sanitizeFirestoreId(generateId('log'), 'log');
  const path = `audit_logs/${logId}`;
  try {
    const nowIso = new Date().toISOString();
    const payload: Record<string, unknown> = {
      id: logId,
      documentId: clampStr(entry.documentId || 'system', 128) || 'system',
      documentName: clampStr(entry.documentName, 300),
      nomorSurat: clampStr(entry.nomorSurat || '-', 200),
      action: clampStr(entry.action || 'UBAH_DOKUMEN', 64) || 'UBAH_DOKUMEN',
      requestedBy: clampStr(entry.requestedBy || 'Sistem', 120) || 'Sistem',
      requestedAt: clampStr(entry.requestedAt || nowIso, 64) || nowIso,
      statusBefore: entry.statusBefore,
      statusAfter: entry.statusAfter,
      actorName: clampStr(entry.actorName || 'Sistem', 120) || 'Sistem',
      actorRole: entry.actorRole,
      actedAt: serverTimestamp(),
    };
    if (entry.bidang) {
      payload.bidang = clampStr(entry.bidang, 120);
    }
    if (entry.note) {
      payload.note = clampStr(entry.note, 1000);
    }
    await setDoc(doc(db, 'audit_logs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveGoogleAccessForCurrentUser(): Promise<AuthUser | null> {
  const fbUser = auth.currentUser;
  const email = fbUser?.email?.trim().toLowerCase();
  if (!fbUser || !fbUser.emailVerified || !email) return null;

  const path = `google_access/${email}`;
  try {
    const snap = await getDoc(doc(db, 'google_access', email));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (data.isActive !== true) return null;
    const bidang = normalizeBidangClient(data.bidang);
    if (!bidang) return null;
    return {
      id: String(data.userId || fbUser.uid),
      username: String(data.username || email.split('@')[0]),
      fullName: String(data.fullName || fbUser.displayName || email),
      bidang,
      googleEmail: email,
      role: 'USER',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: toIsoString(data.updatedAt),
      lastLoginAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeSpdDocuments(
  scope: { role: 'ADMIN' } | { role: 'USER'; bidang: string },
  onData: (docs: SpdDocument[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const colPath = 'spd_documents';
  const q =
    scope.role === 'ADMIN'
      ? query(collection(db, colPath), orderBy('updatedAt', 'desc'), limit(300))
      : query(
          collection(db, colPath),
          where('bidangPembuat', '==', scope.bidang),
          limit(250)
        );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapFirestoreToSpdDocument(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export function subscribeNotifications(
  scope: { role: 'ADMIN' } | { role: 'USER'; bidang: string },
  onData: (items: UserNotificationItem[]) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const colPath = 'notifications';
  const q =
    scope.role === 'ADMIN'
      ? query(collection(db, colPath), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, colPath),
          where('bidang', '==', scope.bidang),
          limit(100)
        );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: UserNotificationItem[] = snapshot.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            targetUserId: String(data.targetUserId || ''),
            bidang: typeof data.bidang === 'string' ? data.bidang : undefined,
            documentId: String(data.documentId || ''),
            nomorSurat: String(data.nomorSurat || '-'),
            documentTitle: String(data.documentTitle || ''),
            type: (data.type as UserNotificationItem['type']) || 'approved',
            message: String(data.message || ''),
            adminName: String(data.adminName || 'Administrator'),
            note: typeof data.note === 'string' ? data.note : undefined,
            createdAt: toIsoString(data.createdAt),
            read: Boolean(data.read),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export function subscribeKopSettings(
  onData: (settings: KopSettings) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const docPath = 'app_settings/kop_settings';
  return onSnapshot(
    doc(db, 'app_settings', 'kop_settings'),
    (snap) => {
      if (snap.exists()) {
        onData(mapFirestoreToSettings(snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export function subscribePegawaiMaster(
  onData: (list: PegawaiMaster[]) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const colPath = 'pegawai_master';
  return onSnapshot(
    query(collection(db, colPath), limit(500)),
    (snapshot) => {
      const list: PegawaiMaster[] = snapshot.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            nama: String(data.nama || ''),
            nip: String(data.nip || ''),
            pangkatGol: String(data.pangkatGol || ''),
            jabatan: String(data.jabatan || ''),
            unitKerja: typeof data.unitKerja === 'string' ? data.unitKerja : '',
          };
        })
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export function subscribeAdminUsers(onData: (users: AuthUser[]) => void): () => void {
  if (!auth.currentUser) return () => {};
  const colPath = 'users';
  return onSnapshot(
    query(collection(db, colPath), limit(200)),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapFirestoreToUser(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.bidang.localeCompare(b.bidang) || a.username.localeCompare(b.username));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export function subscribeAuditLogs(
  onData: (logs: DocumentAuditLog[]) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const colPath = 'audit_logs';
  return onSnapshot(
    query(collection(db, colPath), orderBy('actedAt', 'desc'), limit(250)),
    (snapshot) => {
      const logs: DocumentAuditLog[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          documentId: String(data.documentId || ''),
          documentName: String(data.documentName || ''),
          nomorSurat: String(data.nomorSurat || '-'),
          bidang: typeof data.bidang === 'string' ? data.bidang : undefined,
          action: (String(data.action || 'UBAH_DOKUMEN') as AuditActionType),
          requestedBy: String(data.requestedBy || ''),
          requestedAt: String(data.requestedAt || ''),
          statusBefore:
            data.statusBefore === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          statusAfter:
            data.statusAfter === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          actorName: String(data.actorName || ''),
          actorRole:
            data.actorRole === 'ADMIN' || data.actorRole === 'USER'
              ? data.actorRole
              : 'SYSTEM',
          actedAt: toIsoString(data.actedAt),
          note: typeof data.note === 'string' ? data.note : undefined,
        };
      });
      onData(logs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export function subscribeDatabaseBackups(
  onData: (backups: DatabaseBackupMeta[]) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const colPath = 'backups';
  return onSnapshot(
    query(collection(db, colPath), orderBy('createdAt', 'desc'), limit(25)),
    (snapshot) => {
      const list: DatabaseBackupMeta[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          createdBy: String(data.createdBy || 'Administrator'),
          totalDocuments: Number(data.totalDocuments) || 0,
          totalUsers: Number(data.totalUsers) || 0,
          totalPegawai: Number(data.totalPegawai) || 0,
          note: typeof data.note === 'string' ? data.note : undefined,
          createdAt: toIsoString(data.createdAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        console.error(wrapped);
      }
    }
  );
}

export async function saveSpdDocumentInFirestore(
  docData: SpdDocument,
  actor: { role: 'ADMIN' | 'USER'; actorName: string; bidang?: string | null }
): Promise<SpdDocument> {
  const docId = sanitizeFirestoreId(docData.id, 'spd');
  const docRef = doc(db, 'spd_documents', docId);
  const path = `spd_documents/${docId}`;

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      const assignedBidang =
        actor.role === 'ADMIN'
          ? normalizeBidangClient(docData.bidangPembuat) ||
            clampStr(docData.bidangPembuat, 120)
          : normalizeBidangClient(actor.bidang) || normalizeBidangClient(docData.bidangPembuat);

      const createPayload = buildSpdCreatePayload(
        {
          ...docData,
          id: docId,
          bidangPembuat: assignedBidang,
          docStatus: 'Aktif',
          inactiveAt: null,
          statusRequest: { state: 'none' },
        },
        docId
      );

      await setDoc(docRef, createPayload);
      await appendAuditLogFirestore({
        documentId: docId,
        documentName: docData.dalamRangka || docData.nomorSurat || 'Dokumen SPD',
        nomorSurat: docData.nomorSurat || '-',
        bidang: assignedBidang || '-',
        action: 'TAMBAH_DOKUMEN',
        requestedBy: actor.actorName,
        statusBefore: 'Aktif',
        statusAfter: 'Aktif',
        actorName: actor.actorName,
        actorRole: actor.role,
        note: `${actor.role === 'ADMIN' ? 'Admin' : 'Pengguna'} menambahkan dokumen SPD baru ke Firebase (${assignedBidang || '-'}).`,
      });
    } else {
      const editable = buildSpdEditableFields(docData);
      if (actor.role === 'ADMIN') {
        const nextBidang =
          normalizeBidangClient(docData.bidangPembuat) ||
          String(existingSnap.data().bidangPembuat || '');
        if (nextBidang) {
          editable.bidangPembuat = nextBidang;
        }
      }
      await updateDoc(docRef, editable);
      const existingStatus: DocumentLifecycleStatus =
        existingSnap.data().docStatus === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif';
      await appendAuditLogFirestore({
        documentId: docId,
        documentName: docData.dalamRangka || docData.nomorSurat || 'Dokumen SPD',
        nomorSurat: docData.nomorSurat || '-',
        bidang: String(editable.bidangPembuat || existingSnap.data().bidangPembuat || '-'),
        action: actor.role === 'ADMIN' ? 'EDIT_ADMIN' : 'UBAH_DOKUMEN',
        requestedBy: actor.actorName,
        statusBefore: existingStatus,
        statusAfter: existingStatus,
        actorName: actor.actorName,
        actorRole: actor.role,
        note:
          actor.role === 'ADMIN'
            ? 'Admin memperbarui dokumen langsung di Firebase Firestore.'
            : `Pengguna bidang ${actor.bidang || '-'} memperbarui dokumen SPD di Firebase Firestore.`,
      });
    }

    const updatedSnap = await getDoc(docRef);
    return mapFirestoreToSpdDocument(
      docId,
      (updatedSnap.data() || docData) as Record<string, unknown>
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function requestInactiveInFirestore(
  docId: string,
  requestedBy: string,
  reason: string,
  actor: { actorId: string; role: 'ADMIN' | 'USER'; bidang?: string | null }
): Promise<SpdDocument> {
  const cleanId = sanitizeFirestoreId(docId, 'spd');
  const docRef = doc(db, 'spd_documents', cleanId);
  const path = `spd_documents/${cleanId}`;

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      throw new Error('Dokumen tidak ditemukan di Firebase.');
    }
    const current = mapFirestoreToSpdDocument(
      cleanId,
      snap.data() as Record<string, unknown>
    );
    if (current.docStatus === 'Tidak Aktif') {
      throw new Error('Dokumen ini sudah berstatus Tidak Aktif.');
    }
    if (current.statusRequest?.state === 'Menunggu Persetujuan Admin') {
      throw new Error('Pengajuan perubahan status sudah dikirim.');
    }

    const nowIso = new Date().toISOString();
    const nextRequest: DocumentStatusRequest = {
      state: 'Menunggu Persetujuan Admin',
      requestedStatus: 'Tidak Aktif',
      requestedBy: clampStr(requestedBy, 120) || 'Pengguna',
      requestedById: clampStr(actor.actorId, 128) || 'user',
      requestedAt: nowIso,
      requestReason: clampStr(reason, 500),
    };

    await updateDoc(docRef, {
      statusRequest: sanitizeStatusRequest(nextRequest),
      updatedAt: serverTimestamp(),
    });

    await appendAuditLogFirestore({
      documentId: cleanId,
      documentName: current.dalamRangka || current.nomorSurat || 'Dokumen SPD',
      nomorSurat: current.nomorSurat || '-',
      bidang: current.bidangPembuat || actor.bidang || '-',
      action: 'PENGAJUAN_NONAKTIF',
      requestedBy: nextRequest.requestedBy || requestedBy,
      requestedAt: nowIso,
      statusBefore: 'Aktif',
      statusAfter: 'Aktif',
      actorName: nextRequest.requestedBy || requestedBy,
      actorRole: actor.role,
      note: reason || 'Mengajukan perubahan status dokumen menjadi Tidak Aktif.',
    });

    const refreshed = await getDoc(docRef);
    return mapFirestoreToSpdDocument(
      cleanId,
      refreshed.data() as Record<string, unknown>
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminApproveOrRejectInactiveInFirestore(
  docId: string,
  decision: 'approve' | 'reject',
  adminName: string,
  noteOrReason: string
): Promise<SpdDocument> {
  const cleanId = sanitizeFirestoreId(docId, 'spd');
  const docRef = doc(db, 'spd_documents', cleanId);
  const path = `spd_documents/${cleanId}`;

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) throw new Error('Dokumen tidak ditemukan.');
    const current = mapFirestoreToSpdDocument(
      cleanId,
      snap.data() as Record<string, unknown>
    );
    const nowIso = new Date().toISOString();
    const nextStatus: DocumentLifecycleStatus =
      decision === 'approve' ? 'Tidak Aktif' : 'Aktif';

    const nextStatusRequest: DocumentStatusRequest = {
      ...current.statusRequest,
      state: decision === 'approve' ? 'Disetujui' : 'Ditolak',
      reviewedBy: clampStr(adminName, 120) || 'Administrator',
      reviewedAt: nowIso,
      rejectionNote: noteOrReason ? clampStr(noteOrReason, 500) : undefined,
    };

    await updateDoc(docRef, {
      docStatus: nextStatus,
      inactiveAt: decision === 'approve' ? nowIso : null,
      statusRequest: sanitizeStatusRequest(nextStatusRequest),
      updatedAt: serverTimestamp(),
    });

    const safeAdminName = clampStr(adminName || 'Administrator', 120) || 'Administrator';
    const notifId = sanitizeFirestoreId(generateId('notif'), 'notif');
    const notifPayload: Record<string, unknown> = {
      id: notifId,
      targetUserId:
        clampStr(
          current.statusRequest?.requestedById || current.ownerId || 'shared',
          128
        ) || 'shared',
      bidang: clampStr(current.bidangPembuat || 'Sekretariat', 120) || 'Sekretariat',
      documentId: cleanId,
      nomorSurat: clampStr(current.nomorSurat || '-', 200),
      documentTitle: clampStr(current.dalamRangka || 'Dokumen SPD', 300),
      type: decision === 'approve' ? 'approved' : 'rejected',
      message:
        clampStr(
          decision === 'approve'
            ? `Pengajuan penonaktifan dokumen ${current.nomorSurat || ''} disetujui oleh ${safeAdminName}.`
            : `Pengajuan penonaktifan dokumen ${current.nomorSurat || ''} ditolak oleh ${safeAdminName}. Dokumen tetap berstatus Aktif.`,
          500
        ) || 'Pembaruan status dokumen SPD.',
      adminName: safeAdminName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      read: false,
    };
    if (noteOrReason) {
      notifPayload.note = clampStr(noteOrReason, 500);
    }
    await setDoc(doc(db, 'notifications', notifId), notifPayload);

    await appendAuditLogFirestore({
      documentId: cleanId,
      documentName: current.dalamRangka || current.nomorSurat || 'Dokumen SPD',
      nomorSurat: current.nomorSurat || '-',
      bidang: current.bidangPembuat || '-',
      action:
        decision === 'approve' ? 'DISETUJUI_NONAKTIF' : 'DITOLAK_NONAKTIF',
      requestedBy:
        current.statusRequest?.requestedBy || current.ownerName || 'Pengguna',
      requestedAt: current.statusRequest?.requestedAt || nowIso,
      statusBefore: current.docStatus || 'Aktif',
      statusAfter: nextStatus,
      actorName: adminName,
      actorRole: 'ADMIN',
      note:
        noteOrReason ||
        (decision === 'approve'
          ? 'Disetujui Admin menjadi Tidak Aktif.'
          : 'Ditolak Admin.'),
    });

    const refreshed = await getDoc(docRef);
    return mapFirestoreToSpdDocument(
      cleanId,
      refreshed.data() as Record<string, unknown>
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminToggleDocStatusInFirestore(
  docId: string,
  nextStatus: DocumentLifecycleStatus,
  adminName: string,
  note = ''
): Promise<SpdDocument> {
  const cleanId = sanitizeFirestoreId(docId, 'spd');
  const docRef = doc(db, 'spd_documents', cleanId);
  const path = `spd_documents/${cleanId}`;

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) throw new Error('Dokumen tidak ditemukan.');
    const current = mapFirestoreToSpdDocument(
      cleanId,
      snap.data() as Record<string, unknown>
    );
    const nowIso = new Date().toISOString();
    const statusBefore: DocumentLifecycleStatus = current.docStatus || 'Aktif';

    const nextStatusRequest: DocumentStatusRequest =
      nextStatus === 'Aktif'
        ? {
            state: 'none',
            reviewedBy: clampStr(adminName, 120),
            reviewedAt: nowIso,
          }
        : {
            state: 'Disetujui',
            requestedStatus: 'Tidak Aktif',
            requestedBy: clampStr(adminName, 120),
            requestedAt: nowIso,
            reviewedBy: clampStr(adminName, 120),
            reviewedAt: nowIso,
            rejectionNote: note ? clampStr(note, 500) : undefined,
          };

    await updateDoc(docRef, {
      docStatus: nextStatus,
      inactiveAt: nextStatus === 'Tidak Aktif' ? nowIso : null,
      statusRequest: sanitizeStatusRequest(nextStatusRequest),
      updatedAt: serverTimestamp(),
    });

    if (nextStatus === 'Aktif' && statusBefore === 'Tidak Aktif') {
      const safeAdminName = clampStr(adminName || 'Administrator', 120) || 'Administrator';
      const notifId = sanitizeFirestoreId(generateId('notif'), 'notif');
      const notifPayload: Record<string, unknown> = {
        id: notifId,
        targetUserId: clampStr(current.ownerId || 'shared', 128) || 'shared',
        bidang: clampStr(current.bidangPembuat || 'Sekretariat', 120) || 'Sekretariat',
        documentId: cleanId,
        nomorSurat: clampStr(current.nomorSurat || '-', 200),
        documentTitle: clampStr(current.dalamRangka || 'Dokumen SPD', 300),
        type: 'reactivated',
        message:
          clampStr(
            `Dokumen ${current.nomorSurat || ''} diaktifkan kembali oleh ${safeAdminName}.`,
            500
          ) || 'Dokumen SPD diaktifkan kembali.',
        adminName: safeAdminName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        read: false,
      };
      if (note) notifPayload.note = clampStr(note, 500);
      await setDoc(doc(db, 'notifications', notifId), notifPayload);
    }

    await appendAuditLogFirestore({
      documentId: cleanId,
      documentName: current.dalamRangka || current.nomorSurat || 'Dokumen SPD',
      nomorSurat: current.nomorSurat || '-',
      bidang: current.bidangPembuat || '-',
      action:
        nextStatus === 'Aktif' ? 'AKTIFKAN_KEMBALI' : 'NONAKTIF_ADMIN',
      requestedBy: adminName,
      requestedAt: nowIso,
      statusBefore,
      statusAfter: nextStatus,
      actorName: adminName,
      actorRole: 'ADMIN',
      note:
        note ||
        (nextStatus === 'Aktif'
          ? 'Admin mengaktifkan kembali dokumen.'
          : 'Admin menonaktifkan dokumen.'),
    });

    const refreshed = await getDoc(docRef);
    return mapFirestoreToSpdDocument(
      cleanId,
      refreshed.data() as Record<string, unknown>
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteSpdInFirestore(
  docId: string,
  adminName: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(docId, 'spd');
  const docRef = doc(db, 'spd_documents', cleanId);
  const path = `spd_documents/${cleanId}`;

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    const current = mapFirestoreToSpdDocument(
      cleanId,
      snap.data() as Record<string, unknown>
    );

    const relatedNotifs = await getDocs(
      query(collection(db, 'notifications'), where('documentId', '==', cleanId), limit(100))
    );
    const batch = writeBatch(db);
    relatedNotifs.docs.forEach((n) => batch.delete(n.ref));
    batch.delete(docRef);
    await batch.commit();

    await appendAuditLogFirestore({
      documentId: cleanId,
      documentName: current.dalamRangka || current.nomorSurat || 'Dokumen SPD',
      nomorSurat: current.nomorSurat || '-',
      bidang: current.bidangPembuat || '-',
      action: 'HAPUS_ADMIN',
      requestedBy: adminName,
      statusBefore: current.docStatus || 'Aktif',
      statusAfter: current.docStatus || 'Aktif',
      actorName: adminName,
      actorRole: 'ADMIN',
      note: 'Admin menghapus dokumen beserta seluruh komponen & notifikasi terkait secara permanen dari Firebase Firestore.',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminImportSpdInFirestore(
  docs: SpdDocument[],
  defaultBidang: string | undefined,
  adminName: string
): Promise<{ importedCount: number; skippedDuplicates: number }> {
  const path = 'spd_documents';
  try {
    const existingSnap = await getDocs(query(collection(db, path), limit(500)));
    const existingDocs = existingSnap.docs.map((d) =>
      mapFirestoreToSpdDocument(d.id, d.data() as Record<string, unknown>)
    );
    const buildDedupKey = (d: SpdDocument): string =>
      [
        String(d.nomorSurat || '').trim().toLowerCase(),
        String(d.dalamRangka || '').trim().toLowerCase(),
        String(d.tujuan || '').trim().toLowerCase(),
        String(d.tanggalMulai || '').trim(),
        String(d.tanggalSelesai || '').trim(),
      ].join('||');

    const existingIds = new Set(existingDocs.map((d) => d.id));
    const existingKeys = new Set(existingDocs.map(buildDedupKey));
    const toInsert: Array<{ id: string; data: Record<string, unknown> }> = [];
    let skippedDuplicates = 0;

    for (const item of docs) {
      const dedupKey = buildDedupKey(item);
      if ((item.id && existingIds.has(item.id)) || existingKeys.has(dedupKey)) {
        skippedDuplicates++;
        continue;
      }
      const id = sanitizeFirestoreId(
        item.id && !existingIds.has(item.id) ? item.id : generateId('spd'),
        'spd'
      );
      existingIds.add(id);
      existingKeys.add(dedupKey);
      const resolvedBidang =
        normalizeBidangClient(item.bidangPembuat) ||
        normalizeBidangClient(defaultBidang) ||
        '';
      toInsert.push({
        id,
        data: buildSpdCreatePayload(
          {
            ...item,
            id,
            bidangPembuat: resolvedBidang,
            ownerId: item.ownerId || 'shared',
            ownerName: item.ownerName || adminName,
            docStatus: 'Aktif',
            inactiveAt: null,
            statusRequest: { state: 'none' },
          },
          id
        ),
      });
    }

    const SPD_BATCH_CHUNK = 25;
    for (let i = 0; i < toInsert.length; i += SPD_BATCH_CHUNK) {
      const batch = writeBatch(db);
      for (const entry of toInsert.slice(i, i + SPD_BATCH_CHUNK)) {
        batch.set(doc(db, 'spd_documents', entry.id), entry.data);
      }
      await batch.commit();
    }

    if (toInsert.length > 0) {
      await appendAuditLogFirestore({
        documentId: toInsert[0].id,
        documentName: `Impor ${toInsert.length} Dokumen Excel`,
        nomorSurat: String(toInsert[0].data.nomorSurat || '-'),
        bidang: String(toInsert[0].data.bidangPembuat || defaultBidang || 'Seluruh Bidang'),
        action: 'IMPOR_EXCEL_ADMIN',
        requestedBy: adminName,
        statusBefore: 'Aktif',
        statusAfter: 'Aktif',
        actorName: adminName,
        actorRole: 'ADMIN',
        note: `Admin mengimpor ${toInsert.length} dokumen ke Firebase Firestore (${skippedDuplicates} duplikat dilewati).`,
      });
    }

    return { importedCount: toInsert.length, skippedDuplicates };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markNotificationsReadInFirestore(
  ids: string[]
): Promise<void> {
  if (!auth.currentUser || ids.length === 0) return;
  const path = 'notifications';
  try {
    for (let i = 0; i < ids.length; i += BATCH_OP_LIMIT) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + BATCH_OP_LIMIT)) {
        batch.update(doc(db, 'notifications', id), {
          read: true,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveKopSettingsInFirestore(
  settings: KopSettings
): Promise<KopSettings> {
  const path = 'app_settings/kop_settings';
  try {
    const ref = doc(db, 'app_settings', 'kop_settings');
    await setDoc(ref, buildKopSettingsPayload(settings));
    return settings;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSppdPejabatInFirestore(
  settings: KopSettings
): Promise<KopSettings> {
  const path = 'app_settings/kop_settings';
  try {
    const ref = doc(db, 'app_settings', 'kop_settings');
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, buildKopSettingsPayload(settings));
      return settings;
    }
    await updateDoc(ref, {
      ppkJabatan: clampStr(settings.ppkJabatan, 200),
      namaPpk: clampStr(settings.namaPpk, 200),
      nipPpk: clampStr(settings.nipPpk, 120),
      namaKpa: clampStr(settings.namaKpa, 200),
      nipKpa: clampStr(settings.nipKpa, 120),
      namaPptk: clampStr(settings.namaPptk, 200),
      nipPptk: clampStr(settings.nipPptk, 120),
      namaPejabat: clampStr(settings.namaPejabat, 200),
      pangkatPejabat: clampStr(settings.pangkatPejabat, 200),
      nipPejabat: clampStr(settings.nipPejabat, 120),
      updatedAt: serverTimestamp(),
    });
    return settings;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function replacePegawaiMasterInFirestore(
  list: PegawaiMaster[],
  seeded = true
): Promise<PegawaiMaster[]> {
  const path = 'pegawai_master';
  try {
    const existingSnap = await getDocs(query(collection(db, path), limit(500)));
    const nextIds = new Set<string>();
    const normalized: PegawaiMaster[] = list
      .filter((p) => (p.nama || '').trim())
      .slice(0, 500)
      .map((p) => {
        const id = sanitizeFirestoreId(p.id, 'ref');
        nextIds.add(id);
        return {
          id,
          nama: clampStr(p.nama.trim(), 200),
          nip: clampStr((p.nip || '').trim(), 80),
          pangkatGol: clampStr((p.pangkatGol || '').trim(), 120),
          jabatan: clampStr((p.jabatan || '').trim(), 250),
          unitKerja: clampStr((p.unitKerja || '').trim(), 250),
        };
      });

    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const oldDoc of existingSnap.docs) {
      if (!nextIds.has(oldDoc.id)) {
        ops.push((b) => b.delete(oldDoc.ref));
      }
    }
    for (const emp of normalized) {
      ops.push((b) =>
        b.set(doc(db, path, emp.id), {
          id: emp.id,
          nama: emp.nama,
          nip: emp.nip,
          pangkatGol: emp.pangkatGol,
          jabatan: emp.jabatan,
          unitKerja: emp.unitKerja || '',
          updatedAt: serverTimestamp(),
        })
      );
    }
    ops.push((b) =>
      b.set(doc(db, 'app_settings', 'pegawai_seeded'), {
        key: 'pegawai_seeded',
        pegawaiSeeded: seeded,
        updatedAt: serverTimestamp(),
      })
    );

    for (let i = 0; i < ops.length; i += BATCH_OP_LIMIT) {
      const batch = writeBatch(db);
      for (const apply of ops.slice(i, i + BATCH_OP_LIMIT)) {
        apply(batch);
      }
      await batch.commit();
    }

    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncGoogleAccessForUser(
  user: AuthUser,
  previousGoogleEmail?: string | null
): Promise<void> {
  if (!auth.currentUser) return;
  const oldEmail = (previousGoogleEmail || '').trim().toLowerCase();
  const nextEmail = (user.googleEmail || '').trim().toLowerCase();
  try {
    if (oldEmail && oldEmail !== nextEmail) {
      await deleteDoc(doc(db, 'google_access', oldEmail));
    }
    if (nextEmail && /^[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9-.]+$/.test(nextEmail)) {
      await setDoc(doc(db, 'google_access', nextEmail), {
        email: nextEmail,
        userId: sanitizeFirestoreId(user.id, 'usr'),
        username: clampStr(user.username.toLowerCase(), 40),
        fullName: clampStr(user.fullName, 120),
        bidang: user.bidang,
        isActive: Boolean(user.isActive),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `google_access/${nextEmail || oldEmail}`
    );
  }
}

export async function removeGoogleAccessByEmail(email?: string | null): Promise<void> {
  if (!auth.currentUser || !email) return;
  const clean = email.trim().toLowerCase();
  if (!clean) return;
  try {
    await deleteDoc(doc(db, 'google_access', clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `google_access/${clean}`);
  }
}

export async function getMigrationStatusInFirestore(): Promise<MigrationStatusInfo | null> {
  if (!auth.currentUser) return null;
  const path = 'system_config/migration_v1';
  try {
    const snap = await getDoc(doc(db, 'system_config', 'migration_v1'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      migratedCount: Number(data.migratedCount) || 0,
      migratedAt: typeof data.migratedAt === 'string' ? data.migratedAt : undefined,
      source: typeof data.source === 'string' ? data.source : undefined,
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface LegacySnapshotPayload {
  documents?: SpdDocument[];
  users?: Array<AuthUser & { passwordSalt: string; passwordHash: string }>;
  settings?: KopSettings;
  pegawaiDb?: PegawaiMaster[];
  pegawaiSeeded?: boolean;
  auditLogs?: DocumentAuditLog[];
  notifications?: UserNotificationItem[];
  adminCredential?: {
    adminUsername?: string;
    passwordSalt: string;
    passwordHash: string;
  } | null;
}

export async function migrateLegacySnapshotToFirestore(
  snapshot: LegacySnapshotPayload,
  adminName: string,
  options?: { forceCheck?: boolean }
): Promise<{ migratedCount: number; alreadyMigrated: boolean }> {
  if (!auth.currentUser) {
    return { migratedCount: 0, alreadyMigrated: false };
  }

  if (!options?.forceCheck) {
    const marker = await getMigrationStatusInFirestore();
    if (marker && marker.migratedAt) {
      return { migratedCount: 0, alreadyMigrated: true };
    }
  }

  const readExisting = async <T>(
    labelPath: string,
    opType: OperationType,
    fn: () => Promise<T>
  ): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      handleFirestoreError(error, opType, labelPath);
    }
  };

  const [
    existingDocsSnap,
    existingUsersSnap,
    existingPegawaiSnap,
    existingSettingsSnap,
    existingLogsSnap,
    existingNotifsSnap,
    existingAdminCredSnap,
  ] = await Promise.all([
    readExisting('spd_documents', OperationType.LIST, () =>
      getDocs(query(collection(db, 'spd_documents'), limit(500)))
    ),
    readExisting('users', OperationType.LIST, () =>
      getDocs(query(collection(db, 'users'), limit(200)))
    ),
    readExisting('pegawai_master', OperationType.LIST, () =>
      getDocs(query(collection(db, 'pegawai_master'), limit(500)))
    ),
    readExisting('app_settings/kop_settings', OperationType.GET, () =>
      getDoc(doc(db, 'app_settings', 'kop_settings'))
    ),
    readExisting('audit_logs', OperationType.LIST, () =>
      getDocs(query(collection(db, 'audit_logs'), limit(500)))
    ),
    readExisting('notifications', OperationType.LIST, () =>
      getDocs(query(collection(db, 'notifications'), limit(250)))
    ),
    readExisting('system_config/admin_credential', OperationType.GET, () =>
      getDoc(doc(db, 'system_config', 'admin_credential'))
    ),
  ]);

  const existingDocIds = new Set(existingDocsSnap.docs.map((d) => d.id));
  const existingUserIds = new Set(existingUsersSnap.docs.map((d) => d.id));
  const existingPegawaiIds = new Set(existingPegawaiSnap.docs.map((d) => d.id));
  const existingLogIds = new Set(existingLogsSnap.docs.map((d) => d.id));
  const existingNotifIds = new Set(existingNotifsSnap.docs.map((d) => d.id));

  const commitNamedOps = async (
    items: Array<{ path: string; apply: (batch: WriteBatch) => void }>,
    chunkSize = BATCH_OP_LIMIT
  ): Promise<void> => {
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        item.apply(batch);
      }
      try {
        await batch.commit();
      } catch (error) {
        if (chunk.length === 1) {
          handleFirestoreError(error, OperationType.WRITE, chunk[0].path);
        }
        // Fallback to single writes so exact failing document path is identified cleanly
        for (const item of chunk) {
          const singleBatch = writeBatch(db);
          item.apply(singleBatch);
          try {
            await singleBatch.commit();
          } catch (singleErr) {
            handleFirestoreError(singleErr, OperationType.WRITE, item.path);
          }
        }
      }
    }
  };

  let migratedCount = 0;

  // 1. Dokumen SPD (chunk kecil <= 25 untuk menjaga batas ukuran payload batch 10 MiB)
  const docOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  for (const d of snapshot.documents || []) {
    const id = sanitizeFirestoreId(d.id, 'spd');
    if (existingDocIds.has(id)) continue;
    if (existingDocsSnap.docs.length >= 500) {
      const snap = await readExisting(`spd_documents/${id}`, OperationType.GET, () =>
        getDoc(doc(db, 'spd_documents', id))
      );
      if (snap.exists()) {
        existingDocIds.add(id);
        continue;
      }
    }
    existingDocIds.add(id);
    const payload = buildSpdCreatePayload({ ...d, id }, id);
    docOps.push({
      path: `spd_documents/${id}`,
      apply: (b) => b.set(doc(db, 'spd_documents', id), payload),
    });
    migratedCount++;
  }
  await commitNamedOps(docOps, 25);

  // 2. Akun Pengguna Bidang & Pemetaan Google Access
  const userOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  const googleAccessOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  const emailRegex = /^[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9.-]+$/;
  const usernameRegex = /^[a-z0-9._-]{3,40}$/;

  for (const u of snapshot.users || []) {
    const id = sanitizeFirestoreId(u.id, 'usr');
    if (existingUserIds.has(id)) continue;
    const cleanUsername = clampStr(String(u.username || '').trim().toLowerCase(), 40);
    const salt = clampStr(u.passwordSalt, 128);
    const hash = clampStr(u.passwordHash, 256);
    if (!usernameRegex.test(cleanUsername) || salt.length < 16 || hash.length < 32) {
      continue;
    }
    const bidang = normalizeBidangClient(u.bidang);
    if (!bidang) continue;
    existingUserIds.add(id);

    const fullName = clampStr((u.fullName || cleanUsername).trim(), 120) || cleanUsername;
    const userPayload: Record<string, unknown> = {
      id,
      username: cleanUsername,
      fullName,
      bidang,
      passwordSalt: salt,
      passwordHash: hash,
      isActive: u.isActive !== false,
      lastLoginAt:
        typeof u.lastLoginAt === 'string' && u.lastLoginAt
          ? clampStr(u.lastLoginAt, 64)
          : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const cleanEmail =
      typeof u.googleEmail === 'string' ? u.googleEmail.trim().toLowerCase() : '';
    if (cleanEmail && cleanEmail.length >= 3 && cleanEmail.length <= 128 && emailRegex.test(cleanEmail)) {
      userPayload.googleEmail = cleanEmail;
      googleAccessOps.push({
        path: `google_access/${cleanEmail}`,
        apply: (b) =>
          b.set(doc(db, 'google_access', cleanEmail), {
            email: cleanEmail,
            userId: id,
            username: cleanUsername,
            fullName,
            bidang,
            isActive: u.isActive !== false,
            updatedAt: serverTimestamp(),
          }),
      });
    }
    userOps.push({
      path: `users/${id}`,
      apply: (b) => b.set(doc(db, 'users', id), userPayload),
    });
    migratedCount++;
  }
  await commitNamedOps(userOps, 100);
  await commitNamedOps(googleAccessOps, 100);

  // 3. Master Pegawai
  const pegawaiOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  for (const p of snapshot.pegawaiDb || []) {
    if (!p.nama?.trim()) continue;
    const id = sanitizeFirestoreId(p.id, 'ref');
    if (existingPegawaiIds.has(id)) continue;
    existingPegawaiIds.add(id);
    const payload = {
      id,
      nama: clampStr(p.nama.trim(), 200),
      nip: clampStr((p.nip || '').trim(), 80),
      pangkatGol: clampStr((p.pangkatGol || '').trim(), 120),
      jabatan: clampStr((p.jabatan || '').trim(), 250),
      unitKerja: clampStr((p.unitKerja || '').trim(), 250),
      updatedAt: serverTimestamp(),
    };
    pegawaiOps.push({
      path: `pegawai_master/${id}`,
      apply: (b) => b.set(doc(db, 'pegawai_master', id), payload),
    });
    migratedCount++;
  }
  await commitNamedOps(pegawaiOps, 200);

  // 4. Pengaturan Aplikasi (Kop & Pejabat)
  const settingsOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  if (!existingSettingsSnap.exists() && snapshot.settings) {
    const kopPayload = buildKopSettingsPayload(snapshot.settings);
    settingsOps.push({
      path: 'app_settings/kop_settings',
      apply: (b) => b.set(doc(db, 'app_settings', 'kop_settings'), kopPayload),
    });
    migratedCount++;
  }
  if (typeof snapshot.pegawaiSeeded === 'boolean') {
    settingsOps.push({
      path: 'app_settings/pegawai_seeded',
      apply: (b) =>
        b.set(doc(db, 'app_settings', 'pegawai_seeded'), {
          key: 'pegawai_seeded',
          pegawaiSeeded: snapshot.pegawaiSeeded,
          updatedAt: serverTimestamp(),
        }),
    });
  }
  await commitNamedOps(settingsOps, 50);

  // 5. Audit Logs (Append-only: pastikan seluruh field wajib tidak kosong & skip jika sudah ada)
  const auditOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  const fallbackIso = new Date().toISOString();
  for (const log of (snapshot.auditLogs || []).slice(0, 150)) {
    const id = sanitizeFirestoreId(log.id, 'log');
    if (existingLogIds.has(id)) continue;
    if (existingLogsSnap.docs.length >= 500) {
      const snap = await readExisting(`audit_logs/${id}`, OperationType.GET, () =>
        getDoc(doc(db, 'audit_logs', id))
      );
      if (snap.exists()) {
        existingLogIds.add(id);
        continue;
      }
    }
    existingLogIds.add(id);
    const logPayload: Record<string, unknown> = {
      id,
      documentId: clampStr(log.documentId || 'legacy', 128) || 'legacy',
      documentName: clampStr(log.documentName, 300),
      nomorSurat: clampStr(log.nomorSurat || '-', 200),
      action: clampStr(log.action || 'UBAH_DOKUMEN', 64) || 'UBAH_DOKUMEN',
      requestedBy: clampStr(log.requestedBy || 'Sistem', 120) || 'Sistem',
      requestedAt:
        clampStr(log.requestedAt || log.actedAt || fallbackIso, 64) || fallbackIso,
      statusBefore: log.statusBefore === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
      statusAfter: log.statusAfter === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
      actorName: clampStr(log.actorName || 'Sistem', 120) || 'Sistem',
      actorRole:
        log.actorRole === 'ADMIN' || log.actorRole === 'USER'
          ? log.actorRole
          : 'SYSTEM',
      actedAt: serverTimestamp(),
    };
    if (typeof log.bidang === 'string' && log.bidang.trim()) {
      logPayload.bidang = clampStr(log.bidang.trim(), 120);
    }
    if (typeof log.note === 'string' && log.note.trim()) {
      logPayload.note = clampStr(log.note.trim(), 1000);
    }
    auditOps.push({
      path: `audit_logs/${id}`,
      apply: (b) => b.set(doc(db, 'audit_logs', id), logPayload),
    });
    migratedCount++;
  }
  await commitNamedOps(auditOps, 150);

  // 6. Notifikasi Pengguna
  const notifOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  for (const notif of (snapshot.notifications || []).slice(0, 100)) {
    const id = sanitizeFirestoreId(notif.id, 'notif');
    if (existingNotifIds.has(id)) continue;
    existingNotifIds.add(id);
    const notifPayload: Record<string, unknown> = {
      id,
      targetUserId: clampStr(notif.targetUserId || 'shared', 128) || 'shared',
      bidang: clampStr(notif.bidang || 'Sekretariat', 120) || 'Sekretariat',
      documentId: sanitizeFirestoreId(notif.documentId, 'spd'),
      nomorSurat: clampStr(notif.nomorSurat || '-', 200),
      documentTitle: clampStr(notif.documentTitle || 'Dokumen SPD', 300),
      type:
        notif.type === 'rejected' || notif.type === 'reactivated'
          ? notif.type
          : 'approved',
      message:
        clampStr(notif.message || 'Pembaruan status dokumen SPD.', 500) ||
        'Pembaruan status dokumen SPD.',
      adminName: clampStr(notif.adminName || 'Administrator', 120) || 'Administrator',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      read: Boolean(notif.read),
    };
    if (typeof notif.note === 'string' && notif.note.trim()) {
      notifPayload.note = clampStr(notif.note.trim(), 500);
    }
    notifOps.push({
      path: `notifications/${id}`,
      apply: (b) => b.set(doc(db, 'notifications', id), notifPayload),
    });
    migratedCount++;
  }
  await commitNamedOps(notifOps, 100);

  // 7. Kredensial Admin (jika ada) & Penanda Migrasi
  const sysOps: Array<{ path: string; apply: (b: WriteBatch) => void }> = [];
  if (
    !existingAdminCredSnap.exists() &&
    snapshot.adminCredential?.passwordSalt &&
    snapshot.adminCredential?.passwordHash
  ) {
    sysOps.push({
      path: 'system_config/admin_credential',
      apply: (b) =>
        b.set(doc(db, 'system_config', 'admin_credential'), {
          key: 'admin_credential',
          adminUsername:
            clampStr(snapshot.adminCredential?.adminUsername || 'administrator', 80) ||
            'administrator',
          passwordSalt: clampStr(snapshot.adminCredential!.passwordSalt, 128),
          passwordHash: clampStr(snapshot.adminCredential!.passwordHash, 256),
          updatedAt: serverTimestamp(),
        }),
    });
  }

  const nowIso = new Date().toISOString();
  const sourceLabel = clampStr(
    `SQLite -> Firebase Firestore (${adminName || 'Admin'})`,
    120
  );
  sysOps.push({
    path: 'system_config/migration_v1',
    apply: (b) =>
      b.set(doc(db, 'system_config', 'migration_v1'), {
        key: 'migration_v1',
        migratedCount,
        migratedAt: nowIso,
        source: sourceLabel,
        updatedAt: serverTimestamp(),
      }),
  });
  await commitNamedOps(sysOps, 10);

  return { migratedCount, alreadyMigrated: false };
}

export async function createFirestoreBackupSnapshot(
  adminName: string,
  note = 'Backup berkala cloud Firestore'
): Promise<{
  meta: DatabaseBackupMeta;
  payloadJson: string;
}> {
  const backupId = sanitizeFirestoreId(generateId('backup'), 'backup');
  const path = `backups/${backupId}`;

  try {
    const [docsSnap, usersSnap, pegawaiSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'spd_documents'), limit(500))),
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'pegawai_master'), limit(500))),
      getDoc(doc(db, 'app_settings', 'kop_settings')),
    ]);

    const documents = docsSnap.docs.map((d) =>
      mapFirestoreToSpdDocument(d.id, d.data() as Record<string, unknown>)
    );
    const users = usersSnap.docs.map((d) =>
      mapFirestoreToUser(d.id, d.data() as Record<string, unknown>)
    );
    const pegawaiDb: PegawaiMaster[] = pegawaiSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        nama: String(data.nama || ''),
        nip: String(data.nip || ''),
        pangkatGol: String(data.pangkatGol || ''),
        jabatan: String(data.jabatan || ''),
        unitKerja: typeof data.unitKerja === 'string' ? data.unitKerja : '',
      };
    });
    const settings = settingsSnap.exists()
      ? mapFirestoreToSettings(settingsSnap.data() as Record<string, unknown>)
      : DEFAULT_KOP_SETTINGS;

    const metaRecord = {
      id: backupId,
      createdBy: clampStr(adminName || 'Administrator', 128) || 'Administrator',
      totalDocuments: documents.length,
      totalUsers: users.length,
      totalPegawai: pegawaiDb.length,
      note: clampStr(note, 500),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'backups', backupId), metaRecord);

    const payloadJson = JSON.stringify(
      {
        backupId,
        exportedAt: new Date().toISOString(),
        exportedBy: adminName,
        source: 'Google Cloud Firestore',
        documents,
        users,
        pegawaiDb,
        settings,
      },
      null,
      2
    );

    return {
      meta: {
        id: backupId,
        createdBy: metaRecord.createdBy,
        totalDocuments: documents.length,
        totalUsers: users.length,
        totalPegawai: pegawaiDb.length,
        note: metaRecord.note,
        createdAt: new Date().toISOString(),
      },
      payloadJson,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
