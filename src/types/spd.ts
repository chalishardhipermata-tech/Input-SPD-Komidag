export interface RincianBiayaPegawai {
  uangHarian: number;
  ketUangHarian: string;
  biayaTransportasi: number;
  ketTransportasi: string;
  biayaPenginapan: number;
  ketPenginapan: string;
  uangRepresentasi: number;
  ketRepresentasi: string;
  biayaTaksi: number;
  ketTaksi: string;
  lainLain: number;
  ketLainLain: string;
  dibayarSemula: number;
}

export interface PengikutEntry {
  nama: string;
  tanggalLahir: string;
  keterangan: string;
}

export interface Pegawai {
  id: string;
  nama: string;
  nip: string;
  pangkatGol: string;
  jabatan: string;
  tingkatBiaya?: string;
  tanggalLahir?: string;
  unitKerja?: string;
  biaya?: RincianBiayaPegawai;
}

export interface PegawaiMaster {
  id: string;
  nama: string;
  nip: string;
  pangkatGol: string;
  jabatan: string;
  unitKerja?: string;
}

export type SignatureMode = 'none' | 'image' | 'qr';

export interface SignatureConfig {
  mode: SignatureMode;
  imageDataUrl?: string;
  signedBy?: string;
  signedAt?: string;
}

export type DocumentLifecycleStatus = 'Aktif' | 'Tidak Aktif';

export type StatusRequestState =
  | 'none'
  | 'Menunggu Persetujuan Admin'
  | 'Disetujui'
  | 'Ditolak';

export interface DocumentStatusRequest {
  state: StatusRequestState;
  requestedStatus?: DocumentLifecycleStatus;
  requestedBy?: string;
  requestedById?: string;
  requestedAt?: string;
  requestReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionNote?: string;
}

export type AuditActionType =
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

export interface DocumentAuditLog {
  id: string;
  documentId: string;
  documentName: string;
  nomorSurat: string;
  bidang?: string;
  action: AuditActionType;
  requestedBy: string;
  requestedAt: string;
  statusBefore: DocumentLifecycleStatus;
  statusAfter: DocumentLifecycleStatus;
  actorName: string;
  actorRole: 'USER' | 'ADMIN' | 'SYSTEM';
  actedAt: string;
  note?: string;
}

export interface UserNotificationItem {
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

export const BIDANG_PEMBUAT_OPTIONS = [
  'Sekretariat',
  'Bidang Perdagangan',
  'Bidang Promosi, Pengembangan Ekspor dan Kemetrologian',
  'Bidang Koperasi dan Usaha Mikro',
] as const;

export type BidangPembuatSpd = (typeof BIDANG_PEMBUAT_OPTIONS)[number];

export type AuthRole = 'USER' | 'ADMIN';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  bidang: BidangPembuatSpd;
  googleEmail?: string;
  role: 'USER';
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

export interface DatabaseBackupMeta {
  id: string;
  createdBy: string;
  totalDocuments: number;
  totalUsers: number;
  totalPegawai: number;
  note?: string;
  createdAt: string;
}

export interface MigrationStatusInfo {
  migratedCount: number;
  migratedAt?: string;
  source?: string;
  updatedAt?: string;
}

export interface BidangDocSummary {
  bidang: string;
  total: number;
  aktif: number;
  tidakAktif: number;
  pending: number;
}

export interface AuthStatusInfo {
  hasUsers: boolean;
  needsAdminSetup: boolean;
}

export interface SpdDocument {
  id: string;
  nomorSurat: string;
  bidangPembuat?: string;
  lembarKe?: string;
  kodeNo?: string;
  dasar: string;
  jenisPerjalanan: string;
  dalamRangka: string;
  tujuan: string;
  tempatBerangkat?: string;
  tempatTujuanSingkat?: string;
  alatAngkutan?: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  tanggalSurat: string;
  skpd?: string;
  kodeRekening?: string;
  tahunAnggaran?: string;
  noKuitansi?: string;
  sudahTerimaDari?: string;
  subKegiatan?: string;
  kegiatan?: string;
  keteranganLain?: string;
  penerimaKuitansiIndex?: number;
  pengikut?: PengikutEntry[];
  pegawai: Pegawai[];
  signature: SignatureConfig;
  showSptFooterSignature?: boolean;
  createdAt: string;
  updatedAt: string;
  // Ownership, Bidang & Admin Approval fields
  ownerId?: string;
  ownerName?: string;
  createdByUserId?: string;
  createdByUsername?: string;
  docStatus?: DocumentLifecycleStatus;
  inactiveAt?: string | null;
  statusRequest?: DocumentStatusRequest;
}

export interface KopSettings {
  pemerintah: string;
  dinasBaris1: string;
  dinasBaris2: string;
  alamat: string;
  teleponFaksimile: string;
  teleponFaksimileSppd?: string;
  lamanPosel: string;
  kota: string;
  kepalaJudulBaris1: string;
  kepalaJudulBaris2: string;
  kepalaJudulBaris3: string;
  namaPejabat: string;
  pangkatPejabat: string;
  nipPejabat: string;
  ppkJabatan?: string;
  namaPpk?: string;
  nipPpk?: string;
  namaKpa?: string;
  nipKpa?: string;
  namaPptk?: string;
  nipPptk?: string;
  skpdDefault?: string;
  kodeRekeningDefault?: string;
  subKegiatanDefault?: string;
  kegiatanDefault?: string;
  logoUrl: string;
  defaultSignature?: SignatureConfig;
}

export type WorkspaceTab =
  | 'welcome'
  | 'input'
  | 'sppd'
  | 'list'
  | 'preview'
  | 'admin-requests'
  | 'admin-documents'
  | 'admin-users'
  | 'admin-excel'
  | 'pegawai'
  | 'settings'
  | 'admin-logs'
  | 'admin-password';

export type SppdSubTab = 'lembar-spd' | 'rincian-biaya' | 'kuitansi' | 'nama-pejabat';
export type DocumentType = 'spt' | 'sppd' | 'rincian' | 'kuitansi' | 'semua';
