import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Search,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldCheck,
  Clock,
  History,
  X,
  AlertCircle,
  Ban,
  Pencil,
  Trash2,
  FileSpreadsheet,
  FileUp,
  FileDown,
  UserPlus,
  Users,
  Power,
  Building2,
  KeyRound,
  Lock,
  Cloud,
  Database,
  RefreshCw,
} from 'lucide-react';
import {
  AuthUser,
  BIDANG_PEMBUAT_OPTIONS,
  BidangDocSummary,
  BidangPembuatSpd,
  DatabaseBackupMeta,
  DocumentAuditLog,
  DocumentType,
  KopSettings,
  MigrationStatusInfo,
  SpdDocument,
} from '../types/spd';
import { formatRentangTanggalIndo, formatTanggalIndo } from '../utils/dateFormat';
import { importSpdFromExcel } from '../utils/excel';
import { getDocumentTotalBiaya } from '../utils/storage';
import { formatNominal } from '../utils/terbilang';
import { changeAdminPassword } from '../utils/adminAuth';
import { SpdDocumentPreview } from './SpdDocumentPreview';
import { SppdDocumentPreview } from './SppdDocumentPreview';
import { RincianDocumentPreview } from './RincianDocumentPreview';
import { KuitansiDocumentPreview } from './KuitansiDocumentPreview';

interface AdminPortalProps {
  activeSection:
    | 'admin-requests'
    | 'admin-documents'
    | 'admin-users'
    | 'admin-excel'
    | 'admin-logs'
    | 'admin-password';
  adminName: string;
  documents: SpdDocument[];
  users: AuthUser[];
  bidangSummary: BidangDocSummary[];
  auditLogs: DocumentAuditLog[];
  settings: KopSettings;
  firebaseConnected?: boolean;
  firebaseEmail?: string | null;
  migrationStatus?: MigrationStatusInfo | null;
  backups?: DatabaseBackupMeta[];
  onConnectFirebaseAdmin?: () => Promise<void>;
  onRunLegacyMigration?: () => Promise<void>;
  onCreateCloudBackup?: () => Promise<void>;
  onApproveRequest: (docId: string, note: string) => Promise<void>;
  onRejectRequest: (docId: string, reason: string) => Promise<void>;
  onReactivateDocument: (docId: string, note?: string) => Promise<void>;
  onDeactivateDocument: (docId: string, note?: string) => Promise<void>;
  onEditDocument: (doc: SpdDocument) => void;
  onDeleteDocument: (docId: string) => Promise<void>;
  onExportExcel: (bidang?: string) => Promise<void>;
  onImportExcel: (docs: SpdDocument[], defaultBidang?: string) => Promise<void>;
  onCreateUser: (payload: {
    username: string;
    fullName: string;
    bidang: BidangPembuatSpd;
    googleEmail?: string;
    password: string;
    isActive: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    userId: string,
    payload: {
      username: string;
      fullName: string;
      bidang: BidangPembuatSpd;
      googleEmail?: string;
      password?: string;
      isActive: boolean;
    }
  ) => Promise<void>;
  onToggleUserStatus: (userId: string, isActive: boolean) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  onNotify: (msg: string) => void;
  onSessionExpired?: () => void;
}

type AdminDocFilter =
  | 'all'
  | 'aktif'
  | 'tidak-aktif'
  | 'pending'
  | 'rejected';

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const ACTION_LABEL: Record<string, string> = {
  PENGAJUAN_NONAKTIF: 'Pengajuan Tidak Aktif',
  DISETUJUI_NONAKTIF: 'Disetujui Tidak Aktif',
  DITOLAK_NONAKTIF: 'Pengajuan Ditolak',
  AKTIFKAN_KEMBALI: 'Diaktifkan Kembali',
  NONAKTIF_ADMIN: 'Dinonaktifkan Admin',
  EDIT_ADMIN: 'Diedit Langsung Admin',
  HAPUS_ADMIN: 'Dihapus Permanen Admin',
  IMPOR_EXCEL_ADMIN: 'Impor Database Excel Admin',
  TAMBAH_DOKUMEN: 'Tambah Dokumen Baru',
  UBAH_DOKUMEN: 'Perubahan Dokumen',
  EKSPOR_EXCEL_USER: 'Ekspor Excel Bidang (User)',
  EKSPOR_EXCEL_ADMIN: 'Ekspor Excel (Admin)',
  KELOLA_AKUN_ADMIN: 'Pengelolaan Akun Pengguna',
  LOGIN_BERHASIL: 'Login Pengguna Bidang',
};

export const AdminPortal: React.FC<AdminPortalProps> = ({
  activeSection,
  adminName,
  documents,
  users,
  bidangSummary: serverBidangSummary,
  auditLogs,
  settings,
  firebaseConnected = false,
  firebaseEmail = null,
  migrationStatus = null,
  backups = [],
  onConnectFirebaseAdmin,
  onRunLegacyMigration,
  onCreateCloudBackup,
  onApproveRequest,
  onRejectRequest,
  onReactivateDocument,
  onDeactivateDocument,
  onEditDocument,
  onDeleteDocument,
  onExportExcel,
  onImportExcel,
  onCreateUser,
  onUpdateUser,
  onToggleUserStatus,
  onDeleteUser,
  onNotify,
  onSessionExpired,
}) => {
  const [searchDoc, setSearchDoc] = useState('');
  const [docFilter, setDocFilter] = useState<AdminDocFilter>('all');
  const [docBidangFilter, setDocBidangFilter] = useState<string>('ALL');
  const [searchLog, setSearchLog] = useState('');
  const [logActionFilter, setLogActionFilter] = useState<string>('all');

  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [cloudActionBusy, setCloudActionBusy] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<SpdDocument | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approveTarget, setApproveTarget] = useState<SpdDocument | null>(null);
  const [approveNote, setApproveNote] = useState('');

