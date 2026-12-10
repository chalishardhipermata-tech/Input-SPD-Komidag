import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  Calculator,
  Receipt,
  UserCog,
  Save,
  Printer,
  FileDown,
  RotateCcw,
  FileText,
  Layers,
  Pencil,
} from 'lucide-react';
import {
  DocumentType,
  KopSettings,
  Pegawai,
  PegawaiMaster,
  RincianBiayaPegawai,
  SpdDocument,
  SppdSubTab,
} from '../types/spd';
import {
  createEmptyBiaya,
  DEFAULT_KOP_SETTINGS,
  extractTingkatBiaya,
  getDocumentTotalBiaya,
  getPegawaiBiayaTotal,
} from '../utils/storage';
import { hitungLamaHari, formatRentangTanggalIndo } from '../utils/dateFormat';
import {
  extractBirthDateFromNip,
  formatNominal,
  terbilangRupiah,
} from '../utils/terbilang';
import { SppdDocumentPreview } from './SppdDocumentPreview';
import { RincianDocumentPreview } from './RincianDocumentPreview';
import { KuitansiDocumentPreview } from './KuitansiDocumentPreview';
import { PegawaiSearchSelect } from './PegawaiSearchSelect';

interface SppdWorkspaceProps {
  activeDoc: SpdDocument;
  documents: SpdDocument[];
  settings: KopSettings;
  pegawaiDb: PegawaiMaster[];
  activeSubTab: SppdSubTab;
  selectedPegawaiIndex: number;
  isExportingPdf: boolean;
  onChangeSubTab: (tab: SppdSubTab) => void;
  onChangePegawaiIndex: (index: number) => void;
  onSelectDocument: (doc: SpdDocument) => void;
  onUpdateDoc: (next: SpdDocument) => void;
  onSaveDoc: (doc: SpdDocument) => void;
  onSaveSettings: (next: KopSettings) => void;
  onPrintDoc: (docType: DocumentType) => void;
  onDownloadPdf: (docType: DocumentType) => void;
  onOpenDataSpd: () => void;
  onOpenFullPreview: () => void;
  onNotify: (msg: string) => void;
  canEditInactive?: boolean;
}

const TOOLBAR_ITEMS: {
  id: SppdSubTab;
  label: string;
  group: 'dokumen' | 'pejabat';
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'lembar-spd', label: 'Lembar SPD', group: 'dokumen', icon: ClipboardList },
  { id: 'rincian-biaya', label: 'Rincian Biaya', group: 'dokumen', icon: Calculator },
  { id: 'kuitansi', label: 'Kuitansi', group: 'dokumen', icon: Receipt },
  { id: 'nama-pejabat', label: 'Nama Pejabat Dokumen', group: 'pejabat', icon: UserCog },
];

