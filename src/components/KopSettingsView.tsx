import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCcw,
  Save,
  Upload,
  PenTool,
  Download,
  FileUp,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { KopSettings, SpdDocument } from '../types/spd';
import { DEFAULT_KOP_SETTINGS, DEFAULT_LOGO_PATH } from '../utils/storage';
import { changeAdminPassword } from '../utils/adminAuth';
import { SignaturePadModal } from './SignaturePadModal';

interface KopSettingsViewProps {
  settings: KopSettings;
  documents: SpdDocument[];
  onSaveSettings: (next: KopSettings) => void;
  onRestoreBackup: (docs: SpdDocument[]) => void;
  onNotify: (msg: string) => void;
  onLockAdmin?: () => void;
  onSessionExpired?: () => void;
}

export const KopSettingsView: React.FC<KopSettingsViewProps> = ({
  settings,
  documents,
  onSaveSettings,
  onRestoreBackup,
  onNotify,
  onLockAdmin,
  onSessionExpired,
}) => {
  const [form, setForm] = useState<KopSettings>(settings);
  const [sigModalOpen, setSigModalOpen] = useState(false);

  const [currentCode, setCurrentCode] = useState('');
  const [newCode, setNewCode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [showCurrentCode, setShowCurrentCode] = useState(false);
  const [showNewCode, setShowNewCode] = useState(false);
  const [showConfirmCode, setShowConfirmCode] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [isUpdatingCode, setIsUpdatingCode] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = (field: keyof KopSettings, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(form);
    onNotify('Pengaturan Kop Surat dan Pejabat berhasil disimpan.');
  };

  const handleResetDefault = () => {
    setForm(DEFAULT_KOP_SETTINGS);
    onSaveSettings(DEFAULT_KOP_SETTINGS);
    onNotify('Pengaturan Kop Surat dikembalikan ke format asli PDF Pemkab Trenggalek.');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const updated = { ...form, logoUrl: reader.result as string };
      setForm(updated);
      onSaveSettings(updated);
      onNotify('Logo instansi berhasil diperbarui.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleBackupJson = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), documents }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_SPD_Trenggalek_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Cadangan ${documents.length} dokumen berhasil diunduh (.json).`);
  };

  const handleRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        const list = Array.isArray(parsed) ? parsed : parsed?.documents;
        if (!Array.isArray(list)) {
          onNotify('Format file cadangan JSON tidak valid.');
          return;
        }
        onRestoreBackup(list);
        onNotify(`Berhasil memulihkan ${list.length} dokumen SPD dari cadangan JSON.`);
      } catch {
        onNotify('Gagal membaca file cadangan JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleChangeAccessCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');

    const cur = currentCode.trim();

    if (!cur || !newCode || !confirmCode) {
      setCodeError('Semua kolom password admin wajib diisi.');
      return;
    }

    if (newCode !== newCode.trim()) {
      setCodeError('Password baru tidak boleh diawali atau diakhiri spasi.');
      return;
    }

    if (
      newCode.length < 8 ||
      newCode.length > 100 ||
      !/[A-Z]/.test(newCode) ||
      !/[a-z]/.test(newCode) ||
      !/[0-9]/.test(newCode) ||
      !/[^A-Za-z0-9\s]/.test(newCode)
    ) {
      setCodeError(
        'Password baru minimal 8 karakter dan wajib mengandung huruf besar, huruf kecil, angka, serta simbol.'
      );
      return;
    }

    if (newCode !== confirmCode) {
      setCodeError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setIsUpdatingCode(true);
    const res = await changeAdminPassword(cur, newCode, confirmCode);
    setIsUpdatingCode(false);

    if (res.sessionExpired) {
      onNotify(res.message);
      onSessionExpired?.();
      return;
    }

    if (!res.ok) {
      setCodeError(res.message);
      return;
    }

    setCurrentCode('');
    setNewCode('');
    setConfirmCode('');
    onNotify(res.message);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Pengaturan Kop Surat &amp; Pejabat Penandatangan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Secara bawaan telah disesuaikan dengan dokumen resmi Dinas Koperasi dan Usaha Mikro dan Perdagangan Kabupaten Trenggalek.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDefault}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4" />
          Kembalikan Bawaan PDF
        </button>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200/80 rounded-xl divide-y divide-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        {/* Logo Section */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center gap-6">
          <div className="w-24 h-28 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-center p-2 shrink-0">
            <img
              src={form.logoUrl || DEFAULT_LOGO_PATH}
              alt="Logo Pemkab Trenggalek"
              className="max-w-full max-h-full object-contain"
            />
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-900">Logo Instansi / Pemerintah Daerah</div>
            <p className="text-xs text-slate-500 max-w-xl">
              Menggunakan lambang resmi Pemerintah Kabupaten Trenggalek yang diekstrak langsung dari dokumen PDF acuan.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Ganti Logo
              </button>
              {form.logoUrl !== DEFAULT_LOGO_PATH && (
                <button
                  type="button"
                  onClick={() => handleChange('logoUrl', DEFAULT_LOGO_PATH)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  Pakai Logo Asli Pemkab
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Kop Text */}
        <div className="p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Identitas Kop Surat</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pemerintah Daerah
              </label>
              <input
                type="text"
                value={form.pemerintah}
                onChange={(e) => handleChange('pemerintah', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Dinas (Baris 1)
              </label>
              <input
                type="text"
                value={form.dinasBaris1}
                onChange={(e) => handleChange('dinasBaris1', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Dinas (Baris 2)
              </label>
              <input
                type="text"
                value={form.dinasBaris2}
                onChange={(e) => handleChange('dinasBaris2', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alamat Lengkap
              </label>
              <input
                type="text"
                value={form.alamat}
                onChange={(e) => handleChange('alamat', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Telepon &amp; Faksimile
              </label>
              <input
                type="text"
                value={form.teleponFaksimile}
                onChange={(e) => handleChange('teleponFaksimile', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Laman &amp; Pos-el
              </label>
              <input
                type="text"
                value={form.lamanPosel}
                onChange={(e) => handleChange('lamanPosel', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
          </div>
        </div>

        {/* Pejabat Penandatangan Kop & Surat Tugas */}
        <div className="p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Pejabat Penandatangan Kop &amp; Surat Tugas (SPT)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pengaturan nama Pejabat Pembuat Komitmen (PPK), KPA, dan PPTK kini terpusat di menu SPPD &rarr; Nama Pejabat Dokumen.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kota / Tempat Ditetapkan
              </label>
              <input
                type="text"
                value={form.kota}
                onChange={(e) => handleChange('kota', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jabatan Penandatangan (Baris 1)
              </label>
              <input
                type="text"
                value={form.kepalaJudulBaris1}
                onChange={(e) => handleChange('kepalaJudulBaris1', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jabatan Penandatangan (Baris 2)
              </label>
              <input
                type="text"
                value={form.kepalaJudulBaris2}
                onChange={(e) => handleChange('kepalaJudulBaris2', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jabatan Penandatangan (Baris 3)
              </label>
              <input
                type="text"
                value={form.kepalaJudulBaris3}
                onChange={(e) => handleChange('kepalaJudulBaris3', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Pejabat (Beserta Gelar)
              </label>
              <input
                type="text"
                value={form.namaPejabat}
                onChange={(e) => handleChange('namaPejabat', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pangkat / Golongan Pejabat
              </label>
              <input
                type="text"
                value={form.pangkatPejabat}
                onChange={(e) => handleChange('pangkatPejabat', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NIP Pejabat (SPT)
              </label>
              <input
                type="text"
                value={form.nipPejabat}
                onChange={(e) => handleChange('nipPejabat', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SKPD Default (SPPD)
              </label>
              <input
                type="text"
                value={form.skpdDefault ?? 'Dinas Komidag Kabupaten Trenggalek'}
                onChange={(e) => handleChange('skpdDefault', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kode Rekening Default
              </label>
              <input
                type="text"
                value={form.kodeRekeningDefault ?? '2.17.01.2.06.09.5.1.02.04.01.0001'}
                onChange={(e) => handleChange('kodeRekeningDefault', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100">
            <div>
              <div className="text-xs font-medium text-slate-700">
                Tanda Tangan Digital Default Pejabat
              </div>
              <div className="text-xs text-slate-500">
                {form.defaultSignature?.imageDataUrl
                  ? 'Tanda tangan digital tersimpan dan siap digunakan pada dokumen baru.'
                  : 'Belum ada tanda tangan digital default.'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {form.defaultSignature?.imageDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      defaultSignature: { mode: 'none' },
                    }))
                  }
                  className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap"
                >
                  Hapus Default
                </button>
              )}
              <button
                type="button"
                onClick={() => setSigModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <PenTool className="w-3.5 h-3.5" />
                Atur Tanda Tangan Default
              </button>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50/80 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Cadangan Database Lokal */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Cadangan &amp; Pemulihan Database Lokal (JSON)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Simpan salinan penuh seluruh {documents.length} dokumen beserta tanda tangannya ke komputer Anda, atau pulihkan di browser lain.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            Pulihkan JSON
          </button>
          <button
            type="button"
            onClick={handleBackupJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Unduh Cadangan JSON
          </button>
        </div>
      </div>

      {/* Keamanan & Pengaturan Kode Akses Administrator */}
      <div className="bg-white border border-slate-200/80 rounded-xl divide-y divide-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0B4635]" />
              Keamanan &amp; Kode Akses Administrator
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mengamankan akses ke menu Database Pegawai dan Pengaturan Kop agar hanya dapat dibuka oleh petugas berwenang.
            </p>
          </div>
          {onLockAdmin && (
            <button
              type="button"
              onClick={onLockAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Kunci Menu Sekarang
            </button>
          )}
        </div>

        <form onSubmit={handleChangeAccessCode} className="p-6 space-y-4">
          {codeError && (
            <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {codeError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password Lama
              </label>
              <div className="relative">
                <input
                  type={showCurrentCode ? 'text' : 'password'}
                  value={currentCode}
                  onChange={(e) => setCurrentCode(e.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentCode((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  aria-label={showCurrentCode ? 'Sembunyikan password lama' : 'Tampilkan password lama'}
                >
                  {showCurrentCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password Baru (Min. 8 karakter kuat)
              </label>
              <div className="relative">
                <input
                  type={showNewCode ? 'text' : 'password'}
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Kombinasi huruf, angka, simbol"
                  className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewCode((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  aria-label={showNewCode ? 'Sembunyikan password baru' : 'Tampilkan password baru'}
                >
                  {showNewCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Konfirmasi Password Baru
              </label>
              <div className="relative">
                <input
                  type={showConfirmCode ? 'text' : 'password'}
                  value={confirmCode}
                  onChange={(e) => setConfirmCode(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Ulangi password baru"
                  className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmCode((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  aria-label={showConfirmCode ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                >
                  {showConfirmCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isUpdatingCode}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {isUpdatingCode ? 'Menyimpan...' : 'Perbarui Password Admin'}
            </button>
          </div>
        </form>
      </div>

      <SignaturePadModal
        isOpen={sigModalOpen}
        initialImage={form.defaultSignature?.imageDataUrl}
        onClose={() => setSigModalOpen(false)}
        onSave={(dataUrl) => {
          const updated: KopSettings = {
            ...form,
            defaultSignature: {
              mode: 'image',
              imageDataUrl: dataUrl,
              signedBy: form.namaPejabat,
              signedAt: new Date().toISOString(),
            },
          };
          setForm(updated);
          onSaveSettings(updated);
          setSigModalOpen(false);
          onNotify('Tanda tangan digital default pejabat berhasil disimpan.');
        }}
      />
    </div>
  );
};
