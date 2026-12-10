import React, { useMemo, useState } from 'react';
import {
  Search,
  Eye,
  Pencil,
  Copy,
  FileDown,
  Plus,
  X,
  Bell,
  CheckCheck,
  Clock,
  ShieldCheck,
  SlidersHorizontal,
  AlertCircle,
  CheckCircle2,
  Ban,
  Building2,
  FileSpreadsheet,
  KeyRound,
} from 'lucide-react';
import {
  AuthUser,
  BIDANG_PEMBUAT_OPTIONS,
  DocumentType,
  KopSettings,
  SpdDocument,
  UserNotificationItem,
} from '../types/spd';
import { formatRentangTanggalIndo, formatTanggalIndo } from '../utils/dateFormat';
import { downloadSpdPdf } from '../utils/pdfExport';
import { getDocumentTotalBiaya } from '../utils/storage';
import { formatNominal } from '../utils/terbilang';
import { getUserIdentity, saveUserName } from '../utils/userIdentity';

interface SpdListProps {
  documents: SpdDocument[];
  settings: KopSettings;
  activeDocType: DocumentType;
  currentUser?: AuthUser | null;
  isAdmin?: boolean;
  notifications?: UserNotificationItem[];
  onMarkNotificationsRead?: () => void;
  onCreateNew: () => void;
  onEdit: (doc: SpdDocument) => void;
  onPreview: (doc: SpdDocument) => void;
  onDuplicate: (doc: SpdDocument) => void;
  onRequestStatusInactive: (
    docId: string,
    requestedBy: string,
    reason: string
  ) => Promise<void>;
  onExportExcel?: () => Promise<void>;
  onChangePassword?: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>;
  onNotify: (msg: string) => void;
}

type StatusFilterOption =
  | 'all'
  | 'aktif'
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

