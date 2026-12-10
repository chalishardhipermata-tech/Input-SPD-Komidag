import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Save,
  Eye,
  RotateCcw,
  PenTool,
  FileText,
  FileSignature,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Users,
  ArrowLeft,
  Lock,
} from 'lucide-react';
import {
  BIDANG_PEMBUAT_OPTIONS,
  KopSettings,
  Pegawai,
  PegawaiMaster,
  RincianBiayaPegawai,
  SignatureMode,
  SpdDocument,
} from '../types/spd';
import { formatRentangTanggalIndo, hitungLamaHari } from '../utils/dateFormat';
import {
  SPT_FOOTER_IMAGE_PATH,
  createEmptyBiaya,
  createEmptyPegawai,
  extractTingkatBiaya,
  getDocumentTotalBiaya,
  getPegawaiBiayaTotal,
} from '../utils/storage';
import {
  extractBirthDateFromNip,
  formatNominal,
  terbilangRupiah,
} from '../utils/terbilang';
import { SpdDocumentPreview } from './SpdDocumentPreview';
import { SignaturePadModal } from './SignaturePadModal';
import { PegawaiSearchSelect } from './PegawaiSearchSelect';

interface SpdFormProps {
  draft: SpdDocument;
  settings: KopSettings;
  isEditing: boolean;
  onChange: (next: SpdDocument) => void;
  onSave: (doc: SpdDocument, targetAfter: 'stay' | 'preview' | 'sppd') => void;
  onReset: () => void;
  onUpdateDefaultSignature: (dataUrl: string) => void;
  pegawaiDb: PegawaiMaster[];
  canManagePegawaiDb?: boolean;
  onOpenPegawaiDb: () => void;
  onBack?: () => void;
  backLabel?: string;
  isAdminEditMode?: boolean;
  lockedBidang?: string | null;
}

const PANGKAT_PRESETS = [
  'Penata Muda (III/a)',
  'Penata Muda Tingkat I (III/b)',
  'Penata (III/c)',
  'Penata Tingkat I',
  'Pembina (IV/a)',
  'Pembina Tingkat I (IV/b)',
  'Pembina Utama Muda (IV/c)',
  'Pengatur Muda (II/a)',
  'Pengatur (II/c)',
  'Pengatur Tingkat I (II/d)',
  'V',
  'VII',
  'IX',
];

