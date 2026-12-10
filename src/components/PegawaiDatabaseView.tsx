import React, { useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileUp,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { PegawaiMaster } from '../types/spd';
import {
  exportPegawaiDbToExcel,
  parsePegawaiFromExcelFile,
  parsePegawaiFromPdfFile,
} from '../utils/pegawaiPdfImport';
import { deduplicatePegawaiDatabase, generateId } from '../utils/storage';

interface PegawaiDatabaseViewProps {
  pegawaiDb: PegawaiMaster[];
  onSaveDb: (next: PegawaiMaster[]) => void;
  onResetDb: () => void;
  onNotify: (msg: string) => void;
}

interface EditorFormState {
  id: string | null;
  nama: string;
  nip: string;
  pangkatGol: string;
  jabatan: string;
  unitKerja: string;
}

const EMPTY_EDITOR: EditorFormState = {
  id: null,
  nama: '',
  nip: '',
  pangkatGol: '',
  jabatan: '',
  unitKerja: '',
};

export const PegawaiDatabaseView: React.FC<PegawaiDatabaseViewProps> = ({
  pegawaiDb,
  onSaveDb,
  onResetDb,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [golFilter, setGolFilter] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editor, setEditor] = useState<EditorFormState>(EMPTY_EDITOR);
  const [editorError, setEditorError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<PegawaiMaster | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    sourceName: string;
    rows: PegawaiMaster[];
  } | null>(null);
  const [isParsing, setIsParsing] = useState(false);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const pangkatOptions = useMemo(() => {
    const set = new Set<string>();
    pegawaiDb.forEach((p) => {
      if (p.pangkatGol) set.add(p.pangkatGol);
    });
    return Array.from(set);
  }, [pegawaiDb]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pegawaiDb.filter((emp) => {
      if (golFilter && emp.pangkatGol !== golFilter) return false;
      if (!q) return true;
      return (
        emp.nama.toLowerCase().includes(q) ||
        emp.nip.toLowerCase().includes(q) ||
        emp.pangkatGol.toLowerCase().includes(q) ||
        emp.jabatan.toLowerCase().includes(q) ||
        (emp.unitKerja || '').toLowerCase().includes(q)
      );
    });
  }, [pegawaiDb, query, golFilter]);

  const openAdd = () => {
    setEditor(EMPTY_EDITOR);
    setEditorError('');
    setEditorOpen(true);
  };

  const openEdit = (emp: PegawaiMaster) => {
    setEditor({
      id: emp.id,
      nama: emp.nama,
      nip: emp.nip,
      pangkatGol: emp.pangkatGol,
      jabatan: emp.jabatan,
      unitKerja: emp.unitKerja || '',
    });
    setEditorError('');
    setEditorOpen(true);
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const nama = editor.nama.trim();
    const nip = editor.nip.trim();
    if (!nama) {
      setEditorError('Nama pegawai wajib diisi.');
      return;
    }

    const normName = nama.toLowerCase().replace(/\s+/g, ' ');
    const normNip = nip.replace(/\D/g, '');
    const duplicate = pegawaiDb.find((item) => {
      if (editor.id && item.id === editor.id) return false;
      if (item.nama.trim().toLowerCase().replace(/\s+/g, ' ') === normName) return true;
      if (normNip && item.nip.replace(/\D/g, '') === normNip) return true;
      return false;
    });

    if (duplicate) {
      setEditorError(
        `Data ganda terdeteksi: pegawai dengan nama atau NIP tersebut sudah terdaftar (${duplicate.nama}).`
      );
      return;
    }

    const entry: PegawaiMaster = {
      id: editor.id || generateId('ref'),
      nama,
      nip,
      pangkatGol: editor.pangkatGol.trim(),
      jabatan: editor.jabatan.trim(),
      unitKerja: editor.unitKerja.trim(),
    };

    const next = editor.id
      ? pegawaiDb.map((item) => (item.id === editor.id ? entry : item))
      : [entry, ...pegawaiDb];

    onSaveDb(next);
    setEditorOpen(false);
    onNotify(
      editor.id
        ? `Data pegawai "${entry.nama}" berhasil diperbarui.`
        : `Pegawai "${entry.nama}" berhasil ditambahkan ke database.`
    );
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsParsing(true);
    try {
      const rows = await parsePegawaiFromPdfFile(file);
      setPendingImport({ sourceName: file.name, rows });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membaca file PDF pegawai.');
    } finally {
      setIsParsing(false);
      e.target.value = '';
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsParsing(true);
    try {
      const rows = await parsePegawaiFromExcelFile(file);
      setPendingImport({ sourceName: file.name, rows });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membaca file Excel pegawai.');
    } finally {
      setIsParsing(false);
      e.target.value = '';
    }
  };

  const applyImport = (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    if (mode === 'replace') {
      onSaveDb(deduplicatePegawaiDatabase(pendingImport.rows));
      onNotify(
        `Database pegawai diperbarui dengan ${pendingImport.rows.length} pegawai dari "${pendingImport.sourceName}". Data SPD tersimpan tetap aman.`
      );
    } else {
      // Perbarui yang cocok NIP/nama dan tambahkan yang baru tanpa duplikasi
      const mapByNip = new Map<string, PegawaiMaster>();
      const mapByName = new Map<string, PegawaiMaster>();
      pendingImport.rows.forEach((r) => {
        const cleanNip = r.nip.replace(/\D/g, '');
        if (cleanNip) mapByNip.set(cleanNip, r);
        mapByName.set(r.nama.toLowerCase().replace(/\s+/g, ' '), r);
      });

      const updatedExisting = pegawaiDb.map((old) => {
        const cleanNip = old.nip.replace(/\D/g, '');
        const match =
          (cleanNip && mapByNip.get(cleanNip)) ||
          mapByName.get(old.nama.toLowerCase().replace(/\s+/g, ' '));
        return match ? { ...match, id: old.id } : old;
      });

      const merged = deduplicatePegawaiDatabase([...updatedExisting, ...pendingImport.rows]);
      onSaveDb(merged);
      onNotify(
        `Berhasil menggabungkan ${pendingImport.rows.length} data dari "${pendingImport.sourceName}". Total database: ${merged.length} pegawai.`
      );
    }
    setPendingImport(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Database Referensi Pegawai
          </h1>
          <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
            {pegawaiDb.length} pegawai terdaftar · Tersedia otomatis pada pilihan Auto-Fill di Formulir Input &amp; Rincian Biaya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handlePdfUpload}
            className="hidden"
          />
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelUpload}
            className="hidden"
          />

          <button
            type="button"
            disabled={isParsing}
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {isParsing ? 'Membaca PDF...' : 'Perbarui dari PDF Terbaru'}
          </button>
          <button
            type="button"
            disabled={isParsing}
            onClick={() => excelInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            Impor Excel/CSV
          </button>
          <button
            type="button"
            onClick={() => {
              exportPegawaiDbToExcel(pegawaiDb);
              onNotify(`Database ${pegawaiDb.length} pegawai berhasil diekspor ke Excel.`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => {
              onResetDb();
              onNotify('Database pegawai dikembalikan ke 104 data PDF asli.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset PDF Asli
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Pegawai
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama pegawai, NIP, pangkat/golongan, jabatan, atau unit kerja..."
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

        <select
          value={golFilter}
          onChange={(e) => setGolFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] sm:max-w-[260px] transition-colors"
        >
          <option value="">Semua Pangkat / Golongan</option>
          {pangkatOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>

      {/* Tabel Pegawai */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            Tidak Ada Data Pegawai yang Cocok
          </h2>
          <p className="text-sm text-slate-500">
            Ubah kata kunci pencarian atau tambahkan pegawai baru ke database.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 w-12">No</th>
                  <th className="py-3 px-4 min-w-[210px]">Nama Pegawai</th>
                  <th className="py-3 px-4 min-w-[175px]">NIP</th>
                  <th className="py-3 px-4 min-w-[180px]">Pangkat / Golongan</th>
                  <th className="py-3 px-4 min-w-[240px]">Jabatan</th>
                  <th className="py-3 px-4 text-right w-28">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {filtered.map((emp, idx) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className="py-2.5 px-4">
                      <div className="text-xs sm:text-sm font-medium text-slate-900">
                        {emp.nama}
                      </div>
                      {emp.unitKerja && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{emp.unitKerja}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {emp.nip || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {emp.pangkatGol || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {emp.jabatan || '-'}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(emp)}
                          className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                          title="Edit data pegawai"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(emp)}
                          className="p-1.5 text-red-700 bg-white border border-slate-200 rounded-lg hover:bg-red-50 hover:border-red-200 transition-colors"
                          title="Hapus pegawai dari database"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Pegawai */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50/80 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editor.id ? 'Edit Data Pegawai' : 'Tambah Pegawai ke Database'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditor} className="p-5 space-y-4">
              {editorError && (
                <div className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {editorError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Pegawai <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editor.nama}
                  onChange={(e) => setEditor((p) => ({ ...p, nama: e.target.value }))}
                  placeholder="Contoh: IKA SETYOWATI, STP"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    NIP
                  </label>
                  <input
                    type="text"
                    value={editor.nip}
                    onChange={(e) => setEditor((p) => ({ ...p, nip: e.target.value }))}
                    placeholder="198409112011012007"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pangkat / Golongan
                  </label>
                  <input
                    type="text"
                    value={editor.pangkatGol}
                    onChange={(e) => setEditor((p) => ({ ...p, pangkatGol: e.target.value }))}
                    placeholder="Penata Tingkat I / III/d"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jabatan
                </label>
                <input
                  type="text"
                  value={editor.jabatan}
                  onChange={(e) => setEditor((p) => ({ ...p, jabatan: e.target.value }))}
                  placeholder="Contoh: Analis Perdagangan Ahli Muda"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unit Kerja (Opsional)
                </label>
                <input
                  type="text"
                  value={editor.unitKerja}
                  onChange={(e) => setEditor((p) => ({ ...p, unitKerja: e.target.value }))}
                  placeholder="Dinas Koperasi dan Usaha Mikro dan Perdagangan"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors"
                >
                  Simpan Pegawai
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Hapus Pegawai dari Database?
            </h3>
            <p className="text-sm text-slate-600">
              Pegawai <span className="font-semibold text-slate-900">{pendingDelete.nama}</span> akan dihapus dari daftar pilihan referensi. Dokumen SPD yang sudah tersimpan tidak akan terpengaruh.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveDb(pegawaiDb.filter((item) => item.id !== pendingDelete.id));
                  onNotify(`Pegawai "${pendingDelete.nama}" dihapus dari database.`);
                  setPendingDelete(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Pembaruan Database dari PDF/Excel */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200/80 rounded-xl shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Pembaruan Database Pegawai
            </h3>
            <p className="text-sm text-slate-600">
              Berhasil mengekstrak <span className="font-semibold text-slate-900 tabular-nums">{pendingImport.rows.length} pegawai</span> dari file <span className="font-mono text-xs text-slate-800">{pendingImport.sourceName}</span>. Seluruh data perjalanan dinas (SPD) yang sudah tersimpan tetap dipertahankan.
            </p>
            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg text-xs divide-y divide-slate-100">
              {pendingImport.rows.slice(0, 8).map((r) => (
                <div key={r.id} className="px-3 py-1.5 flex justify-between gap-2">
                  <span className="font-medium text-slate-900 truncate">{r.nama}</span>
                  <span className="font-mono text-slate-500 shrink-0">{r.nip || '-'}</span>
                </div>
              ))}
              {pendingImport.rows.length > 8 && (
                <div className="px-3 py-1.5 text-slate-500 text-center">
                  ... dan {pendingImport.rows.length - 8} pegawai lainnya
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => applyImport('merge')}
                className="px-3.5 py-2 text-xs font-semibold text-[#0B4635] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
              >
                Gabungkan &amp; Perbarui
              </button>
              <button
                type="button"
                onClick={() => applyImport('replace')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] transition-colors"
              >
                Ganti Daftar Referensi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