export const SppdWorkspace: React.FC<SppdWorkspaceProps> = ({
  activeDoc,
  documents,
  settings,
  pegawaiDb,
  activeSubTab,
  selectedPegawaiIndex,
  isExportingPdf,
  onChangeSubTab,
  onChangePegawaiIndex,
  onSelectDocument,
  onUpdateDoc,
  onSaveDoc,
  onSaveSettings,
  onPrintDoc,
  onDownloadPdf,
  onOpenDataSpd,
  onOpenFullPreview,
  onNotify,
  canEditInactive = false,
}) => {
  const [pejabatForm, setPejabatForm] = useState<KopSettings>(settings);

  useEffect(() => {
    setPejabatForm(settings);
  }, [settings]);

  const safePegawaiIdx = Math.min(
    selectedPegawaiIndex,
    Math.max(activeDoc.pegawai.length - 1, 0)
  );
  const currentPegawai = activeDoc.pegawai[safePegawaiIdx];
  const currentBiaya = currentPegawai?.biaya || createEmptyBiaya();
  const currentPegawaiTotal = getPegawaiBiayaTotal(currentBiaya);
  const totalSeluruhBiaya = getDocumentTotalBiaya(activeDoc);
  const lamaHari = hitungLamaHari(activeDoc.tanggalMulai, activeDoc.tanggalSelesai);
  const pengikutList = activeDoc.pegawai.slice(1);

  const isInactiveReadOnly =
    activeDoc.docStatus === 'Tidak Aktif' && !canEditInactive;

  const updateDocField = <K extends keyof SpdDocument>(key: K, value: SpdDocument[K]) => {
    if (isInactiveReadOnly) return;
    onUpdateDoc({
      ...activeDoc,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const updatePegawaiBiaya = (
    index: number,
    field: keyof RincianBiayaPegawai,
    value: string | number
  ) => {
    if (isInactiveReadOnly) return;
    const nextPegawai = activeDoc.pegawai.map((p, i) => {
      if (i !== index) return p;
      const biaya = p.biaya || createEmptyBiaya();
      return {
        ...p,
        biaya: {
          ...biaya,
          [field]: value,
        },
      };
    });
    updateDocField('pegawai', nextPegawai);
  };

  const selectPegawaiFromDb = (index: number, master: PegawaiMaster) => {
    if (isInactiveReadOnly) return;
    const nextPegawai: Pegawai[] = activeDoc.pegawai.map((p, i) => {
      if (i !== index) return p;
      return {
        ...p,
        nama: master.nama,
        nip: master.nip,
        pangkatGol: master.pangkatGol,
        jabatan: master.jabatan,
        unitKerja: master.unitKerja || '',
        tingkatBiaya: extractTingkatBiaya(master.pangkatGol),
        tanggalLahir: extractBirthDateFromNip(master.nip),
      };
    });
    updateDocField('pegawai', nextPegawai);
    onNotify(`Data pegawai "${master.nama}" disinkronkan ke SPT, Lembar SPD, Rincian, dan Kuitansi.`);
  };

  const updatePejabatField = (field: keyof KopSettings, value: string) => {
    setPejabatForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleResetPejabat = () => {
    const next: KopSettings = {
      ...pejabatForm,
      ppkJabatan: DEFAULT_KOP_SETTINGS.ppkJabatan,
      namaPpk: DEFAULT_KOP_SETTINGS.namaPpk,
      nipPpk: DEFAULT_KOP_SETTINGS.nipPpk,
      namaKpa: DEFAULT_KOP_SETTINGS.namaKpa,
      nipKpa: DEFAULT_KOP_SETTINGS.nipKpa,
      namaPptk: DEFAULT_KOP_SETTINGS.namaPptk,
      nipPptk: DEFAULT_KOP_SETTINGS.nipPptk,
      namaPejabat: DEFAULT_KOP_SETTINGS.namaPejabat,
      pangkatPejabat: DEFAULT_KOP_SETTINGS.pangkatPejabat,
      nipPejabat: DEFAULT_KOP_SETTINGS.nipPejabat,
    };
    setPejabatForm(next);
    onSaveSettings(next);
    onNotify('Nama pejabat dokumen dikembalikan ke bawaan PDF.');
  };

  const handleSavePejabat = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(pejabatForm);
    onNotify('Nama pejabat dokumen (PPK, KPA, PPTK) berhasil diperbarui dan disimpan.');
  };

  const activeDocTypeMap: Record<Exclude<SppdSubTab, 'nama-pejabat'>, DocumentType> = {
    'lembar-spd': 'sppd',
    'rincian-biaya': 'rincian',
    kuitansi: 'kuitansi',
  };

  const currentDocType: DocumentType =
    activeSubTab === 'nama-pejabat' ? 'sppd' : activeDocTypeMap[activeSubTab];

  const docToolbarItems = TOOLBAR_ITEMS.filter((item) => item.group === 'dokumen');
  const pejabatToolbarItems = TOOLBAR_ITEMS.filter((item) => item.group === 'pejabat');

  const activeOnlyDocs = documents.filter(
    (d) => (d.docStatus || 'Aktif') === 'Aktif'
  );

  return (
    <div className="space-y-5">
      {/* Header Konteks Dokumen SPPD */}
      <div className="bg-white border border-slate-200/80 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold text-slate-900 tracking-tight whitespace-nowrap">
              Pengelolaan Dokumen SPPD
            </h1>
            {activeOnlyDocs.length > 0 && (
              <select
                aria-label="Pilih dokumen aktif"
                value={
                  activeOnlyDocs.some((d) => d.id === activeDoc.id)
                    ? activeDoc.id
                    : '__draft__'
                }
                onChange={(e) => {
                  const found = activeOnlyDocs.find((d) => d.id === e.target.value);
                  if (found) onSelectDocument(found);
                }}
                className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] max-w-[300px] transition-colors"
              >
                {!activeOnlyDocs.some((d) => d.id === activeDoc.id) && (
                  <option value="__draft__">
                    {activeDoc.docStatus === 'Tidak Aktif'
                      ? `Nonaktif: ${activeDoc.nomorSurat || '(Tanpa Nomor)'}`
                      : `Draf Baru: ${activeDoc.nomorSurat || '(Belum bernomor)'}`}
                  </option>
                )}
                {activeOnlyDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nomorSurat || '(Tanpa Nomor)'} — {d.pegawai[0]?.nama || 'Pegawai'}
                  </option>
                ))}
              </select>
            )}
            {activeDoc.docStatus === 'Tidak Aktif' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold bg-red-50 text-red-800 border border-red-200 rounded-lg">
                Status: Tidak Aktif
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
            <span className="font-mono font-medium text-slate-800">{activeDoc.nomorSurat || '-'}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-md">{activeDoc.dalamRangka || 'Belum ada keterangan tugas'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatRentangTanggalIndo(activeDoc.tanggalMulai, activeDoc.tanggalSelesai)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-slate-900">
              Total Biaya: Rp {formatNominal(totalSeluruhBiaya)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isInactiveReadOnly}
            onClick={onOpenDataSpd}
            title={
              isInactiveReadOnly
                ? 'Dokumen berstatus Tidak Aktif dan tidak dapat diedit'
                : 'Edit Data SPD'
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit Data SPD
          </button>
          <button
            type="button"
            onClick={onOpenFullPreview}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            Paket Lengkap
          </button>
          <button
            type="button"
            disabled={isInactiveReadOnly}
            onClick={() => onSaveDoc(activeDoc)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan Dokumen
          </button>
        </div>
      </div>

      {isInactiveReadOnly && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-900">
          <strong>Dokumen berstatus Tidak Aktif (Mode Baca / View Only).</strong> Dokumen ini tidak dapat diedit atau disimpan perubahannya sampai statusnya kembali <strong>Aktif</strong> melalui persetujuan Administrator.
        </div>
      )}

      {!isInactiveReadOnly && canEditInactive && (
        <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-950">
          <strong>Mode Edit Administrator Aktif</strong> — Anda sedang mengelola dokumen dalam mode Administrator (status dokumen: <strong>{activeDoc.docStatus || 'Aktif'}</strong>) dan dapat menyimpan perubahan secara langsung.
        </div>
      )}

      {/* Toolbar Sub-Menu SPPD */}
      <div
        role="toolbar"
        aria-label="Toolbar Menu SPPD"
        className="bg-white border border-slate-200/80 rounded-xl p-2 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
      >
        <div className="flex flex-wrap items-center gap-1 bg-slate-100/90 p-1 rounded-lg">
          {docToolbarItems.map((item) => {
            const Icon = item.icon;
            const active = activeSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSubTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <span className="hidden sm:inline-block h-5 w-px bg-slate-300/80 mx-1" aria-hidden="true" />

          {pejabatToolbarItems.map((item) => {
            const Icon = item.icon;
            const active = activeSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSubTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Aksi Cetak / PDF Langsung untuk Tab Dokumen Aktif */}
        {activeSubTab !== 'nama-pejabat' && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => onDownloadPdf(currentDocType)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              {isExportingPdf ? 'Membuat PDF...' : 'Unduh PDF'}
            </button>
            <button
              type="button"
              onClick={() => onPrintDoc(currentDocType)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Dokumen
            </button>
          </div>
        )}
      </div>

      {/* PANEL 1: LEMBAR SPD */}
      {activeSubTab === 'lembar-spd' && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_500px] gap-6 items-start">
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Pengisian &amp; Pengaturan Lembar SPD (SPPD)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Terintegrasi otomatis dengan data Surat Tugas (SPT), daftar personel, dan Pejabat Pembuat Komitmen (PPK).
                </p>
              </div>
              {activeDoc.pegawai.length > 0 && (
                <div className="flex items-center gap-2">
                  <label htmlFor="sppd-pegawai-select" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Pelaksana SPD:
                  </label>
                  <select
                    id="sppd-pegawai-select"
                    value={safePegawaiIdx}
                    onChange={(e) => onChangePegawaiIndex(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] max-w-[220px]"
                  >
                    {activeDoc.pegawai.map((p, idx) => (
                      <option key={p.id || idx} value={idx}>
                        {idx + 1}. {p.nama || `Pegawai ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <fieldset
              disabled={isInactiveReadOnly}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 disabled:opacity-75"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nomor SPD
                </label>
                <input
                  type="text"
                  value={activeDoc.nomorSurat}
                  onChange={(e) => updateDocField('nomorSurat', e.target.value)}
                  placeholder="000.1.2.3/ .../406.021/2026"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lembar ke
                  </label>
                  <input
                    type="text"
                    value={activeDoc.lembarKe ?? '...............'}
                    onChange={(e) => updateDocField('lembarKe', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kode No.
                  </label>
                  <input
                    type="text"
                    value={activeDoc.kodeNo ?? '...............'}
                    onChange={(e) => updateDocField('kodeNo', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  SKPD / Instansi (Kolom 9.a)
                </label>
                <input
                  type="text"
                  value={activeDoc.skpd ?? settings.skpdDefault ?? ''}
                  onChange={(e) => updateDocField('skpd', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alat Angkutan yang Dipergunakan (Kolom 5)
                </label>
                <input
                  type="text"
                  list="sppd-angkutan-presets"
                  value={activeDoc.alatAngkutan ?? 'Bus'}
                  onChange={(e) => updateDocField('alatAngkutan', e.target.value)}
                  placeholder="Bus / Kendaraan Dinas / Kereta Api"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
                <datalist id="sppd-angkutan-presets">
                  <option value="Bus" />
                  <option value="Kendaraan Dinas" />
                  <option value="Kendaraan Pribadi" />
                  <option value="Kereta Api" />
                  <option value="Pesawat Udara" />
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tempat Berangkat (Kolom 6.a)
                </label>
                <input
                  type="text"
                  value={activeDoc.tempatBerangkat ?? 'Diskomidag Kab. Trenggalek'}
                  onChange={(e) => updateDocField('tempatBerangkat', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tempat Tujuan Singkat (Kolom 6.b)
                </label>
                <input
                  type="text"
                  value={activeDoc.tempatTujuanSingkat ?? ''}
                  onChange={(e) => updateDocField('tempatTujuanSingkat', e.target.value)}
                  placeholder="Kosongkan untuk pakai Tujuan Lengkap"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Keterangan Lain-lain (Kolom 10)
                </label>
                <input
                  type="text"
                  value={activeDoc.keteranganLain ?? '-'}
                  onChange={(e) => updateDocField('keteranganLain', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
            </fieldset>

            {/* Sinkronisasi Otomatis Kolom 8 Pengikut */}
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Kolom 8 &ldquo;Pengikut&rdquo; (Otomatis dari Surat Tugas / SPT)
                </span>
                <button
                  type="button"
                  disabled={isInactiveReadOnly}
                  onClick={onOpenDataSpd}
                  className="text-xs font-semibold text-[#0B4635] hover:underline disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Kelola Personel di Data SPD
                </button>
              </div>
              {pengikutList.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Hanya terdapat 1 personel pada SPT (pelaksana utama), sehingga Kolom 8 Pengikut dikosongkan sesuai format dokumen.
                </p>
              ) : (
                <ul className="text-xs text-slate-700 space-y-1 tabular-nums">
                  {pengikutList.map((emp, idx) => (
                    <li key={emp.id || idx} className="flex items-center justify-between gap-2">
                      <span>
                        {idx + 1}. <span className="font-medium text-slate-900">{emp.nama}</span>
                      </span>
                      <span className="text-slate-500">
                        {emp.tanggalLahir || extractBirthDateFromNip(emp.nip) || '-'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
              <div className="text-xs text-slate-500">
                PPK Aktif: <span className="font-semibold text-slate-900">{settings.namaPpk || '-'}</span>
                <button
                  type="button"
                  onClick={() => onChangeSubTab('nama-pejabat')}
                  className="ml-2 text-[#0B4635] font-semibold hover:underline"
                >
                  Ubah Nama Pejabat
                </button>
              </div>
              <button
                type="button"
                disabled={isInactiveReadOnly}
                onClick={() => onSaveDoc(activeDoc)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Perubahan Lembar SPD
              </button>
            </div>
          </div>

          <aside className="sticky top-20 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span className="font-semibold text-slate-900">Pratinjau Lembar SPD (A4)</span>
              <span>Otomatis sinkron</span>
            </div>
            <div className="bg-slate-200/70 border border-slate-200/80 rounded-xl p-3 overflow-x-auto flex justify-center">
              <SppdDocumentPreview
                document={activeDoc}
                settings={settings}
                pegawaiIndex={safePegawaiIdx}
                scale={0.56}
              />
            </div>
          </aside>
        </div>
      )}

      {/* PANEL 2: RINCIAN BIAYA */}
      {activeSubTab === 'rincian-biaya' && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_500px] gap-6 items-start">
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Rincian Biaya Perjalanan Dinas
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Durasi: {lamaHari} hari · Total Pegawai Ini: Rp {formatNominal(currentPegawaiTotal)} · Total Semua: Rp {formatNominal(totalSeluruhBiaya)}
                </p>
              </div>

              {activeDoc.pegawai.length > 0 && (
                <div className="flex items-center gap-2">
                  <label htmlFor="rincian-pegawai-select" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Pegawai:
                  </label>
                  <select
                    id="rincian-pegawai-select"
                    value={safePegawaiIdx}
                    onChange={(e) => onChangePegawaiIndex(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] max-w-[230px]"
                  >
                    {activeDoc.pegawai.map((p, idx) => (
                      <option key={p.id || idx} value={idx}>
                        {idx + 1}. {p.nama || `Pegawai ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {currentPegawai ? (
              <fieldset disabled={isInactiveReadOnly} className="space-y-5 disabled:opacity-75">
                <PegawaiSearchSelect
                  compact
                  pegawaiDb={pegawaiDb}
                  currentNama={currentPegawai.nama}
                  currentNip={currentPegawai.nip}
                  label="Pilih / Ganti Pegawai dari Database (Auto-Fill & Sinkron ke SPT/SPPD/Kuitansi)"
                  onSelect={(master) => selectPegawaiFromDb(safePegawaiIdx, master)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      1. Uang Harian (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.uangHarian || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'uangHarian',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Keterangan Uang Harian
                    </label>
                    <input
                      type="text"
                      value={currentBiaya.ketUangHarian}
                      onChange={(e) =>
                        updatePegawaiBiaya(safePegawaiIdx, 'ketUangHarian', e.target.value)
                      }
                      placeholder={`${lamaHari} hari`}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      2. Biaya Transportasi (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.biayaTransportasi || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'biayaTransportasi',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Keterangan Transportasi
                    </label>
                    <input
                      type="text"
                      value={currentBiaya.ketTransportasi}
                      onChange={(e) =>
                        updatePegawaiBiaya(safePegawaiIdx, 'ketTransportasi', e.target.value)
                      }
                      placeholder="Opsional"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      3. Biaya Penginapan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.biayaPenginapan || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'biayaPenginapan',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Keterangan Penginapan
                    </label>
                    <input
                      type="text"
                      value={currentBiaya.ketPenginapan}
                      onChange={(e) =>
                        updatePegawaiBiaya(safePegawaiIdx, 'ketPenginapan', e.target.value)
                      }
                      placeholder="Opsional"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      4. Uang Representasi (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.uangRepresentasi || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'uangRepresentasi',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      5. Biaya Taksi (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.biayaTaksi || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'biayaTaksi',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      6. Lain-Lain (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.lainLain || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'lainLain',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Yang Telah Dibayar Semula (SPPD Rampung)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={currentBiaya.dibayarSemula || ''}
                      onChange={(e) =>
                        updatePegawaiBiaya(
                          safePegawaiIdx,
                          'dibayarSemula',
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                    />
                  </div>
                </div>

                <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs text-slate-500">
                      Jumlah Biaya Pegawai Ini ({currentPegawai.nama || `Pegawai #${safePegawaiIdx + 1}`})
                    </div>
                    <div className="text-base font-semibold text-slate-900 tabular-nums">
                      Rp {formatNominal(currentPegawaiTotal)}
                    </div>
                    <div className="text-xs text-slate-500 italic">
                      Terbilang: {terbilangRupiah(currentPegawaiTotal)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isInactiveReadOnly}
                    onClick={() => onSaveDoc(activeDoc)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Simpan Rincian Biaya
                  </button>
                </div>
              </fieldset>
            ) : (
              <p className="text-sm text-slate-500">
                Belum ada pegawai pada dokumen ini. Silakan tambahkan pegawai di menu Data SPD.
              </p>
            )}
          </div>

          <aside className="sticky top-20 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span className="font-semibold text-slate-900">Pratinjau Rincian Biaya (A4)</span>
              <span>Otomatis sinkron</span>
            </div>
            <div className="bg-slate-200/70 border border-slate-200/80 rounded-xl p-3 overflow-x-auto flex justify-center">
              <RincianDocumentPreview
                document={activeDoc}
                settings={settings}
                pegawaiIndex={safePegawaiIdx}
                scale={0.56}
              />
            </div>
          </aside>
        </div>
      )}

      {/* PANEL 3: PEMBEBANAN ANGGARAN & KUITANSI */}
      {activeSubTab === 'kuitansi' && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_500px] gap-6 items-start">
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                Pembebanan Anggaran &amp; Kuitansi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mengelola kode rekening, tahun anggaran, nomor kuitansi, sub kegiatan, dan penerima kuitansi yang terintegrasi otomatis ke dokumen Rincian Biaya dan Kuitansi.
              </p>
            </div>

            <fieldset
              disabled={isInactiveReadOnly}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 disabled:opacity-75"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nomor Kuitansi
                </label>
                <input
                  type="text"
                  value={activeDoc.noKuitansi ?? ''}
                  onChange={(e) => updateDocField('noKuitansi', e.target.value)}
                  placeholder="Kosongkan jika diisi manual"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tahun Anggaran
                </label>
                <input
                  type="text"
                  value={activeDoc.tahunAnggaran ?? '2026'}
                  onChange={(e) => updateDocField('tahunAnggaran', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Rekening
                </label>
                <input
                  type="text"
                  value={activeDoc.kodeRekening ?? settings.kodeRekeningDefault ?? ''}
                  onChange={(e) => updateDocField('kodeRekening', e.target.value)}
                  placeholder="2.17.01.2.06.09.5.1.02.04.01.0001"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sudah Terima Dari (Kuitansi)
                </label>
                <input
                  type="text"
                  value={activeDoc.sudahTerimaDari ?? 'Pejabat Pelaksana Teknis Kegiatan'}
                  onChange={(e) => updateDocField('sudahTerimaDari', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Penerima Kuitansi
                </label>
                <select
                  value={activeDoc.penerimaKuitansiIndex ?? 0}
                  onChange={(e) =>
                    updateDocField('penerimaKuitansiIndex', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                >
                  {activeDoc.pegawai.map((p, idx) => (
                    <option key={p.id || idx} value={idx}>
                      {idx + 1}. {p.nama || `Pegawai #${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sub Kegiatan (Kuitansi)
                </label>
                <input
                  type="text"
                  value={activeDoc.subKegiatan ?? settings.subKegiatanDefault ?? ''}
                  onChange={(e) => updateDocField('subKegiatan', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kegiatan (Kuitansi)
                </label>
                <input
                  type="text"
                  value={activeDoc.kegiatan ?? settings.kegiatanDefault ?? ''}
                  onChange={(e) => updateDocField('kegiatan', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
            </fieldset>

            <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs text-slate-500">
                  Total Pembebanan Anggaran &amp; Kuitansi ({activeDoc.pegawai.length} pegawai)
                </div>
                <div className="text-base font-semibold text-slate-900 tabular-nums">
                  Rp {formatNominal(totalSeluruhBiaya)}
                </div>
                <div className="text-xs text-slate-500 italic">
                  Terbilang: {terbilangRupiah(totalSeluruhBiaya)}
                </div>
              </div>
              <button
                type="button"
                disabled={isInactiveReadOnly}
                onClick={() => onSaveDoc(activeDoc)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Pembebanan &amp; Kuitansi
              </button>
            </div>
          </div>

          <aside className="sticky top-20 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span className="font-semibold text-slate-900">Pratinjau Kuitansi (A4)</span>
              <span>Otomatis sinkron</span>
            </div>
            <div className="bg-slate-200/70 border border-slate-200/80 rounded-xl p-3 overflow-x-auto flex justify-center">
              <KuitansiDocumentPreview document={activeDoc} settings={settings} scale={0.56} />
            </div>
          </aside>
        </div>
      )}

      {/* PANEL 4: NAMA PEJABAT DOKUMEN (PPK, KPA, PPTK + SPT) */}
      {activeSubTab === 'nama-pejabat' && (
        <form onSubmit={handleSavePejabat} className="max-w-4xl space-y-5">
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Pengaturan Nama Pejabat Dokumen
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Setiap nama pejabat dapat diubah secara independen dan otomatis diterapkan ke seluruh dokumen terkait (tampil, cetak, dan ekspor PDF).
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetPejabat}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Kembalikan Bawaan PDF
              </button>
            </div>

            {/* 1. PPK */}
            <div className="border border-slate-200/80 rounded-xl p-4 space-y-3 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Pejabat Pembuat Komitmen (PPK)
                </h3>
                <span className="text-xs text-slate-500">Dokumen: Lembar SPD (SPPD)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama PPK
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.namaPpk ?? ''}
                    onChange={(e) => updatePejabatField('namaPpk', e.target.value)}
                    placeholder="Contoh: MISRAN, S,Sos"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    NIP PPK
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.nipPpk ?? ''}
                    onChange={(e) => updatePejabatField('nipPpk', e.target.value)}
                    placeholder="NIP. 19690108 199803 1 005"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jabatan PPK (SPPD Baris 1)
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.ppkJabatan ?? 'Kepala Dinas'}
                    onChange={(e) => updatePejabatField('ppkJabatan', e.target.value)}
                    placeholder="Kepala Dinas"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>
            </div>

            {/* 2. KPA */}
            <div className="border border-slate-200/80 rounded-xl p-4 space-y-3 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Kuasa Pengguna Anggaran (KPA)
                </h3>
                <span className="text-xs text-slate-500">Dokumen: Rincian Biaya &amp; Kuitansi</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama KPA
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.namaKpa ?? ''}
                    onChange={(e) => updatePejabatField('namaKpa', e.target.value)}
                    placeholder="Contoh: MISRAN, S,Sos"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    NIP KPA
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.nipKpa ?? ''}
                    onChange={(e) => updatePejabatField('nipKpa', e.target.value)}
                    placeholder="NIP. 19690801 199803 1 005"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>
            </div>

            {/* 3. PPTK */}
            <div className="border border-slate-200/80 rounded-xl p-4 space-y-3 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Pejabat Pelaksana Teknis Kegiatan (PPTK)
                </h3>
                <span className="text-xs text-slate-500">Dokumen: Rincian Biaya &amp; Kuitansi</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama PPTK
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.namaPptk ?? ''}
                    onChange={(e) => updatePejabatField('namaPptk', e.target.value)}
                    placeholder="Contoh: RENNY RATNAWATI S.Hut."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    NIP PPTK
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.nipPptk ?? ''}
                    onChange={(e) => updatePejabatField('nipPptk', e.target.value)}
                    placeholder="NIP. 198301052011012013"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>
            </div>

            {/* 4. Penandatangan SPT */}
            <div className="border border-slate-200/80 rounded-xl p-4 space-y-3 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-slate-700" />
                  Pejabat Penandatangan Surat Tugas
                </h3>
                <span className="text-xs text-slate-500">Dokumen: Surat Tugas (SPT)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Pejabat SPT
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.namaPejabat}
                    onChange={(e) => updatePejabatField('namaPejabat', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pangkat / Golongan
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.pangkatPejabat}
                    onChange={(e) => updatePejabatField('pangkatPejabat', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    NIP Pejabat SPT
                  </label>
                  <input
                    type="text"
                    value={pejabatForm.nipPejabat}
                    onChange={(e) => updatePejabatField('nipPejabat', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                Simpan Nama Pejabat Dokumen
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