export const SpdForm: React.FC<SpdFormProps> = ({
  draft,
  settings,
  isEditing,
  onChange,
  onSave,
  onReset,
  onUpdateDefaultSignature,
  pegawaiDb,
  canManagePegawaiDb = false,
  onOpenPegawaiDb,
  onBack,
  backLabel = 'Kembali',
  isAdminEditMode = false,
  lockedBidang = null,
}) => {
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [validationError, setValidationError] = useState<string>('');
  const [expandedBiaya, setExpandedBiaya] = useState<Record<string, boolean>>({});

  const updateField = <K extends keyof SpdDocument>(key: K, value: SpdDocument[K]) => {
    setValidationError('');
    onChange({
      ...draft,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleTanggalMulaiChange = (value: string) => {
    const nextSelesai =
      !draft.tanggalSelesai || draft.tanggalSelesai < value ? value : draft.tanggalSelesai;
    onChange({
      ...draft,
      tanggalMulai: value,
      tanggalSelesai: nextSelesai,
      updatedAt: new Date().toISOString(),
    });
  };

  const updatePegawai = (index: number, field: keyof Pegawai, value: string) => {
    setValidationError('');
    const next = draft.pegawai.map((p, i) => {
      if (i !== index) return p;
      const updated: Pegawai = { ...p, [field]: value };
      if (field === 'nip') {
        const autoBirth = extractBirthDateFromNip(value);
        if (autoBirth) updated.tanggalLahir = autoBirth;
      }
      return updated;
    });
    updateField('pegawai', next);
  };

  const selectPegawaiFromDb = (index: number, master: PegawaiMaster) => {
    setValidationError('');
    const next = draft.pegawai.map((p, i) => {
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
    updateField('pegawai', next);
  };

  const updatePegawaiBiaya = (
    index: number,
    field: keyof RincianBiayaPegawai,
    value: string | number
  ) => {
    const next = draft.pegawai.map((p, i) => {
      if (i !== index) return p;
      const currentBiaya = p.biaya || createEmptyBiaya();
      return {
        ...p,
        biaya: {
          ...currentBiaya,
          [field]: value,
        },
      };
    });
    updateField('pegawai', next);
  };

  const addPegawai = () => {
    updateField('pegawai', [...draft.pegawai, createEmptyPegawai()]);
  };

  const removePegawai = (index: number) => {
    if (draft.pegawai.length <= 1) return;
    updateField(
      'pegawai',
      draft.pegawai.filter((_, i) => i !== index)
    );
  };

  const movePegawai = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.pegawai.length) return;
    const next = [...draft.pegawai];
    [next[index], next[target]] = [next[target], next[index]];
    updateField('pegawai', next);
  };

  const setSignatureMode = (mode: SignatureMode) => {
    if (mode === 'image') {
      const existingImg =
        draft.signature?.imageDataUrl || settings.defaultSignature?.imageDataUrl;
      if (!existingImg) {
        setSigModalOpen(true);
        return;
      }
      updateField('signature', {
        mode: 'image',
        imageDataUrl: existingImg,
        signedBy: settings.namaPejabat,
        signedAt: new Date().toISOString(),
      });
      return;
    }

    if (mode === 'qr') {
      updateField('signature', {
        mode: 'qr',
        signedBy: settings.namaPejabat,
        signedAt: new Date().toISOString(),
      });
      return;
    }

    updateField('signature', { mode: 'none' });
  };

  const validateAndSubmit = (targetAfter: 'stay' | 'preview' | 'sppd') => {
    const effectiveBidang = lockedBidang || draft.bidangPembuat || '';
    const validBidang = BIDANG_PEMBUAT_OPTIONS.includes(
      effectiveBidang as (typeof BIDANG_PEMBUAT_OPTIONS)[number]
    );
    if (!validBidang) {
      setValidationError('Kolom "BIDANG / BAGIAN YANG MEMBUAT SPD" wajib dipilih.');
      return;
    }
    const hasEmptyName = draft.pegawai.some((p) => !p.nama.trim());
    if (hasEmptyName) {
      setValidationError('Nama setiap pegawai yang ditugaskan wajib diisi.');
      return;
    }
    if (!draft.dalamRangka.trim()) {
      setValidationError('Kolom "Dalam Rangka" wajib diisi.');
      return;
    }
    if (!draft.tujuan.trim()) {
      setValidationError('Kolom "Tujuan Perjalanan Dinas" wajib diisi.');
      return;
    }
    if (!draft.tanggalMulai) {
      setValidationError('Tanggal mulai perjalanan dinas wajib diisi.');
      return;
    }
    if (draft.tanggalSelesai && draft.tanggalSelesai < draft.tanggalMulai) {
      setValidationError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    setValidationError('');
    onSave({ ...draft, bidangPembuat: effectiveBidang }, targetAfter);
  };

  const lamaHari = hitungLamaHari(draft.tanggalMulai, draft.tanggalSelesai);
  const rentangTeks = formatRentangTanggalIndo(draft.tanggalMulai, draft.tanggalSelesai);
  const totalSeluruhBiaya = getDocumentTotalBiaya(draft);

  const jumpToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_480px] gap-6 items-start">
      {/* LEFT: FORMULIR INPUT DATA SPD */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          validateAndSubmit('stay');
        }}
        className="space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              {isEditing ? 'Edit Data SPD & Surat Tugas' : 'Buat Data SPD & Surat Tugas'}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Lengkapi identitas surat, bidang pembuat, daftar pegawai, serta maksud &amp; tujuan perjalanan dinas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {backLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Formulir Baru
            </button>
          </div>
        </div>

        {/* Navigasi Cepat Bagian Formulir */}
        <nav
          aria-label="Navigasi Bagian Formulir"
          className="bg-white border border-slate-200/80 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          {[
            { id: 'sec-identitas', label: '1. Identitas & Bidang' },
            { id: 'sec-pegawai', label: `2. Pegawai (${draft.pegawai.length})` },
            { id: 'sec-perjalanan', label: '3. Rincian Perjalanan' },
            { id: 'sec-ttd', label: '4. Tanda Tangan SPT' },
          ].map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => jumpToSection(sec.id)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {sec.label}
            </button>
          ))}
        </nav>

        {isAdminEditMode && (
          <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-950">
            <strong>Mode Edit Administrator</strong> — Anda memiliki kewenangan penuh untuk mengedit seluruh isi dokumen (status saat ini: <strong>{draft.docStatus || 'Aktif'}</strong>) dan menyimpannya langsung ke database tanpa persetujuan Pengguna.
          </div>
        )}

        {validationError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Section 1: Identitas Surat */}
        <section
          id="sec-identitas"
          className="scroll-mt-24 bg-white border border-slate-200/80 rounded-xl p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              1. Identitas &amp; Dasar Surat Tugas / SPD
            </h2>
            <span className="text-xs text-slate-500">Kop: {settings.kota}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nomor Surat Tugas / SPD
              </label>
              <input
                type="text"
                value={draft.nomorSurat}
                onChange={(e) => updateField('nomorSurat', e.target.value)}
                placeholder="000.1.2.3/ 4054 /406.021/2026"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Ditetapkan
              </label>
              <input
                type="date"
                value={draft.tanggalSurat}
                onChange={(e) => updateField('tanggalSurat', e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lembar ke
                </label>
                <input
                  type="text"
                  value={draft.lembarKe ?? '...............'}
                  onChange={(e) => updateField('lembarKe', e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode No.
                </label>
                <input
                  type="text"
                  value={draft.kodeNo ?? '...............'}
                  onChange={(e) => updateField('kodeNo', e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label
                htmlFor="bidang-pembuat-spd"
                className="block text-xs font-medium text-slate-700"
              >
                BIDANG / BAGIAN YANG MEMBUAT SPD <span className="text-red-600">*</span>
              </label>
              {lockedBidang && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-md">
                  <Lock className="w-3 h-3" />
                  Terkunci otomatis sesuai bidang akun
                </span>
              )}
            </div>
            <select
              id="bidang-pembuat-spd"
              required
              disabled={Boolean(lockedBidang)}
              value={lockedBidang || draft.bidangPembuat || ''}
              onChange={(e) => {
                if (lockedBidang) return;
                updateField('bidangPembuat', e.target.value);
              }}
              className={`w-full px-3 py-2 text-sm border rounded-lg transition-colors ${
                lockedBidang
                  ? 'border-emerald-200 bg-emerald-50/60 text-slate-800 font-medium cursor-not-allowed'
                  : 'border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]'
              }`}
            >
              <option value="">-- Pilih Bidang / Bagian Yang Membuat SPD --</option>
              {BIDANG_PEMBUAT_OPTIONS.map((bidang) => (
                <option key={bidang} value={bidang}>
                  {bidang}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dasar Surat
            </label>
            <textarea
              rows={2}
              value={draft.dasar}
              onChange={(e) => updateField('dasar', e.target.value)}
              placeholder="Contoh: Surat dari Sekretariat Daerah Kabupaten Trenggalek Nomor : 000.7.2.2/613/406.027/2026 tanggal 16 Oktober 2026 Perihal Undangan..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
            />
          </div>
        </section>

        {/* Section 2: Daftar Pegawai + Rincian Biaya Per Pegawai */}
        <section
          id="sec-pegawai"
          className="scroll-mt-24 bg-white border border-slate-200/80 rounded-xl p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                2. Daftar Pegawai &amp; Rincian Biaya Perjalanan Dinas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {draft.pegawai.length} pegawai · Total Biaya: Rp {formatNominal(totalSeluruhBiaya)} · Referensi: {pegawaiDb.length} pegawai
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canManagePegawaiDb && (
                <button
                  type="button"
                  onClick={onOpenPegawaiDb}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  Kelola Database Pegawai
                </button>
              )}
              <button
                type="button"
                onClick={addPegawai}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Pegawai
              </button>
            </div>
          </div>

          <datalist id="pangkat-gol-presets">
            {PANGKAT_PRESETS.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>

          <div className="divide-y divide-slate-200/80">
            {draft.pegawai.map((emp, idx) => {
              const biaya = emp.biaya || createEmptyBiaya();
              const empTotal = getPegawaiBiayaTotal(biaya);
              const isBiayaOpen = Boolean(expandedBiaya[emp.id]);

              return (
                <div key={emp.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 tabular-nums">
                      Pegawai #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBiaya((prev) => ({ ...prev, [emp.id]: !isBiayaOpen }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap tabular-nums"
                      >
                        {isBiayaOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        Rincian Biaya (Rp {formatNominal(empTotal)})
                      </button>

                      {draft.pegawai.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => movePegawai(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 rounded-lg transition-colors"
                            title="Geser ke atas"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => movePegawai(idx, 1)}
                            disabled={idx === draft.pegawai.length - 1}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 rounded-lg transition-colors"
                            title="Geser ke bawah"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePegawai(idx)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
                            title="Hapus pegawai ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Searchable Dropdown Database Pegawai (Auto-Fill) */}
                  <PegawaiSearchSelect
                    pegawaiDb={pegawaiDb}
                    currentNama={emp.nama}
                    currentNip={emp.nip}
                    label="Pilih Pegawai dari Database (Ketik untuk mencari & Auto-Fill)"
                    onSelect={(master) => selectPegawaiFromDb(idx, master)}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Pegawai <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={emp.nama}
                        onChange={(e) => updatePegawai(idx, 'nama', e.target.value)}
                        placeholder="Contoh: IKA SETYOWATI STP"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        NIP
                      </label>
                      <input
                        type="text"
                        value={emp.nip}
                        onChange={(e) => updatePegawai(idx, 'nip', e.target.value)}
                        placeholder="Contoh: 19840911 201101 2 007"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Pangkat / Golongan
                      </label>
                      <input
                        type="text"
                        list="pangkat-gol-presets"
                        value={emp.pangkatGol}
                        onChange={(e) => updatePegawai(idx, 'pangkatGol', e.target.value)}
                        placeholder="Penata Tingkat I atau V"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Jabatan
                      </label>
                      <input
                        type="text"
                        value={emp.jabatan}
                        onChange={(e) => updatePegawai(idx, 'jabatan', e.target.value)}
                        placeholder="Contoh: Pengadministrasi Perkantoran"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tingkat Biaya SPD
                      </label>
                      <input
                        type="text"
                        value={emp.tingkatBiaya ?? emp.pangkatGol}
                        onChange={(e) => updatePegawai(idx, 'tingkatBiaya', e.target.value)}
                        placeholder="Contoh: V atau III/d"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tanggal Lahir (SPPD)
                      </label>
                      <input
                        type="text"
                        value={emp.tanggalLahir ?? ''}
                        onChange={(e) => updatePegawai(idx, 'tanggalLahir', e.target.value)}
                        placeholder="Otomatis dari NIP (21 April 1993)"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                      />
                    </div>
                    {emp.unitKerja !== undefined && emp.unitKerja !== '' && (
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Unit Kerja
                        </label>
                        <input
                          type="text"
                          value={emp.unitKerja}
                          onChange={(e) => updatePegawai(idx, 'unitKerja', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
                        />
                      </div>
                    )}
                  </div>

                  {/* Sub-panel Rincian Biaya Per Pegawai */}
                  {isBiayaOpen && (
                    <div className="mt-3 p-4 bg-slate-50/80 border border-slate-200/80 rounded-xl space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800">
                          Rincian Biaya — {emp.nama || `Pegawai #${idx + 1}`}
                        </span>
                        <span className="text-slate-600 italic">
                          Terbilang: {terbilangRupiah(empTotal)}
                        </span>
                      </div>

                      <PegawaiSearchSelect
                        compact
                        pegawaiDb={pegawaiDb}
                        currentNama={emp.nama}
                        currentNip={emp.nip}
                        label="Pilih / Ganti Pegawai pada Rincian Biaya (Auto-Fill & Sinkron ke SPT/SPPD/Kuitansi)"
                        onSelect={(master) => selectPegawaiFromDb(idx, master)}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            1. Uang Harian (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.uangHarian || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'uangHarian', Number(e.target.value) || 0)
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Keterangan Uang Harian
                          </label>
                          <input
                            type="text"
                            value={biaya.ketUangHarian}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'ketUangHarian', e.target.value)
                            }
                            placeholder={`${lamaHari} hari`}
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            2. Biaya Transportasi (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.biayaTransportasi || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(
                                idx,
                                'biayaTransportasi',
                                Number(e.target.value) || 0
                              )
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Keterangan Transportasi
                          </label>
                          <input
                            type="text"
                            value={biaya.ketTransportasi}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'ketTransportasi', e.target.value)
                            }
                            placeholder="Opsional"
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            3. Biaya Penginapan (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.biayaPenginapan || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'biayaPenginapan', Number(e.target.value) || 0)
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Keterangan Penginapan
                          </label>
                          <input
                            type="text"
                            value={biaya.ketPenginapan}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'ketPenginapan', e.target.value)
                            }
                            placeholder="Opsional"
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            4. Uang Representasi (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.uangRepresentasi || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(
                                idx,
                                'uangRepresentasi',
                                Number(e.target.value) || 0
                              )
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            5. Biaya Taksi (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.biayaTaksi || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'biayaTaksi', Number(e.target.value) || 0)
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            6. Lain-Lain (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.lainLain || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'lainLain', Number(e.target.value) || 0)
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Yang Telah Dibayar Semula (SPPD Rampung)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={biaya.dibayarSemula || ''}
                            onChange={(e) =>
                              updatePegawaiBiaya(idx, 'dibayarSemula', Number(e.target.value) || 0)
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 3: Rincian Perjalanan Dinas & SPPD */}
        <section
          id="sec-perjalanan"
          className="scroll-mt-24 bg-white border border-slate-200/80 rounded-xl p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              3. Rincian Perjalanan Dinas (Untuk &amp; SPPD)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Perjalanan Dinas
              </label>
              <select
                value={draft.jenisPerjalanan}
                onChange={(e) => updateField('jenisPerjalanan', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              >
                <option value="Perjalanan dinas Luar daerah">Perjalanan dinas Luar daerah</option>
                <option value="Perjalanan dinas Dalam daerah">Perjalanan dinas Dalam daerah</option>
                <option value="Perjalanan dinas Luar kota">Perjalanan dinas Luar kota</option>
                <option value="Melaksanakan Tugas">Melaksanakan Tugas</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alat Angkutan yang Dipergunakan (SPPD)
              </label>
              <input
                type="text"
                value={draft.alatAngkutan ?? 'Bus'}
                onChange={(e) => updateField('alatAngkutan', e.target.value)}
                placeholder="Bus / Kendaraan Dinas / Kereta Api"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dalam Rangka (Maksud Perjalanan Dinas) <span className="text-red-600">*</span>
            </label>
            <textarea
              rows={2}
              required
              value={draft.dalamRangka}
              onChange={(e) => updateField('dalamRangka', e.target.value)}
              placeholder="Contoh: menghadiri acara Undangan Rapat Koordinasi Persiapan Penyusunan Ranwal RKPD Tahun 2028"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tujuan Perjalanan Dinas (Alamat Lengkap) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={draft.tujuan}
              onChange={(e) => updateField('tujuan', e.target.value)}
              placeholder="Contoh: Grand HAP Kintamani Hotel, Jl. Raya Telaga Sarangan, Kec. Plaosan, Kab. Magetan"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tempat Berangkat (SPPD 6.a)
              </label>
              <input
                type="text"
                value={draft.tempatBerangkat ?? 'Diskomidag Kab. Trenggalek'}
                onChange={(e) => updateField('tempatBerangkat', e.target.value)}
                placeholder="Diskomidag Kab. Trenggalek"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tempat Tujuan Singkat (SPPD 6.b)
              </label>
              <input
                type="text"
                value={draft.tempatTujuanSingkat ?? ''}
                onChange={(e) => updateField('tempatTujuanSingkat', e.target.value)}
                placeholder="Kosongkan untuk pakai Tujuan Lengkap"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Mulai <span className="text-red-600">*</span>
              </label>
              <input
                type="date"
                required
                value={draft.tanggalMulai}
                onChange={(e) => handleTanggalMulaiChange(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Selesai <span className="text-red-600">*</span>
              </label>
              <input
                type="date"
                required
                min={draft.tanggalMulai}
                value={draft.tanggalSelesai}
                onChange={(e) => updateField('tanggalSelesai', e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Keterangan Lain-lain (SPPD No. 10)
            </label>
            <input
              type="text"
              value={draft.keteranganLain ?? '-'}
              onChange={(e) => updateField('keteranganLain', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] transition-colors"
            />
          </div>

          <div className="text-xs text-slate-500 pt-1 tabular-nums">
            Durasi perjalanan: <span className="font-semibold text-slate-900">{lamaHari} hari</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span>Format surat: {rentangTeks}</span>
          </div>
        </section>

        {/* Section 4: Tanda Tangan Surat Tugas (SPT) */}
        <section
          id="sec-ttd"
          className="scroll-mt-24 bg-white border border-slate-200/80 rounded-xl p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                4. Tanda Tangan Surat Tugas (SPT)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Berlaku khusus untuk Surat Tugas (SPT): tanda tangan basah (kosong), TTD digital (goresan/PNG), atau {'${ttd_pengirim}'}. Bagian tanda tangan pada Lembar SPD, Rincian Biaya, dan Kuitansi tetap dikosongkan.
              </p>
            </div>
            {draft.signature?.mode === 'image' && (
              <button
                type="button"
                onClick={() => setSigModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <PenTool className="w-3.5 h-3.5" />
                Ubah Goresan TTD
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setSignatureMode('none')}
              className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                draft.signature?.mode === 'none'
                  ? 'border-[#0B4635] bg-emerald-50/80 text-[#0B4635] font-semibold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FileSignature className="w-4 h-4 shrink-0" />
              <span>Kosong (TTD Basah)</span>
            </button>

            <button
              type="button"
              onClick={() => setSignatureMode('image')}
              className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                draft.signature?.mode === 'image'
                  ? 'border-[#0B4635] bg-emerald-50/80 text-[#0B4635] font-semibold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PenTool className="w-4 h-4 shrink-0" />
              <span>TTD Digital (Canvas/PNG)</span>
            </button>

            <button
              type="button"
              onClick={() => setSignatureMode('qr')}
              className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                draft.signature?.mode === 'qr'
                  ? 'border-[#0B4635] bg-emerald-50/80 text-[#0B4635] font-semibold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{'${ttd_pengirim}'}</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <label
              htmlFor="show-spt-footer-signature"
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                draft.showSptFooterSignature
                  ? 'border-[#0B4635] bg-emerald-50/60'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-50'
              }`}
            >
              <input
                id="show-spt-footer-signature"
                type="checkbox"
                checked={Boolean(draft.showSptFooterSignature)}
                onChange={(e) => updateField('showSptFooterSignature', e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B4635] focus:ring-[#0B4635] cursor-pointer shrink-0"
              />
              <div className="flex-1 space-y-1.5">
                <div className="text-xs font-semibold text-slate-900">
                  Tampilkan Tanda Tangan pada Surat Tugas (SPT)
                </div>
                <p className="text-xs text-slate-600">
                  {draft.showSptFooterSignature
                    ? 'Aktif: Gambar catatan tanda tangan elektronik (BSrE) ditampilkan pada bagian footer hasil cetak & PDF Surat Tugas (SPT) saja.'
                    : 'Nonaktif: Bagian footer Surat Tugas (SPT) dikosongkan tanpa menampilkan gambar.'}
                </p>
                {draft.showSptFooterSignature && (
                  <div className="mt-2 bg-white border border-slate-200 rounded-lg p-2 max-w-md">
                    <img
                      src={SPT_FOOTER_IMAGE_PATH}
                      alt="Pratinjau Footer Tanda Tangan Surat Tugas"
                      className="w-full h-auto block"
                    />
                  </div>
                )}
              </div>
            </label>
          </div>
        </section>

        {/* Submit Actions */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-wrap items-center justify-end gap-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {isEditing ? 'Simpan Perubahan' : 'Simpan Dokumen'}
          </button>
          <button
            type="button"
            onClick={() => validateAndSubmit('sppd')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            Simpan &amp; Lanjut ke SPPD
          </button>
          <button
            type="button"
            onClick={() => validateAndSubmit('preview')}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4" />
            Simpan &amp; Pratinjau Cetak
          </button>
        </div>
      </form>

      {/* RIGHT: LIVE A4 MINI-PREVIEW SURAT TUGAS (SPT) */}
      <aside className="hidden xl:block sticky top-20 space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-500 px-1">
          <span className="font-semibold text-slate-900">
            Pratinjau: Surat Tugas (SPT)
          </span>
          <span>Otomatis sinkron</span>
        </div>
        <div className="bg-slate-200/70 border border-slate-200/80 rounded-xl p-3 overflow-hidden flex justify-center">
          <SpdDocumentPreview document={draft} settings={settings} scale={0.56} />
        </div>
      </aside>

      <SignaturePadModal
        isOpen={sigModalOpen}
        initialImage={
          draft.signature?.imageDataUrl || settings.defaultSignature?.imageDataUrl
        }
        onClose={() => setSigModalOpen(false)}
        onSave={(dataUrl, saveAsDefault) => {
          updateField('signature', {
            mode: 'image',
            imageDataUrl: dataUrl,
            signedBy: settings.namaPejabat,
            signedAt: new Date().toISOString(),
          });
          if (saveAsDefault) {
            onUpdateDefaultSignature(dataUrl);
          }
          setSigModalOpen(false);
        }}
      />
    </div>
  );
};