export const SpdList: React.FC<SpdListProps> = ({
  documents,
  settings,
  activeDocType,
  currentUser = null,
  isAdmin = false,
  notifications = [],
  onMarkNotificationsRead,
  onCreateNew,
  onEdit,
  onPreview,
  onDuplicate,
  onRequestStatusInactive,
  onExportExcel,
  onChangePassword,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('all');
  const [bidangFilter, setBidangFilter] = useState<string>('ALL');
  const [statusModalDoc, setStatusModalDoc] = useState<SpdDocument | null>(null);
  const [selectedTargetStatus, setSelectedTargetStatus] = useState<'Aktif' | 'Tidak Aktif'>(
    'Tidak Aktif'
  );
  const [requesterName, setRequesterName] = useState(
    () => currentUser?.fullName || getUserIdentity().userName
  );
  const [requestReason, setRequestReason] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Modal ubah kata sandi pengguna bidang
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSubmitting, setPwSubmitting] = useState(false);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );

  const visibleDocuments = useMemo(
    () => documents.filter((doc) => (doc.docStatus || 'Aktif') === 'Aktif'),
    [documents]
  );

  const pendingCount = useMemo(
    () =>
      visibleDocuments.filter(
        (d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin'
      ).length,
    [visibleDocuments]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleDocuments.filter((doc) => {
      const lifecycle = doc.docStatus || 'Aktif';
      const reqState = doc.statusRequest?.state || 'none';

      if (lifecycle !== 'Aktif') return false;
      if (isAdmin && bidangFilter !== 'ALL' && (doc.bidangPembuat || '') !== bidangFilter) {
        return false;
      }
      if (statusFilter === 'aktif' && lifecycle !== 'Aktif') return false;
      if (statusFilter === 'pending' && reqState !== 'Menunggu Persetujuan Admin')
        return false;
      if (statusFilter === 'rejected' && reqState !== 'Ditolak') return false;

      if (dateFilter) {
        const inRange =
          doc.tanggalMulai <= dateFilter &&
          (doc.tanggalSelesai || doc.tanggalMulai) >= dateFilter;
        if (!inRange) return false;
      }

      if (!q) return true;

      const tanggalTeks = formatRentangTanggalIndo(
        doc.tanggalMulai,
        doc.tanggalSelesai
      ).toLowerCase();
      const pegawaiMatch = doc.pegawai.some(
        (p) =>
          p.nama.toLowerCase().includes(q) ||
          p.nip.toLowerCase().includes(q) ||
          p.jabatan.toLowerCase().includes(q) ||
          p.pangkatGol.toLowerCase().includes(q)
      );

      return (
        pegawaiMatch ||
        doc.nomorSurat.toLowerCase().includes(q) ||
        (doc.bidangPembuat || '').toLowerCase().includes(q) ||
        doc.tujuan.toLowerCase().includes(q) ||
        doc.dalamRangka.toLowerCase().includes(q) ||
        (doc.jenisPerjalanan || '').toLowerCase().includes(q) ||
        (doc.ownerName || '').toLowerCase().includes(q) ||
        doc.tanggalMulai.includes(q) ||
        doc.tanggalSelesai.includes(q) ||
        tanggalTeks.includes(q)
      );
    });
  }, [visibleDocuments, query, dateFilter, statusFilter, isAdmin, bidangFilter]);

  const totalPegawaiRows = useMemo(
    () => filtered.reduce((acc, d) => acc + Math.max(d.pegawai.length, 1), 0),
    [filtered]
  );

  const handleDownloadPdf = async (doc: SpdDocument) => {
    setExportingPdfId(doc.id);
    try {
      await downloadSpdPdf(doc, settings, activeDocType, 0);
      onNotify(`File PDF (${doc.nomorSurat}) berhasil diunduh.`);
    } catch {
      onNotify('Terjadi kendala saat membuat file PDF.');
    } finally {
      setExportingPdfId(null);
    }
  };

  const openStatusModal = (doc: SpdDocument) => {
    setStatusModalDoc(doc);
    setSelectedTargetStatus('Tidak Aktif');
    setRequesterName(currentUser?.fullName || getUserIdentity().userName);
    setRequestReason('');
  };

  const handleExportExcelClick = async () => {
    if (!onExportExcel || isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      await onExportExcel();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengekspor data Excel bidang.'
      );
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleSubmitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangePassword || pwSubmitting) return;
    if (nextPw.length < 6) {
      setPwError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (nextPw !== confirmPw) {
      setPwError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setPwSubmitting(true);
    setPwError('');
    const result = await onChangePassword(currPw, nextPw);
    setPwSubmitting(false);
    if (result.ok) {
      setPwModalOpen(false);
      setCurrPw('');
      setNextPw('');
      setConfirmPw('');
      onNotify(result.message);
      return;
    }
    setPwError(result.message);
  };

  const handleSubmitStatusRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalDoc || submittingRequest) return;

    if (selectedTargetStatus === 'Aktif') {
      setStatusModalDoc(null);
      return;
    }

    const cleanRequester = saveUserName(requesterName);
    setSubmittingRequest(true);
    try {
      await onRequestStatusInactive(
        statusModalDoc.id,
        cleanRequester,
        requestReason.trim()
      );
      setStatusModalDoc(null);
      setRequestReason('');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Gagal mengajukan perubahan status dokumen.'
      );
    } finally {
      setSubmittingRequest(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Notifikasi Status Persetujuan Admin */}
      {unreadNotifications.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <Bell className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Pemberitahuan Perubahan Status Dokumen ({unreadNotifications.length})
              </span>
            </div>
            {onMarkNotificationsRead && (
              <button
                type="button"
                onClick={onMarkNotificationsRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/60 transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Tandai Sudah Dibaca
              </button>
            )}
          </div>
          <div className="divide-y divide-amber-200/70">
            {unreadNotifications.slice(0, 5).map((notif) => (
              <div key={notif.id} className="py-2 first:pt-0 last:pb-0 text-xs text-amber-950">
                <p className="font-medium">{notif.message}</p>
                {notif.note && (
                  <p className="text-amber-800 mt-0.5">
                    Catatan Admin: <span className="italic">{notif.note}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dashboard Bidang & Ringkasan */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0B4635] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
                  {currentUser
                    ? `Dashboard Bidang — ${currentUser.bidang}`
                    : 'Daftar Dokumen Perjalanan Dinas (SPD)'}
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                {currentUser ? (
                  <>
                    Masuk sebagai <strong className="text-slate-800">{currentUser.fullName}</strong>{' '}
                    (<span className="font-mono text-xs">{currentUser.username}</span>) · Menampilkan khusus dokumen aktif milik bidang Anda.
                  </>
                ) : (
                  'Mode Administrator — Menampilkan seluruh dokumen SPD aktif lintas bidang.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {currentUser && onChangePassword && (
              <button
                type="button"
                onClick={() => {
                  setPwError('');
                  setCurrPw('');
                  setNextPw('');
                  setConfirmPw('');
                  setPwModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Ubah Sandi
              </button>
            )}
            {onExportExcel && (
              <button
                type="button"
                disabled={isExportingExcel || visibleDocuments.length === 0}
                onClick={() => void handleExportExcelClick()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {isExportingExcel
                  ? 'Mengekspor...'
                  : currentUser
                  ? 'Ekspor Excel Bidang'
                  : 'Ekspor Excel'}
              </button>
            )}
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Buat SPD Baru
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
          <div className="px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl">
            <div className="text-[#0B4635] font-medium">Dokumen Aktif {currentUser ? 'Bidang' : ''}</div>
            <div className="text-lg font-semibold text-emerald-950 mt-0.5">{visibleDocuments.length}</div>
          </div>
          <div className="px-3.5 py-2.5 bg-amber-50/70 border border-amber-200/80 rounded-xl">
            <div className="text-amber-800 font-medium">Menunggu Persetujuan Admin</div>
            <div className="text-lg font-semibold text-amber-950 mt-0.5">{pendingCount}</div>
          </div>
          <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200/80 rounded-xl">
            <div className="text-slate-600 font-medium">Personel Ditugaskan (Tampil)</div>
            <div className="text-lg font-semibold text-slate-900 mt-0.5">{totalPegawaiRows}</div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-col lg:flex-row items-stretch lg:items-center gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari pegawai, NIP, nomor surat, tujuan, atau tanggal..."
            className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded"
              aria-label="Hapus pencarian"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <>
              <label htmlFor="filter-bidang" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                Bidang:
              </label>
              <select
                id="filter-bidang"
                value={bidangFilter}
                onChange={(e) => setBidangFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[230px] focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              >
                <option value="ALL">Semua Bidang</option>
                {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </>
          )}

          <label htmlFor="filter-status" className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Status:
          </label>
          <select
            id="filter-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilterOption)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
          >
            <option value="all">Semua Status (Aktif)</option>
            <option value="aktif">Aktif</option>
            <option value="pending">Menunggu Persetujuan Admin</option>
            <option value="rejected">Pengajuan Ditolak</option>
          </select>

          <label htmlFor="filter-date" className="text-xs font-medium text-slate-500 whitespace-nowrap ml-1">
            Tanggal:
          </label>
          <input
            id="filter-date"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
          />
          {(query || dateFilter || statusFilter !== 'all' || (isAdmin && bidangFilter !== 'ALL')) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDateFilter('');
                setStatusFilter('all');
                setBidangFilter('ALL');
              }}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Data Table / Empty States */}
      {visibleDocuments.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-12 text-center space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 className="text-base font-semibold text-slate-900">
            Belum Ada Dokumen Perjalanan Dinas
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Buat Surat Tugas / SPD baru untuk mulai mengelola dokumen perjalanan dinas.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Buat SPD Pertama
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 className="text-base font-semibold text-slate-900">
            Tidak Ditemukan Dokumen yang Cocok
          </h2>
          <p className="text-sm text-slate-500">
            Ubah kata kunci pencarian atau hapus filter untuk melihat seluruh dokumen yang tersedia.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 w-12">No</th>
                  <th className="py-3 px-4 min-w-[180px]">Nomor &amp; Tanggal Surat</th>
                  <th className="py-3 px-4 min-w-[185px]">Bidang Pembuat SPD</th>
                  <th className="py-3 px-4 min-w-[205px]">Pegawai Ditugaskan</th>
                  <th className="py-3 px-4 min-w-[215px]">Dalam Rangka &amp; Tujuan</th>
                  <th className="py-3 px-4 min-w-[185px]">Status Dokumen</th>
                  <th className="py-3 px-4 text-right min-w-[250px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {filtered.map((doc, idx) => {
                  const lifecycle = doc.docStatus || 'Aktif';
                  const reqState = doc.statusRequest?.state || 'none';
                  const isPending = reqState === 'Menunggu Persetujuan Admin';
                  const isRejected = reqState === 'Ditolak';
                  const isInactive = lifecycle === 'Tidak Aktif';

                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors align-top">
                      <td className="py-3.5 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {doc.nomorSurat || '-'}
                        </div>
                        <div className="text-[11px] font-medium text-[#0B4635] mt-0.5">
                          {doc.jenisPerjalanan || 'Perjalanan Dinas'}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 tabular-nums">
                          {formatTanggalIndo(doc.tanggalSurat)}
                          {doc.signature?.mode === 'image' && ' · TTD Digital'}
                          {doc.signature?.mode === 'qr' && ' · ${ttd_pengirim}'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          {formatRentangTanggalIndo(doc.tanggalMulai, doc.tanggalSelesai)} · Dibuat {formatDateTimeId(doc.createdAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {doc.bidangPembuat ? (
                          <span className="inline-block px-2.5 py-1 text-xs font-medium text-[#0B4635] bg-emerald-50/70 border border-emerald-200/80 rounded-lg leading-snug">
                            {doc.bidangPembuat}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Belum ditentukan</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-1.5">
                          {doc.pegawai.map((emp, eIdx) => (
                            <div key={emp.id || eIdx} className="text-xs">
                              <div className="font-medium text-slate-900">
                                {doc.pegawai.length > 1 ? `${eIdx + 1}. ` : ''}
                                {emp.nama}
                              </div>
                              <div className="text-slate-500 tabular-nums">
                                {emp.nip ? `NIP. ${emp.nip}` : 'Tanpa NIP'}
                                {emp.pangkatGol ? ` · ${emp.pangkatGol}` : ''}
                              </div>
                            </div>
                          ))}
                          <div className="text-[11px] text-slate-400 pt-0.5">
                            Pembuat: <span className="font-medium text-slate-600">{doc.ownerName || 'Pengguna SPD'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-900 line-clamp-2">
                          {doc.tujuan}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {doc.dalamRangka}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 tabular-nums">
                          {doc.alatAngkutan || 'Bus'} · <span className="font-medium text-slate-700">Rp {formatNominal(getDocumentTotalBiaya(doc))}</span>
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

                          {isPending && (
                            <div className="px-2.5 py-1.5 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg space-y-0.5">
                              <div className="flex items-center gap-1.5 font-semibold">
                                <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                <span>Menunggu Persetujuan Admin</span>
                              </div>
                              <div className="text-amber-800">
                                Pengajuan ke Tidak Aktif oleh {doc.statusRequest?.requestedBy || 'Pengguna'}
                              </div>
                            </div>
                          )}

                          {isInactive && (
                            <div className="px-2.5 py-1.5 text-[11px] text-red-900 bg-red-50/70 border border-red-200 rounded-lg space-y-0.5 tabular-nums">
                              <div className="font-semibold flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5 text-red-700 shrink-0" />
                                <span>Disetujui Tidak Aktif</span>
                              </div>
                              <div>Mulai Tidak Aktif: {formatDateTimeId(doc.inactiveAt)}</div>
                              <div className="font-semibold text-red-800 pt-0.5">
                                Mode Baca (View Only) — tidak dapat diedit
                              </div>
                            </div>
                          )}

                          {!isInactive && isRejected && (
                            <div className="px-2.5 py-1.5 text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5">
                              <div className="font-semibold flex items-center gap-1 text-slate-800">
                                <AlertCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span>Pengajuan Ditolak</span>
                              </div>
                              {doc.statusRequest?.rejectionNote && (
                                <div className="text-slate-600">
                                  Alasan: {doc.statusRequest.rejectionNote}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onPreview(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B4635] bg-emerald-50/80 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                            title="Pratinjau dan cetak dokumen"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Pratinjau
                          </button>
                          <button
                            type="button"
                            disabled={isInactive}
                            onClick={() => onEdit(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed disabled:bg-slate-100 transition-colors whitespace-nowrap"
                            title={
                              isInactive
                                ? 'Dokumen berstatus Tidak Aktif dan tidak dapat diedit'
                                : 'Edit dokumen'
                            }
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={exportingPdfId === doc.id}
                            onClick={() => handleDownloadPdf(doc)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                            title="Unduh langsung file PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(doc)}
                            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                            title="Duplikat dokumen"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isPending || isInactive}
                            onClick={() => openStatusModal(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                            title={
                              isPending
                                ? 'Pengajuan sedang menunggu persetujuan Admin'
                                : isInactive
                                ? 'Dokumen sudah berstatus Tidak Aktif'
                                : 'Ajukan perubahan status dokumen (Aktif / Tidak Aktif)'
                            }
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Ubah Status
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Pengajuan Perubahan Status Dokumen */}
      {statusModalDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900">
                  Pengajuan Perubahan Status Dokumen
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                  {statusModalDoc.nomorSurat || '-'} · {statusModalDoc.dalamRangka}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatusModalDoc(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitStatusRequest} className="p-5 space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Pilih Status Dokumen
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedTargetStatus('Aktif')}
                    className={`flex items-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg border text-left transition-colors ${
                      selectedTargetStatus === 'Aktif'
                        ? 'bg-emerald-50 border-[#0B4635] text-[#0B4635]'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Aktif (Tetap Aktif)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTargetStatus('Tidak Aktif')}
                    className={`flex items-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg border text-left transition-colors ${
                      selectedTargetStatus === 'Tidak Aktif'
                        ? 'bg-red-50 border-red-500 text-red-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Ban className="w-4 h-4 text-red-600 shrink-0" />
                    <span>Tidak Aktif (Ajukan)</span>
                  </button>
                </div>
              </div>

              {selectedTargetStatus === 'Tidak Aktif' ? (
                <>
                  <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-1">
                    <p className="font-semibold">Ketentuan Pengajuan Penonaktifan:</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-amber-900">
                      <li>
                        Dokumen tetap berstatus <strong>Aktif</strong> dan tampil di Daftar Dokumen Pengguna hingga disetujui oleh Administrator.
                      </li>
                      <li>
                        Setelah disetujui menjadi <strong>Tidak Aktif</strong>, dokumen otomatis dihilangkan dari Daftar Dokumen Pengguna, namun tetap tersimpan aman di Daftar Dokumen Admin dan tidak dihapus dari database.
                      </li>
                      <li>
                        Dokumen dapat diaktifkan kembali kapan saja oleh Administrator agar muncul kembali di Daftar Dokumen Pengguna, atau dihapus secara manual oleh Admin.
                      </li>
                    </ul>
                  </div>

                  <div>
                    <label
                      htmlFor="requester-name-input"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Nama Pengaju <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="requester-name-input"
                      type="text"
                      required
                      value={requesterName}
                      onChange={(e) => setRequesterName(e.target.value)}
                      placeholder="Masukkan nama petugas pengaju"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="request-reason-input"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Alasan Pengajuan Perubahan Status
                    </label>
                    <textarea
                      id="request-reason-input"
                      rows={3}
                      value={requestReason}
                      onChange={(e) => setRequestReason(e.target.value)}
                      placeholder="Contoh: Kegiatan dibatalkan / nomor surat ganda / diganti surat tugas baru"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                    />
                  </div>
                </>
              ) : (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                  Dokumen ini saat ini sudah berstatus <strong>Aktif</strong>. Klik Simpan untuk mempertahankan status aktif.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStatusModalDoc(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingRequest}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-50 transition-colors ${
                    selectedTargetStatus === 'Tidak Aktif'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-[#0B4635] hover:bg-[#083528]'
                  }`}
                >
                  {submittingRequest
                    ? 'Mengirim Pengajuan...'
                    : selectedTargetStatus === 'Tidak Aktif'
                    ? 'Kirim Pengajuan ke Admin'
                    : 'Tetap Aktif'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ubah Kata Sandi Akun Bidang */}
      {pwModalOpen && currentUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Ubah Kata Sandi Akun
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {currentUser.fullName} · {currentUser.bidang}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitPasswordChange} className="p-5 space-y-3.5">
              {pwError && (
                <div className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {pwError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Saat Ini <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={currPw}
                  onChange={(e) => setCurrPw(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Baru (Min. 6 Karakter) <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={nextPw}
                  onChange={(e) => setNextPw(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Konfirmasi Kata Sandi Baru <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={pwSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50"
                >
                  {pwSubmitting ? 'Menyimpan...' : 'Simpan Sandi Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