  const [previewTarget, setPreviewTarget] = useState<SpdDocument | null>(null);
  const [previewDocType, setPreviewDocType] = useState<DocumentType>('spt');
  const [deleteTarget, setDeleteTarget] = useState<SpdDocument | null>(null);
  const [isExcelBusy, setIsExcelBusy] = useState(false);
  const [selectedExportBidang, setSelectedExportBidang] = useState<BidangPembuatSpd>(
    BIDANG_PEMBUAT_OPTIONS[0]
  );
  const [importDefaultBidang, setImportDefaultBidang] = useState<BidangPembuatSpd>(
    BIDANG_PEMBUAT_OPTIONS[0]
  );
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  // User Management state
  const [searchUser, setSearchUser] = useState('');
  const [userBidangFilter, setUserBidangFilter] = useState<string>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formBidang, setFormBidang] = useState<BidangPembuatSpd>(BIDANG_PEMBUAT_OPTIONS[0]);
  const [formGoogleEmail, setFormGoogleEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [userFormError, setUserFormError] = useState('');
  const [userFormBusy, setUserFormBusy] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<AuthUser | null>(null);

  // Admin Password Change state
  const [oldAdminPassword, setOldAdminPassword] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmNewAdminPassword, setConfirmNewAdminPassword] = useState('');
  const [showOldAdminPassword, setShowOldAdminPassword] = useState(false);
  const [showNewAdminPassword, setShowNewAdminPassword] = useState(false);
  const [showConfirmAdminPassword, setShowConfirmAdminPassword] = useState(false);
  const [passwordChangeError, setPasswordChangeError] = useState('');
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState('');
  const [passwordChangeBusy, setPasswordChangeBusy] = useState(false);

  const pendingDocs = useMemo(
    () =>
      documents.filter(
        (d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin'
      ),
    [documents]
  );

  const stats = useMemo(() => {
    const aktif = documents.filter((d) => (d.docStatus || 'Aktif') === 'Aktif').length;
    const tidakAktif = documents.filter((d) => d.docStatus === 'Tidak Aktif').length;
    return {
      total: documents.length,
      aktif,
      tidakAktif,
      pending: pendingDocs.length,
    };
  }, [documents, pendingDocs.length]);

  const filteredAdminDocs = useMemo(() => {
    const q = searchDoc.trim().toLowerCase();
    return documents.filter((doc) => {
      const lifecycle = doc.docStatus || 'Aktif';
      const reqState = doc.statusRequest?.state || 'none';

      if (docBidangFilter === 'UNASSIGNED') {
        if (doc.bidangPembuat && (BIDANG_PEMBUAT_OPTIONS as readonly string[]).includes(doc.bidangPembuat)) {
          return false;
        }
      } else if (docBidangFilter !== 'ALL') {
        if ((doc.bidangPembuat || '') !== docBidangFilter) return false;
      }

      if (docFilter === 'aktif' && lifecycle !== 'Aktif') return false;
      if (docFilter === 'tidak-aktif' && lifecycle !== 'Tidak Aktif') return false;
      if (docFilter === 'pending' && reqState !== 'Menunggu Persetujuan Admin')
        return false;
      if (docFilter === 'rejected' && reqState !== 'Ditolak') return false;

      if (!q) return true;
      const pegawaiMatch = doc.pegawai.some(
        (p) =>
          p.nama.toLowerCase().includes(q) ||
          p.nip.toLowerCase().includes(q)
      );
      return (
        pegawaiMatch ||
        doc.nomorSurat.toLowerCase().includes(q) ||
        (doc.bidangPembuat || '').toLowerCase().includes(q) ||
        doc.dalamRangka.toLowerCase().includes(q) ||
        doc.tujuan.toLowerCase().includes(q) ||
        (doc.jenisPerjalanan || '').toLowerCase().includes(q) ||
        (doc.ownerName || '').toLowerCase().includes(q) ||
        (doc.statusRequest?.requestedBy || '').toLowerCase().includes(q)
      );
    });
  }, [documents, searchDoc, docFilter, docBidangFilter]);

  const filteredUsers = useMemo(() => {
    const q = searchUser.trim().toLowerCase();
    return users.filter((u) => {
      if (userBidangFilter !== 'ALL' && u.bidang !== userBidangFilter) return false;
      if (userStatusFilter === 'active' && !u.isActive) return false;
      if (userStatusFilter === 'inactive' && u.isActive) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.bidang.toLowerCase().includes(q) ||
        (u.googleEmail || '').toLowerCase().includes(q)
      );
    });
  }, [users, searchUser, userBidangFilter, userStatusFilter]);

  const filteredLogs = useMemo(() => {
    const q = searchLog.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (logActionFilter !== 'all' && log.action !== logActionFilter) return false;
      if (!q) return true;
      return (
        log.nomorSurat.toLowerCase().includes(q) ||
        log.documentName.toLowerCase().includes(q) ||
        (log.bidang || '').toLowerCase().includes(q) ||
        log.requestedBy.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        (log.note || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, searchLog, logActionFilter]);

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    setBusyDocId(approveTarget.id);
    try {
      await onApproveRequest(approveTarget.id, approveNote.trim());
      setApproveTarget(null);
      setApproveNote('');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menyetujui pengajuan.'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      onNotify('Alasan penolakan wajib diisi agar dapat dilihat oleh pengguna.');
      return;
    }
    setBusyDocId(rejectTarget.id);
    try {
      await onRejectRequest(rejectTarget.id, rejectReason.trim());
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menolak pengajuan.'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const handleReactivate = async (doc: SpdDocument) => {
    setBusyDocId(doc.id);
    try {
      await onReactivateDocument(doc.id);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengaktifkan kembali dokumen.'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDeactivate = async (doc: SpdDocument) => {
    setBusyDocId(doc.id);
    try {
      await onDeactivateDocument(doc.id);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menonaktifkan dokumen.'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyDocId(deleteTarget.id);
    try {
      await onDeleteDocument(deleteTarget.id);
      if (previewTarget?.id === deleteTarget.id) {
        setPreviewTarget(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menghapus dokumen secara permanen.'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const handleAdminExportClick = async (bidang?: string) => {
    setIsExcelBusy(true);
    try {
      await onExportExcel(bidang);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengekspor database Excel.'
      );
    } finally {
      setIsExcelBusy(false);
    }
  };

  const handleAdminImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsExcelBusy(true);
    try {
      const { documents: importedDocs } = await importSpdFromExcel(file);
      await onImportExcel(importedDocs, importDefaultBidang);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memvalidasi atau mengimpor file Excel.'
      );
    } finally {
      setIsExcelBusy(false);
    }
  };

  const openCreateUserModal = () => {
    setEditingUser(null);
    setFormUsername('');
    setFormFullName('');
    setFormBidang(BIDANG_PEMBUAT_OPTIONS[0]);
    setFormGoogleEmail('');
    setFormPassword('');
    setFormIsActive(true);
    setUserFormError('');
    setUserModalOpen(true);
  };

  const openEditUserModal = (user: AuthUser) => {
    setEditingUser(user);
    setFormUsername(user.username);
    setFormFullName(user.fullName);
    setFormBidang(user.bidang);
    setFormGoogleEmail(user.googleEmail || '');
    setFormPassword('');
    setFormIsActive(user.isActive);
    setUserFormError('');
    setUserModalOpen(true);
  };

  const handleSubmitUserModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userFormBusy) return;

    const cleanUsername = formUsername.trim().toLowerCase();
    const cleanFullName = formFullName.trim();
    const cleanGoogleEmail = formGoogleEmail.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      setUserFormError(
        'Username harus 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
      );
      return;
    }
    if (!cleanFullName) {
      setUserFormError('Nama lengkap pengguna wajib diisi.');
      return;
    }
    if (
      cleanGoogleEmail &&
      !/^[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9-.]+$/.test(cleanGoogleEmail)
    ) {
      setUserFormError('Format email Google tidak valid.');
      return;
    }
    if (!editingUser && formPassword.length < 6) {
      setUserFormError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (editingUser && formPassword && formPassword.length < 6) {
      setUserFormError('Kata sandi baru minimal 6 karakter.');
      return;
    }

    setUserFormBusy(true);
    setUserFormError('');
    try {
      if (editingUser) {
        await onUpdateUser(editingUser.id, {
          username: cleanUsername,
          fullName: cleanFullName,
          bidang: formBidang,
          googleEmail: cleanGoogleEmail || undefined,
          password: formPassword || undefined,
          isActive: formIsActive,
        });
      } else {
        await onCreateUser({
          username: cleanUsername,
          fullName: cleanFullName,
          bidang: formBidang,
          googleEmail: cleanGoogleEmail || undefined,
          password: formPassword,
          isActive: formIsActive,
        });
      }
      setUserModalOpen(false);
    } catch (err) {
      setUserFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan data akun pengguna.'
      );
    } finally {
      setUserFormBusy(false);
    }
  };

  const handleToggleStatusClick = async (user: AuthUser) => {
    setBusyUserId(user.id);
    try {
      await onToggleUserStatus(user.id, !user.isActive);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengubah status akun pengguna.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setBusyUserId(deleteUserTarget.id);
    try {
      await onDeleteUser(deleteUserTarget.id);
      setDeleteUserTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const passwordChecks = useMemo(() => {
    const val = newAdminPassword;
    return {
      minLength: val.length >= 8 && val.length <= 100,
      hasUpper: /[A-Z]/.test(val),
      hasLower: /[a-z]/.test(val),
      hasDigit: /[0-9]/.test(val),
      hasSymbol: /[^A-Za-z0-9\s]/.test(val),
      noEdgeSpaces: val.length > 0 && val === val.trim(),
      differsFromOld: Boolean(val) && val !== oldAdminPassword.trim(),
      matchesConfirm:
        Boolean(confirmNewAdminPassword) && val === confirmNewAdminPassword,
    };
  }, [newAdminPassword, confirmNewAdminPassword, oldAdminPassword]);

  const isAdminPasswordPolicyMet =
    passwordChecks.minLength &&
    passwordChecks.hasUpper &&
    passwordChecks.hasLower &&
    passwordChecks.hasDigit &&
    passwordChecks.hasSymbol &&
    passwordChecks.noEdgeSpaces;

  const handleResetPasswordForm = () => {
    setOldAdminPassword('');
    setNewAdminPassword('');
    setConfirmNewAdminPassword('');
    setShowOldAdminPassword(false);
    setShowNewAdminPassword(false);
    setShowConfirmAdminPassword(false);
    setPasswordChangeError('');
    setPasswordChangeSuccess('');
  };

  const handleSubmitAdminPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordChangeBusy) return;
    setPasswordChangeError('');
    setPasswordChangeSuccess('');

    const cur = oldAdminPassword.trim();
    if (!cur || !newAdminPassword || !confirmNewAdminPassword) {
      const msg =
        'Password Lama, Password Baru, dan Konfirmasi Password Baru wajib diisi.';
      setPasswordChangeError(msg);
      onNotify(msg);
      return;
    }

    if (!passwordChecks.noEdgeSpaces) {
      const msg = 'Password baru tidak boleh diawali atau diakhiri spasi.';
      setPasswordChangeError(msg);
      onNotify(msg);
      return;
    }

    if (!isAdminPasswordPolicyMet) {
      const msg =
        'Password baru minimal 8 karakter dan harus mengandung huruf besar, huruf kecil, angka, serta simbol.';
      setPasswordChangeError(msg);
      onNotify(msg);
      return;
    }

    if (newAdminPassword === cur) {
      const msg = 'Password baru harus berbeda dari password lama.';
      setPasswordChangeError(msg);
      onNotify(msg);
      return;
    }

    if (newAdminPassword !== confirmNewAdminPassword) {
      const msg =
        'Konfirmasi Password Baru tidak cocok dengan Password Baru.';
      setPasswordChangeError(msg);
      onNotify(msg);
      return;
    }

    setPasswordChangeBusy(true);
    const result = await changeAdminPassword(
      cur,
      newAdminPassword,
      confirmNewAdminPassword
    );
    setPasswordChangeBusy(false);

    if (result.sessionExpired) {
      onNotify(result.message);
      onSessionExpired?.();
      return;
    }

    if (!result.ok) {
      setPasswordChangeError(result.message);
      onNotify(result.message);
      return;
    }

    setOldAdminPassword('');
    setNewAdminPassword('');
    setConfirmNewAdminPassword('');
    setShowOldAdminPassword(false);
    setShowNewAdminPassword(false);
    setShowConfirmAdminPassword(false);
    setPasswordChangeSuccess(result.message);
    onNotify(result.message);
  };

  const computedBidangSummary = useMemo(() => {
    const counts: Record<string, { total: number; aktif: number; tidakAktif: number; pending: number }> = {};
    for (const opt of BIDANG_PEMBUAT_OPTIONS) {
      const fromServer = serverBidangSummary.find((s) => s.bidang === opt);
      counts[opt] = fromServer
        ? {
            total: fromServer.total,
            aktif: fromServer.aktif,
            tidakAktif: fromServer.tidakAktif,
            pending: fromServer.pending,
          }
        : { total: 0, aktif: 0, tidakAktif: 0, pending: 0 };
    }
    let unassigned = 0;
    if (serverBidangSummary.length === 0) {
      for (const d of documents) {
        if (d.bidangPembuat && d.bidangPembuat in counts) {
          counts[d.bidangPembuat].total += 1;
          if ((d.docStatus || 'Aktif') === 'Aktif') counts[d.bidangPembuat].aktif += 1;
          else counts[d.bidangPembuat].tidakAktif += 1;
          if (d.statusRequest?.state === 'Menunggu Persetujuan Admin') {
            counts[d.bidangPembuat].pending += 1;
          }
        } else {
          unassigned += 1;
        }
      }
    } else {
      unassigned = documents.filter(
        (d) => !d.bidangPembuat || !(d.bidangPembuat in counts)
      ).length;
    }
    return { counts, unassigned };
  }, [documents, serverBidangSummary]);

  return (
    <div className="space-y-5">
      {/* Header & Ringkasan Status Admin */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B4635] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
              {activeSection === 'admin-requests' && 'Konfirmasi Perubahan Status Dokumen'}
              {activeSection === 'admin-documents' && 'Daftar Dokumen Admin (Lintas 4 Bidang)'}
              {activeSection === 'admin-users' && 'Manajemen Akun Pengguna Bidang'}
              {activeSection === 'admin-excel' && 'Manajemen Database Excel'}
              {activeSection === 'admin-logs' && 'Riwayat Aktivitas & Audit Log'}
              {activeSection === 'admin-password' && 'Ubah Password Admin'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Administrator aktif: <strong className="text-slate-800">{adminName}</strong> · Database utama terhubung ke{' '}
              <strong className="text-[#0B4635]">Google Cloud Firestore</strong>
              {firebaseConnected && firebaseEmail ? ` (${firebaseEmail})` : ''}.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
          <button
            type="button"
            onClick={() => {
              if (activeSection === 'admin-documents' || activeSection === 'admin-excel') {
                setDocFilter('pending');
              }
            }}
            className={`text-left px-3.5 py-2.5 bg-amber-50/70 border rounded-xl transition-colors ${
              (activeSection === 'admin-documents' || activeSection === 'admin-excel') &&
              docFilter === 'pending'
                ? 'border-amber-500 ring-2 ring-amber-500/20'
                : 'border-amber-200 hover:border-amber-300'
            }`}
          >
            <div className="text-amber-800 font-medium">Menunggu</div>
            <div className="text-lg font-semibold text-amber-950 mt-0.5">{stats.pending}</div>
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSection === 'admin-documents' || activeSection === 'admin-excel') {
                setDocFilter('aktif');
              }
            }}
            className={`text-left px-3.5 py-2.5 bg-emerald-50/70 border rounded-xl transition-colors ${
              (activeSection === 'admin-documents' || activeSection === 'admin-excel') &&
              docFilter === 'aktif'
                ? 'border-[#0B4635] ring-2 ring-[#0B4635]/20'
                : 'border-emerald-200 hover:border-emerald-300'
            }`}
          >
            <div className="text-[#0B4635] font-medium">Dokumen Aktif</div>
            <div className="text-lg font-semibold text-emerald-950 mt-0.5">{stats.aktif}</div>
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSection === 'admin-documents' || activeSection === 'admin-excel') {
                setDocFilter('tidak-aktif');
              }
            }}
            className={`text-left px-3.5 py-2.5 bg-red-50/70 border rounded-xl transition-colors ${
              (activeSection === 'admin-documents' || activeSection === 'admin-excel') &&
              docFilter === 'tidak-aktif'
                ? 'border-red-500 ring-2 ring-red-500/20'
                : 'border-red-200 hover:border-red-300'
            }`}
          >
            <div className="text-red-800 font-medium">Tidak Aktif</div>
            <div className="text-lg font-semibold text-red-950 mt-0.5">{stats.tidakAktif}</div>
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSection === 'admin-documents' || activeSection === 'admin-excel') {
                setDocFilter('all');
              }
            }}
            className={`text-left px-3.5 py-2.5 bg-slate-50 border rounded-xl transition-colors ${
              (activeSection === 'admin-documents' || activeSection === 'admin-excel') &&
              docFilter === 'all'
                ? 'border-slate-500 ring-2 ring-slate-400/25'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-slate-600 font-medium">Total Dokumen</div>
            <div className="text-lg font-semibold text-slate-900 mt-0.5">{stats.total}</div>
          </button>
        </div>
      </div>

      {!firebaseConnected && onConnectFirebaseAdmin && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start sm:items-center gap-2.5 text-amber-950">
            <Cloud className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Sinkronisasi Cloud Firestore Belum Terhubung:</strong> Hubungkan akun Google Admin{' '}
              (<span className="font-mono">chalishardhipermata@gmail.com</span>) agar sinkronisasi real-time, migrasi data lama, dan backup cloud aktif penuh.
            </span>
          </div>
          <button
            type="button"
            disabled={cloudActionBusy}
            onClick={async () => {
              setCloudActionBusy(true);
              try {
                await onConnectFirebaseAdmin();
              } finally {
                setCloudActionBusy(false);
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Cloud className="w-3.5 h-3.5" />
            {cloudActionBusy ? 'Menghubungkan...' : 'Hubungkan Google Firebase'}
          </button>
        </div>
      )}

      {/* Ringkasan Jumlah Dokumen Per Bidang */}
      {(activeSection === 'admin-documents' ||
        activeSection === 'admin-requests' ||
        activeSection === 'admin-excel') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
          {BIDANG_PEMBUAT_OPTIONS.map((bidang) => {
            const info = computedBidangSummary.counts[bidang] || {
              total: 0,
              aktif: 0,
              tidakAktif: 0,
              pending: 0,
            };
            const isSelected =
              (activeSection === 'admin-documents' || activeSection === 'admin-excel') &&
              docBidangFilter === bidang;
            return (
              <button
                key={bidang}
                type="button"
                onClick={() => {
                  if (activeSection === 'admin-documents' || activeSection === 'admin-excel') {
                    setDocBidangFilter((prev) => {
                      const next = prev === bidang ? 'ALL' : bidang;
                      if (next !== 'ALL') {
                        setSelectedExportBidang(bidang);
                      }
                      return next;
                    });
                  }
                }}
                className={`text-left bg-white border rounded-xl p-3.5 transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                  isSelected
                    ? 'border-[#0B4635] ring-2 ring-[#0B4635]/20 bg-emerald-50/30'
                    : 'border-slate-200/80 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-800 line-clamp-2 min-h-[32px]">
                    {bidang}
                  </span>
                  <Building2 className="w-4 h-4 text-[#0B4635] shrink-0 mt-0.5" />
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-xl font-semibold text-slate-900">{info.total}</span>
                  <span className="text-[11px] text-slate-500">
                    Aktif {info.aktif} · Nonaktif {info.tidakAktif}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {/* ================================================================= */}
      {/* A. KONFIRMASI PERUBAHAN STATUS DOKUMEN                            */}
      {/* ================================================================= */}
      {activeSection === 'admin-requests' && (
        <div className="space-y-4">
          {pendingDocs.length === 0 ? (
            <div className="bg-white border border-slate-200/80 rounded-xl p-12 text-center space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h2 className="text-base font-semibold text-slate-900">
                Tidak Ada Pengajuan Perubahan Status yang Menunggu
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Semua pengajuan perubahan status dari pengguna telah dikonfirmasi. Pengajuan baru akan langsung muncul di halaman ini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {pendingDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white border border-amber-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-2.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded-lg">
                        <Clock className="w-3.5 h-3.5 text-amber-700" />
                        Menunggu Persetujuan Admin
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-md">
                        {doc.nomorSurat || '-'}
                      </span>
                      {doc.bidangPembuat && (
                        <span className="text-xs font-medium text-[#0B4635]">
                          {doc.bidangPembuat}
                        </span>
                      )}
                      <span className="text-xs text-slate-500 tabular-nums">
                        · Diajukan {formatDateTimeId(doc.statusRequest?.requestedAt)}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-slate-900">
                      {doc.dalamRangka}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 bg-slate-50/80 border border-slate-200/80 rounded-lg p-3">
                      <div>
                        <span className="text-slate-500 block">Nama Pengaju</span>
                        <span className="font-semibold text-slate-900 mt-0.5 block">
                          {doc.statusRequest?.requestedBy || doc.ownerName || 'Pengguna'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Perubahan Status Diminta</span>
                        <span className="font-semibold text-red-700 mt-0.5 block">
                          Aktif → Tidak Aktif
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Pegawai &amp; Tujuan</span>
                        <span className="font-medium text-slate-900 mt-0.5 block">
                          {doc.pegawai[0]?.nama || '-'} · {doc.tujuan}
                        </span>
                      </div>
                    </div>

                    {doc.statusRequest?.requestReason && (
                      <div className="text-xs text-slate-700 bg-amber-50/60 border border-amber-200/80 rounded-lg px-3.5 py-2">
                        <strong className="text-slate-900">Alasan Pengajuan:</strong>{' '}
                        {doc.statusRequest.requestReason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap lg:flex-col items-stretch sm:items-center lg:items-stretch gap-2 shrink-0 min-w-[195px]">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewTarget(doc);
                        setPreviewDocType('spt');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Pratinjau Dokumen
                    </button>
                    <button
                      type="button"
                      disabled={busyDocId === doc.id}
                      onClick={() => {
                        setApproveTarget(doc);
                        setApproveNote('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Setujui (Tidak Aktif)
                    </button>
                    <button
                      type="button"
                      disabled={busyDocId === doc.id}
                      onClick={() => {
                        setRejectTarget(doc);
                        setRejectReason('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Tolak Pengajuan
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* B. DAFTAR DOKUMEN ADMIN                                           */}
      {/* ================================================================= */}
      {activeSection === 'admin-documents' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-col lg:flex-row items-stretch lg:items-center gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchDoc}
                onChange={(e) => setSearchDoc(e.target.value)}
                placeholder="Cari nomor surat, bidang pembuat, pegawai, pengaju, tujuan, atau kegiatan..."
                className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
              {searchDoc && (
                <button
                  type="button"
                  onClick={() => setSearchDoc('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="admin-bidang-filter" className="text-xs font-medium text-slate-500">
                Bidang:
              </label>
              <select
                id="admin-bidang-filter"
                value={docBidangFilter}
                onChange={(e) => setDocBidangFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[230px] focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              >
                <option value="ALL">Semua Bidang ({documents.length})</option>
                {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b} ({computedBidangSummary.counts[b]?.total || 0})
                  </option>
                ))}
                {computedBidangSummary.unassigned > 0 && (
                  <option value="UNASSIGNED">
                    Belum Ada Bidang ({computedBidangSummary.unassigned})
                  </option>
                )}
              </select>

              <label htmlFor="admin-doc-filter" className="text-xs font-medium text-slate-500">
                Status:
              </label>
              <select
                id="admin-doc-filter"
                value={docFilter}
                onChange={(e) => setDocFilter(e.target.value as AdminDocFilter)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              >
                <option value="all">Semua Status ({documents.length})</option>
                <option value="aktif">Aktif ({stats.aktif})</option>
                <option value="tidak-aktif">Tidak Aktif ({stats.tidakAktif})</option>
                <option value="pending">
                  Menunggu Persetujuan ({stats.pending})
                </option>
                <option value="rejected">Pengajuan Ditolak</option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4 min-w-[175px]">Nomor &amp; Tanggal</th>
                    <th className="py-3 px-4 min-w-[185px]">Bidang Pembuat SPD</th>
                    <th className="py-3 px-4 min-w-[190px]">Pegawai &amp; Pemilik</th>
                    <th className="py-3 px-4 min-w-[205px]">Kegiatan &amp; Tujuan</th>
                    <th className="py-3 px-4 min-w-[195px]">Status Dokumen</th>
                    <th className="py-3 px-4 text-right w-[252px]">Kontrol Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-sm">
                  {filteredAdminDocs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                        Tidak ada dokumen yang cocok dengan filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredAdminDocs.map((doc, idx) => {
                      const lifecycle = doc.docStatus || 'Aktif';
                      const reqState = doc.statusRequest?.state || 'none';
                      const isInactive = lifecycle === 'Tidak Aktif';

                      return (
                        <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors align-top">
                          <td className="py-3.5 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {doc.nomorSurat || '-'}
                            </div>
                            <div className="text-[11px] font-medium text-[#0B4635] mt-0.5">
                              {doc.jenisPerjalanan || 'Perjalanan Dinas'}
                            </div>
                            <div className="text-xs text-slate-500 mt-1 tabular-nums">
                              {formatTanggalIndo(doc.tanggalSurat)}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              {formatRentangTanggalIndo(doc.tanggalMulai, doc.tanggalSelesai)} · Dibuat {formatDateTimeId(doc.createdAt)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            {doc.bidangPembuat ? (
                              <span className="inline-block px-2.5 py-1 text-xs font-medium text-[#0B4635] bg-emerald-50/70 border border-emerald-200/80 rounded-lg leading-snug">
                                {doc.bidangPembuat}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">Belum ditentukan</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-semibold text-slate-900">
                              {doc.pegawai.map((p) => p.nama).join(', ') || '-'}
                            </div>
                            <div className="text-slate-500 mt-1">
                              Pembuat: <span className="font-medium text-slate-700">{doc.ownerName || 'Pengguna SPD'}</span>
                            </div>
                            <div className="text-slate-500 tabular-nums mt-0.5">
                              Total: <span className="font-medium text-slate-700">Rp {formatNominal(getDocumentTotalBiaya(doc))}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-medium text-slate-900 line-clamp-2">
                              {doc.tujuan}
                            </div>
                            <div className="text-slate-500 mt-1 line-clamp-2">
                              {doc.dalamRangka}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1.5">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                                  isInactive
                                    ? 'bg-red-50 text-red-800 border-red-200'
                                    : 'bg-emerald-50 text-[#0B4635] border-emerald-200'
                                }`}
                              >
                                {isInactive ? (
                                  <Ban className="w-3.5 h-3.5 text-red-600 shrink-0" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                                {lifecycle}
                              </span>

                              {isInactive && (
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  Nonaktif: {formatDateTimeId(doc.inactiveAt)}
                                </div>
                              )}

                              {reqState === 'Menunggu Persetujuan Admin' && (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded-md">
                                  <Clock className="w-3 h-3 text-amber-700" />
                                  Menunggu Persetujuan Admin
                                </div>
                              )}

                              {reqState === 'Ditolak' && (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                                  <AlertCircle className="w-3 h-3 text-slate-500" />
                                  Ditolak: {doc.statusRequest?.rejectionNote || '-'}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="grid grid-cols-2 gap-1.5 w-[228px] ml-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewTarget(doc);
                                  setPreviewDocType('spt');
                                }}
                                className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5 shrink-0" />
                                Detail
                              </button>

                              <button
                                type="button"
                                disabled={busyDocId === doc.id}
                                onClick={() => onEditDocument(doc)}
                                title="Edit dokumen secara langsung sebagai Administrator"
                                className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-medium text-[#0B4635] bg-emerald-50/80 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5 shrink-0" />
                                Edit
                              </button>

                              {isInactive ? (
                                <button
                                  type="button"
                                  disabled={busyDocId === doc.id}
                                  onClick={() => void handleReactivate(doc)}
                                  title="Aktifkan Kembali Dokumen"
                                  className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  Aktifkan
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyDocId === doc.id}
                                  onClick={() => void handleDeactivate(doc)}
                                  className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <Ban className="w-3.5 h-3.5 shrink-0" />
                                  Nonaktifkan
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={busyDocId === doc.id}
                                onClick={() => setDeleteTarget(doc)}
                                title="Hapus dokumen secara permanen sebagai Administrator"
                                className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* B2. MANAJEMEN AKUN PENGGUNA BIDANG (KHUSUS ADMIN)                 */}
      {/* ================================================================= */}
      {activeSection === 'admin-users' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                  placeholder="Cari username, nama lengkap, atau bidang..."
                  className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <select
                value={userBidangFilter}
                onChange={(e) => setUserBidangFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[230px]"
              >
                <option value="ALL">Semua Bidang ({users.length})</option>
                {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                value={userStatusFilter}
                onChange={(e) =>
                  setUserStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                }
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="all">Semua Status</option>
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </select>
            </div>

            <button
              type="button"
              onClick={openCreateUserModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Tambah Akun Bidang
            </button>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4 min-w-[140px]">Username</th>
                    <th className="py-3 px-4 min-w-[180px]">Nama Lengkap</th>
                    <th className="py-3 px-4 min-w-[220px]">Bidang Kerja</th>
                    <th className="py-3 px-4 min-w-[120px]">Status Akun</th>
                    <th className="py-3 px-4 min-w-[155px]">Login Terakhir</th>
                    <th className="py-3 px-4 text-right min-w-[240px]">Kontrol Akun</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-xs">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-sm text-slate-500">
                        <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        {users.length === 0
                          ? 'Belum ada akun pengguna bidang terdaftar. Klik "Tambah Akun Bidang" untuk membuat akun per bidang.'
                          : 'Tidak ada akun pengguna yang cocok dengan filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u, idx) => (
                      <tr key={u.id} className="hover:bg-slate-50/70 transition-colors align-middle">
                        <td className="py-3.5 px-4 text-slate-400 tabular-nums">{idx + 1}</td>
                        <td className="py-3.5 px-4">
                          <div className="font-mono font-semibold text-slate-900">
                            {u.username}
                          </div>
                          {u.googleEmail && (
                            <div className="text-[11px] text-emerald-800 mt-0.5 font-normal break-all">
                              {u.googleEmail}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-900">{u.fullName}</td>
                        <td className="py-3.5 px-4">
                          <span className="inline-block px-2.5 py-1 text-xs font-medium text-[#0B4635] bg-emerald-50/70 border border-emerald-200/80 rounded-lg">
                            {u.bidang}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                              u.isActive
                                ? 'bg-emerald-50 text-[#0B4635] border-emerald-200'
                                : 'bg-red-50 text-red-800 border-red-200'
                            }`}
                          >
                            {u.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 tabular-nums">
                          {formatDateTimeId(u.lastLoginAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              disabled={busyUserId === u.id}
                              onClick={() => openEditUserModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B4635] bg-emerald-50/80 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit / Bidang
                            </button>
                            <button
                              type="button"
                              disabled={busyUserId === u.id}
                              onClick={() => void handleToggleStatusClick(u)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border disabled:opacity-50 ${
                                u.isActive
                                  ? 'text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100'
                                  : 'text-white bg-[#0B4635] border-[#0B4635] hover:bg-[#083528]'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              disabled={busyUserId === u.id}
                              onClick={() => setDeleteUserTarget(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* C. MANAJEMEN DATABASE EXCEL (KHUSUS ADMIN)                        */}
      {/* ================================================================= */}
      {activeSection === 'admin-excel' && (
        <div className="space-y-4">
          {/* Panel Kontrol Ekspor & Impor Excel Terstruktur */}
          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            {/* Header Panel + Tombol Utama */}
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0B4635] flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                    Pusat Ekspor &amp; Impor Database Excel
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Kelola ekspor Excel seluruh bidang maupun per bidang (.xlsx) serta impor data SPD ke database utama.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isExcelBusy}
                onClick={() => void handleAdminExportClick('ALL')}
                className="h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                {isExcelBusy ? 'Memproses...' : 'Ekspor Seluruh Bidang'}
              </button>
            </div>

            {/* Dua Kelompok Kontrol Sejajar: Ekspor Bidang & Impor File */}
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
              {/* Kelompok Ekspor Per Bidang */}
              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="excel-export-bidang"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Ekspor Berdasarkan Bidang Tertentu
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {computedBidangSummary.counts[selectedExportBidang]?.total || 0} dokumen
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <select
                    id="excel-export-bidang"
                    value={selectedExportBidang}
                    onChange={(e) =>
                      setSelectedExportBidang(e.target.value as BidangPembuatSpd)
                    }
                    className="h-9 flex-1 px-3 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                  >
                    {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b} ({computedBidangSummary.counts[b]?.total || 0} dokumen)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isExcelBusy}
                    onClick={() => void handleAdminExportClick(selectedExportBidang)}
                    className="h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileDown className="w-4 h-4 shrink-0" />
                    Ekspor Bidang
                  </button>
                </div>
              </div>

              {/* Kelompok Impor Database Excel */}
              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="excel-import-bidang"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Impor Database Excel ke Server
                  </label>
                  <span className="text-[11px] text-slate-400">.xlsx / .xls / .csv</span>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <select
                    id="excel-import-bidang"
                    value={importDefaultBidang}
                    onChange={(e) =>
                      setImportDefaultBidang(e.target.value as BidangPembuatSpd)
                    }
                    className="h-9 flex-1 px-3 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                    title="Bidang default jika baris Excel tidak memiliki kolom Bidang Pembuat"
                  >
                    {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        Default: {b}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handleAdminImportFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isExcelBusy}
                    onClick={() => excelInputRef.current?.click()}
                    className="h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileUp className="w-4 h-4 shrink-0" />
                    Impor File Excel
                  </button>
                </div>
              </div>
            </div>

            {/* Keterangan Format Ringkas */}
            <div className="px-5 py-3 bg-slate-50/80 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                <strong className="text-slate-700">Format Ekspor:</strong> Sheet DATA SPD memuat kolom{' '}
                <strong className="text-slate-700">STATUS DOKUMEN</strong> (AKTIF / TIDAK AKTIF) &amp;{' '}
                <strong className="text-slate-700">BIDANG / BAGIAN PEMBUAT SPD</strong> dengan filter otomatis.
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-300">
                |
              </span>
              <span>
                <strong className="text-slate-700">Validasi Impor:</strong> Anti-duplikasi otomatis &amp; sinkron langsung ke seluruh daftar.
              </span>
            </div>
          </div>

          {/* Panel Sinkronisasi Cloud Firestore, Migrasi Data Lama & Backup Berkala */}
          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0B4635] flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                    Cloud Firestore, Migrasi Data Lama &amp; Backup Berkala
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {firebaseConnected
                      ? `Terhubung ke Cloud Firestore sebagai ${firebaseEmail || 'Admin'}. ${
                          migrationStatus?.migratedAt
                            ? `Migrasi selesai (${migrationStatus.migratedCount} data dipindahkan pada ${formatDateTimeId(migrationStatus.migratedAt)}).`
                            : 'Siap melakukan sinkronisasi data lama ke Firebase.'
                        }`
                      : 'Hubungkan akun Google Admin untuk mengaktifkan sinkronisasi langsung & backup Cloud Firestore.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!firebaseConnected && onConnectFirebaseAdmin ? (
                  <button
                    type="button"
                    disabled={cloudActionBusy}
                    onClick={async () => {
                      setCloudActionBusy(true);
                      try {
                        await onConnectFirebaseAdmin();
                      } finally {
                        setCloudActionBusy(false);
                      }
                    }}
                    className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Cloud className="w-4 h-4" />
                    {cloudActionBusy ? 'Menghubungkan...' : 'Hubungkan Google Firebase'}
                  </button>
                ) : (
                  <>
                    {onRunLegacyMigration && (
                      <button
                        type="button"
                        disabled={cloudActionBusy}
                        onClick={async () => {
                          setCloudActionBusy(true);
                          try {
                            await onRunLegacyMigration();
                          } finally {
                            setCloudActionBusy(false);
                          }
                        }}
                        className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${cloudActionBusy ? 'animate-spin' : ''}`} />
                        Sinkronkan Data Lama → Firebase
                      </button>
                    )}
                    {onCreateCloudBackup && (
                      <button
                        type="button"
                        disabled={cloudActionBusy}
                        onClick={async () => {
                          setCloudActionBusy(true);
                          try {
                            await onCreateCloudBackup();
                          } finally {
                            setCloudActionBusy(false);
                          }
                        }}
                        className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        Backup Cloud &amp; Unduh JSON
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {backups.length > 0 && (
              <div className="px-5 py-3 bg-slate-50/70 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Riwayat Snapshot Backup Cloud Firestore Terbaru
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {backups.slice(0, 3).map((bk) => (
                    <div
                      key={bk.id}
                      className="bg-white border border-slate-200/80 rounded-lg px-3 py-2 text-xs space-y-0.5"
                    >
                      <div className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                        {bk.id}
                      </div>
                      <div className="text-[11px] text-slate-600 tabular-nums">
                        {bk.totalDocuments} SPD · {bk.totalUsers} Akun · {bk.totalPegawai} Pegawai
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {formatDateTimeId(bk.createdAt)} · {bk.createdBy}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Toolbar Pencarian & Filter Database */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchDoc}
                onChange={(e) => setSearchDoc(e.target.value)}
                placeholder="Cari nomor surat, bidang pembuat, pegawai, tujuan, atau kegiatan..."
                className="h-9 w-full pl-9 pr-8 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
              {searchDoc && (
                <button
                  type="button"
                  onClick={() => setSearchDoc('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <label htmlFor="excel-bidang-filter" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                  Bidang:
                </label>
                <select
                  id="excel-bidang-filter"
                  value={docBidangFilter}
                  onChange={(e) => setDocBidangFilter(e.target.value)}
                  className="h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[220px] focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                >
                  <option value="ALL">Semua Bidang ({documents.length})</option>
                  {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b} ({computedBidangSummary.counts[b]?.total || 0})
                    </option>
                  ))}
                  {computedBidangSummary.unassigned > 0 && (
                    <option value="UNASSIGNED">
                      Belum Ada Bidang ({computedBidangSummary.unassigned})
                    </option>
                  )}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="excel-status-filter" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                  Status:
                </label>
                <select
                  id="excel-status-filter"
                  value={docFilter}
                  onChange={(e) => setDocFilter(e.target.value as AdminDocFilter)}
                  className="h-9 px-3 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                >
                  <option value="all">Semua Status ({documents.length})</option>
                  <option value="aktif">Aktif ({stats.aktif})</option>
                  <option value="tidak-aktif">Tidak Aktif ({stats.tidakAktif})</option>
                  <option value="pending">Menunggu ({stats.pending})</option>
                  <option value="rejected">Ditolak</option>
                </select>
              </div>

              {(searchDoc || docBidangFilter !== 'ALL' || docFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDoc('');
                    setDocBidangFilter('ALL');
                    setDocFilter('all');
                  }}
                  className="h-9 inline-flex items-center gap-1 px-3 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}

              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap pl-1">
                {filteredAdminDocs.length} dari {documents.length} data
              </span>
            </div>
          </div>

          {/* Tabel Database SPD Admin */}
          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 w-12 text-center">No</th>
                    <th className="py-3 px-4 min-w-[195px]">Nomor &amp; Tanggal</th>
                    <th className="py-3 px-4 min-w-[180px]">Bidang Pembuat SPD</th>
                    <th className="py-3 px-4 min-w-[195px]">Pegawai &amp; Biaya</th>
                    <th className="py-3 px-4 min-w-[210px]">Tujuan &amp; Kegiatan</th>
                    <th className="py-3 px-4 w-[150px]">Status Dokumen</th>
                    <th className="py-3 px-4 text-right w-[252px]">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-sm">
                  {filteredAdminDocs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-sm text-slate-500 space-y-2">
                        <div>Tidak ada data database SPD yang cocok dengan filter saat ini.</div>
                        {(searchDoc || docBidangFilter !== 'ALL' || docFilter !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchDoc('');
                              setDocBidangFilter('ALL');
                              setDocFilter('all');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Tampilkan Semua Data
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredAdminDocs.map((doc, idx) => {
                      const lifecycle = doc.docStatus || 'Aktif';
                      const reqState = doc.statusRequest?.state || 'none';
                      const isInactive = lifecycle === 'Tidak Aktif';

                      return (
                        <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors align-top">
                          <td className="py-3.5 px-4 text-xs text-slate-400 tabular-nums text-center">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {doc.nomorSurat || '-'}
                            </div>
                            <div className="text-[11px] font-medium text-[#0B4635] mt-0.5">
                              {doc.jenisPerjalanan || 'Perjalanan Dinas'}
                            </div>
                            <div className="text-xs text-slate-500 mt-1 tabular-nums">
                              {formatTanggalIndo(doc.tanggalSurat)}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              {formatRentangTanggalIndo(doc.tanggalMulai, doc.tanggalSelesai)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            {doc.bidangPembuat ? (
                              <span className="inline-block px-2.5 py-1 text-xs font-medium text-[#0B4635] bg-emerald-50/70 border border-emerald-200/80 rounded-lg leading-snug">
                                {doc.bidangPembuat}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">Belum ditentukan</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-semibold text-slate-900">
                              {doc.pegawai.map((p) => p.nama).join(', ') || '-'}
                            </div>
                            <div className="text-slate-500 mt-1">
                              Pembuat:{' '}
                              <span className="font-medium text-slate-700">
                                {doc.ownerName || 'Pengguna SPD'}
                              </span>
                            </div>
                            <div className="text-slate-600 tabular-nums mt-0.5">
                              Total:{' '}
                              <span className="font-semibold text-slate-800">
                                Rp {formatNominal(getDocumentTotalBiaya(doc))}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-medium text-slate-900 line-clamp-2">
                              {doc.tujuan}
                            </div>
                            <div className="text-slate-500 mt-1 line-clamp-2">
                              {doc.dalamRangka}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1.5">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                                  isInactive
                                    ? 'bg-red-50 text-red-800 border-red-200'
                                    : 'bg-emerald-50 text-[#0B4635] border-emerald-200'
                                }`}
                              >
                                {isInactive ? (
                                  <Ban className="w-3.5 h-3.5 text-red-600 shrink-0" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                                {lifecycle}
                              </span>

                              {reqState === 'Menunggu Persetujuan Admin' && (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded-md">
                                  <Clock className="w-3 h-3 text-amber-700 shrink-0" />
                                  Menunggu Admin
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="grid grid-cols-2 gap-1.5 w-[228px] ml-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewTarget(doc);
                                  setPreviewDocType('spt');
                                }}
                                className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5 shrink-0" />
                                Detail
                              </button>
                              <button
                                type="button"
                                disabled={busyDocId === doc.id}
                                onClick={() => onEditDocument(doc)}
                                title="Edit dokumen secara langsung sebagai Administrator"
                                className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-medium text-[#0B4635] bg-emerald-50/80 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5 shrink-0" />
                                Edit
                              </button>
                              {isInactive ? (
                                <button
                                  type="button"
                                  disabled={busyDocId === doc.id}
                                  onClick={() => void handleReactivate(doc)}
                                  title="Aktifkan Kembali Dokumen"
                                  className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  Aktifkan
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyDocId === doc.id}
                                  onClick={() => void handleDeactivate(doc)}
                                  className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <Ban className="w-3.5 h-3.5 shrink-0" />
                                  Nonaktifkan
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyDocId === doc.id}
                                onClick={() => setDeleteTarget(doc)}
                                title="Hapus dokumen secara permanen sebagai Administrator"
                                className="h-8 inline-flex items-center justify-center gap-1 px-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* D. RIWAYAT AKTIVITAS & AUDIT LOG                                  */}
      {/* ================================================================= */}
      {activeSection === 'admin-logs' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-col lg:flex-row items-stretch lg:items-center gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchLog}
                onChange={(e) => setSearchLog(e.target.value)}
                placeholder="Cari log berdasarkan nomor surat, bidang, dokumen, pengaju, admin, atau keterangan..."
                className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="log-action-filter" className="text-xs font-medium text-slate-500">
                Jenis Aktivitas:
              </label>
              <select
                id="log-action-filter"
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              >
                <option value="all">Semua Aktivitas ({auditLogs.length})</option>
                <option value="LOGIN_BERHASIL">Login Pengguna Bidang</option>
                <option value="TAMBAH_DOKUMEN">Tambah Dokumen Baru</option>
                <option value="UBAH_DOKUMEN">Perubahan Dokumen</option>
                <option value="EKSPOR_EXCEL_USER">Ekspor Excel Bidang (User)</option>
                <option value="EKSPOR_EXCEL_ADMIN">Ekspor Excel (Admin)</option>
                <option value="PENGAJUAN_NONAKTIF">Pengajuan Tidak Aktif</option>
                <option value="DISETUJUI_NONAKTIF">Disetujui Tidak Aktif</option>
                <option value="DITOLAK_NONAKTIF">Pengajuan Ditolak</option>
                <option value="AKTIFKAN_KEMBALI">Diaktifkan Kembali</option>
                <option value="NONAKTIF_ADMIN">Dinonaktifkan Admin</option>
                <option value="EDIT_ADMIN">Diedit Langsung Admin</option>
                <option value="HAPUS_ADMIN">Dihapus Permanen Admin</option>
                <option value="IMPOR_EXCEL_ADMIN">Impor Database Excel Admin</option>
                <option value="KELOLA_AKUN_ADMIN">Pengelolaan Akun Pengguna</option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 min-w-[155px]">Waktu Tindakan</th>
                    <th className="py-3 px-4 min-w-[180px]">Aktivitas</th>
                    <th className="py-3 px-4 min-w-[220px]">Dokumen</th>
                    <th className="py-3 px-4 min-w-[170px]">Pengaju &amp; Waktu Pengajuan</th>
                    <th className="py-3 px-4 min-w-[160px]">Perubahan Status</th>
                    <th className="py-3 px-4 min-w-[160px]">Pelaku (Admin/Sistem)</th>
                    <th className="py-3 px-4 min-w-[220px]">Keterangan / Alasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-xs">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-sm text-slate-500">
                        <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        Belum ada catatan riwayat perubahan status dokumen.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors align-top">
                        <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTimeId(log.actedAt)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-md font-semibold ${
                              log.action === 'DISETUJUI_NONAKTIF' ||
                              log.action === 'NONAKTIF_ADMIN' ||
                              log.action === 'HAPUS_ADMIN'
                                ? 'bg-red-50 text-red-800 border border-red-200'
                                : log.action === 'AKTIFKAN_KEMBALI'
                                ? 'bg-emerald-50 text-[#0B4635] border border-emerald-200'
                                : log.action === 'EDIT_ADMIN' || log.action === 'IMPOR_EXCEL_ADMIN'
                                ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                : log.action === 'PENGAJUAN_NONAKTIF'
                                ? 'bg-amber-50 text-amber-900 border border-amber-200'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {ACTION_LABEL[log.action] || log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-900">
                            {log.nomorSurat}
                          </div>
                          <div className="text-slate-500 mt-0.5 line-clamp-2">
                            {log.documentName}
                          </div>
                          {log.bidang && (
                            <div className="mt-1">
                              <span className="inline-block px-2 py-0.5 text-[10px] font-medium text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded">
                                {log.bidang}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{log.requestedBy}</div>
                          <div className="text-slate-400 tabular-nums mt-0.5">
                            {formatDateTimeId(log.requestedAt)}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-semibold">
                          <span
                            className={
                              log.statusBefore === 'Aktif' ? 'text-emerald-700' : 'text-red-700'
                            }
                          >
                            {log.statusBefore}
                          </span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span
                            className={
                              log.statusAfter === 'Aktif' ? 'text-emerald-700' : 'text-red-700'
                            }
                          >
                            {log.statusAfter}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{log.actorName}</div>
                          <div className="text-[11px] text-slate-500">{log.actorRole}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{log.note || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* E. UBAH PASSWORD ADMIN                                            */}
      {/* ================================================================= */}
      {activeSection === 'admin-password' && (
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="bg-white border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-[#0B4635] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Pengaturan Password Akun Administrator
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Perbarui password login Admin secara mandiri. Username dan identitas akun Admin, 4 akun bidang, serta seluruh dokumen SPD tetap dipertahankan.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg self-start sm:self-center shrink-0">
                <Lock className="w-3 h-3" />
                Terenkripsi di Database
              </span>
            </div>

            <form
              onSubmit={(e) => void handleSubmitAdminPasswordChange(e)}
              className="p-5 sm:p-6 space-y-5"
            >
              {passwordChangeError && (
                <div
                  role="alert"
                  className="px-4 py-3 text-xs text-red-900 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{passwordChangeError}</span>
                </div>
              )}

              {passwordChangeSuccess && (
                <div
                  role="status"
                  className="px-4 py-3 text-xs text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#0B4635] shrink-0 mt-0.5" />
                  <span>{passwordChangeSuccess}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-old-password"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Password Lama <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="admin-old-password"
                      type={showOldAdminPassword ? 'text' : 'password'}
                      value={oldAdminPassword}
                      onChange={(e) => {
                        setOldAdminPassword(e.target.value);
                        if (passwordChangeError) setPasswordChangeError('');
                        if (passwordChangeSuccess) setPasswordChangeSuccess('');
                      }}
                      autoComplete="current-password"
                      placeholder="Masukkan password admin saat ini"
                      className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOldAdminPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
                      aria-label={
                        showOldAdminPassword
                          ? 'Sembunyikan password lama'
                          : 'Tampilkan password lama'
                      }
                    >
                      {showOldAdminPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="admin-new-password"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Password Baru <span className="text-red-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="admin-new-password"
                        type={showNewAdminPassword ? 'text' : 'password'}
                        value={newAdminPassword}
                        onChange={(e) => {
                          setNewAdminPassword(e.target.value);
                          if (passwordChangeError) setPasswordChangeError('');
                          if (passwordChangeSuccess) setPasswordChangeSuccess('');
                        }}
                        autoComplete="new-password"
                        placeholder="Minimal 8 karakter kuat"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewAdminPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
                        aria-label={
                          showNewAdminPassword
                            ? 'Sembunyikan password baru'
                            : 'Tampilkan password baru'
                        }
                      >
                        {showNewAdminPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-confirm-password"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Konfirmasi Password Baru <span className="text-red-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="admin-confirm-password"
                        type={showConfirmAdminPassword ? 'text' : 'password'}
                        value={confirmNewAdminPassword}
                        onChange={(e) => {
                          setConfirmNewAdminPassword(e.target.value);
                          if (passwordChangeError) setPasswordChangeError('');
                          if (passwordChangeSuccess) setPasswordChangeSuccess('');
                        }}
                        autoComplete="new-password"
                        placeholder="Ketik ulang password baru"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmAdminPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
                        aria-label={
                          showConfirmAdminPassword
                            ? 'Sembunyikan konfirmasi password baru'
                            : 'Tampilkan konfirmasi password baru'
                        }
                      >
                        {showConfirmAdminPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Indikator Kompleksitas Password */}
              <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">
                  Ketentuan Keamanan Password Baru:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {[
                    {
                      ok: passwordChecks.minLength,
                      label: 'Minimal 8 karakter (maks. 100)',
                    },
                    { ok: passwordChecks.hasUpper, label: 'Minimal 1 huruf besar (A-Z)' },
                    { ok: passwordChecks.hasLower, label: 'Minimal 1 huruf kecil (a-z)' },
                    { ok: passwordChecks.hasDigit, label: 'Minimal 1 angka (0-9)' },
                    {
                      ok: passwordChecks.hasSymbol,
                      label: 'Minimal 1 simbol (!@#$%^&*)',
                    },
                    {
                      ok: passwordChecks.matchesConfirm,
                      label: 'Konfirmasi password cocok',
                    },
                  ].map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
                        rule.ok
                          ? 'bg-emerald-50 border-emerald-200 text-[#0B4635] font-medium'
                          : 'bg-white border-slate-200 text-slate-500'
                      }`}
                    >
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          rule.ok ? 'text-[#0B4635]' : 'text-slate-300'
                        }`}
                      />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500">
                  Password baru langsung berlaku setelah disimpan dan bertahan meski aplikasi ditutup atau diperbarui.
                </p>
                <div className="flex items-center gap-2.5 ml-auto">
                  <button
                    type="button"
                    disabled={passwordChangeBusy}
                    onClick={handleResetPasswordForm}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={passwordChangeBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors shadow-xs"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {passwordChangeBusy ? 'Menyimpan...' : 'Simpan Password Baru'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Persetujuan */}
      {approveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-emerald-50/80 border-b border-emerald-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-emerald-950">
                Setujui Perubahan Status ke Tidak Aktif
              </h3>
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmApprove} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Dokumen <strong className="font-mono text-slate-900">{approveTarget.nomorSurat}</strong> akan diubah menjadi <strong className="text-slate-900">Tidak Aktif</strong> dan tetap tersimpan di Daftar Dokumen Admin dalam mode baca (View Only) hingga diaktifkan kembali atau dihapus manual oleh Admin.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Admin (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="Contoh: Disetujui sesuai permintaan pembatalan kegiatan."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setApproveTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyDocId === approveTarget.id}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors"
                >
                  {busyDocId === approveTarget.id ? 'Memproses...' : 'Ya, Setujui Penonaktifan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Penolakan dengan Alasan Wajib */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-red-50/80 border-b border-red-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-red-950">
                Tolak Pengajuan Perubahan Status
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReject} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Jika ditolak, dokumen <strong className="font-mono text-slate-900">{rejectTarget.nomorSurat}</strong> akan tetap berstatus <strong className="text-slate-900">Aktif</strong> dan pengguna dapat melihat alasan penolakan Anda.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alasan / Catatan Penolakan <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Tuliskan alasan penolakan untuk diketahui pengguna..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyDocId === rejectTarget.id}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  {busyDocId === rejectTarget.id ? 'Memproses...' : 'Tolak Pengajuan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detail Pratinjau Dokumen Admin */}
      {previewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-5xl max-h-[92vh] bg-white border border-slate-200/80 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Detail Dokumen Admin — {previewTarget.nomorSurat || '-'}
                </h3>
                <p className="text-xs text-slate-500">
                  Status: {previewTarget.docStatus || 'Aktif'}
                  {previewTarget.bidangPembuat ? ` · ${previewTarget.bidangPembuat}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['spt', 'sppd', 'rincian', 'kuitansi'] as DocumentType[]).map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setPreviewDocType(dt)}
                    className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      previewDocType === dt
                        ? 'bg-[#0B4635] text-white font-semibold'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {dt === 'spt'
                      ? 'Surat Tugas'
                      : dt === 'sppd'
                      ? 'Lembar SPD'
                      : dt === 'rincian'
                      ? 'Rincian Biaya'
                      : 'Kuitansi'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const target = previewTarget;
                    setPreviewTarget(null);
                    onEditDocument(target);
                  }}
                  className="ml-2 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Dokumen
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(previewTarget)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="ml-1 p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-200/70 p-6 flex justify-center">
              {previewDocType === 'spt' && (
                <SpdDocumentPreview document={previewTarget} settings={settings} scale={0.85} />
              )}
              {previewDocType === 'sppd' && (
                <SppdDocumentPreview
                  document={previewTarget}
                  settings={settings}
                  pegawaiIndex={0}
                  scale={0.85}
                />
              )}
              {previewDocType === 'rincian' && (
                <RincianDocumentPreview
                  document={previewTarget}
                  settings={settings}
                  pegawaiIndex={0}
                  scale={0.85}
                />
              )}
              {previewDocType === 'kuitansi' && (
                <KuitansiDocumentPreview document={previewTarget} settings={settings} scale={0.85} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Dokumen Permanen oleh Admin */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-modal-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-red-50/80 border-b border-red-200 flex items-center justify-between">
              <h3
                id="admin-delete-modal-title"
                className="text-sm font-semibold text-red-950 flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4 text-red-700" />
                Konfirmasi Hapus Dokumen Permanen
              </h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/60"
                aria-label="Tutup konfirmasi hapus"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Apakah Anda yakin ingin menghapus dokumen ini secara permanen? Tindakan ini tidak dapat dibatalkan — dokumen beserta seluruh komponen terkait (<strong className="text-slate-900">Rincian Biaya, Kuitansi, data pegawai perjalanan, dan dokumen pendukung</strong>) akan langsung dihapus dari <strong className="text-slate-900">Database Utama</strong>, <strong className="text-slate-900">Daftar Dokumen Admin</strong>, dan <strong className="text-slate-900">Daftar Dokumen Pengguna</strong>.
              </p>

              <div className="bg-slate-50/80 border border-slate-200/80 rounded-lg p-3.5 text-xs space-y-1.5">
                <div>
                  <span className="text-slate-500">Nomor Surat: </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {deleteTarget.nomorSurat || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Status Saat Ini: </span>
                  <span
                    className={`font-semibold ${
                      deleteTarget.docStatus === 'Tidak Aktif'
                        ? 'text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {deleteTarget.docStatus || 'Aktif'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Kegiatan: </span>
                  <span className="font-medium text-slate-900">
                    {deleteTarget.dalamRangka || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Pembuat: </span>
                  <span className="font-medium text-slate-900">
                    {deleteTarget.ownerName || 'Pengguna SPD'}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyDocId === deleteTarget.id}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyDocId === deleteTarget.id}
                  onClick={() => void handleConfirmDelete()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  {busyDocId === deleteTarget.id ? 'Menghapus...' : 'Ya, Hapus Permanen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Akun Pengguna Bidang */}
      {userModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingUser ? `Edit Akun — ${editingUser.username}` : 'Tambah Akun Pengguna Bidang'}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitUserModal} className="p-5 space-y-3.5">
              {userFormError && (
                <div className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {userFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bidang Kerja <span className="text-red-600">*</span>
                </label>
                <select
                  value={formBidang}
                  onChange={(e) => setFormBidang(e.target.value as BidangPembuatSpd)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                >
                  {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    placeholder="cth: perdagangan1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Lengkap <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formFullName}
                    onChange={(e) => setFormFullName(e.target.value)}
                    placeholder="Nama petugas bidang"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Google Firebase (Opsional — untuk Login Google)
                </label>
                <input
                  type="email"
                  value={formGoogleEmail}
                  onChange={(e) => setFormGoogleEmail(e.target.value)}
                  placeholder="cth: pegawai.bidang@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Jika diisi, petugas bidang dapat langsung masuk memakai tombol Akun Google di halaman login.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editingUser
                    ? 'Kata Sandi Baru (Kosongkan jika tidak diubah)'
                    : 'Kata Sandi (Min. 6 Karakter)'}{' '}
                  {!editingUser && <span className="text-red-600">*</span>}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder={editingUser ? 'Opsional untuk reset sandi' : 'Minimal 6 karakter'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0B4635] focus:ring-[#0B4635]"
                />
                <span>Akun Aktif (dapat login dan mengakses dokumen bidangnya)</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={userFormBusy}
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userFormBusy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50"
                >
                  {userFormBusy
                    ? 'Menyimpan...'
                    : editingUser
                    ? 'Simpan Perubahan'
                    : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Akun Pengguna */}
      {deleteUserTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-red-50/80 border-b border-red-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-red-950 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-700" />
                Hapus Akun Pengguna Bidang
              </h3>
              <button
                type="button"
                onClick={() => setDeleteUserTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-600">
              <p className="leading-relaxed">
                Akun <strong className="font-mono text-slate-900">{deleteUserTarget.username}</strong> ({deleteUserTarget.fullName} — <strong className="text-slate-900">{deleteUserTarget.bidang}</strong>) akan dihapus dan sesi aktifnya langsung diputus. Dokumen SPD yang sudah dibuat tetap tersimpan aman di database.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busyUserId === deleteUserTarget.id}
                  onClick={() => setDeleteUserTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyUserId === deleteUserTarget.id}
                  onClick={() => void handleConfirmDeleteUser()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                >
                  {busyUserId === deleteUserTarget.id ? 'Menghapus...' : 'Ya, Hapus Akun'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
