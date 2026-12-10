import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { BIDANG_PEMBUAT_OPTIONS, SpdDocument } from '../types/spd';
import {
  hitungLamaHari,
  parseSingleIndoDateToIso,
  parseTanggalRangeToIso,
} from './dateFormat';
import { createEmptyBiaya, generateId, getPegawaiBiayaTotal } from './storage';
import { extractBirthDateFromNip } from './terbilang';

type ColumnKind = 'index' | 'status' | 'text' | 'date' | 'int' | 'currency';

interface ExportColumnSpec {
  key: string;
  header: string;
  kind: ColumnKind;
  align: 'left' | 'center' | 'right';
  minWidth: number;
  maxWidth: number;
  wrapText?: boolean;
  numFmt?: string;
  bold?: boolean;
}

const EXPORT_COLUMNS: ExportColumnSpec[] = [
  { key: 'no', header: 'No', kind: 'index', align: 'center', minWidth: 6, maxWidth: 8, numFmt: '0' },
  {
    key: 'statusDokumen',
    header: 'STATUS DOKUMEN',
    kind: 'status',
    align: 'center',
    minWidth: 18,
    maxWidth: 20,
    bold: true,
  },
  {
    key: 'nomorSurat',
    header: 'Nomor Surat',
    kind: 'text',
    align: 'left',
    minWidth: 24,
    maxWidth: 36,
    numFmt: '@',
  },
  {
    key: 'namaDokumen',
    header: 'Nama Dokumen / Dalam Rangka',
    kind: 'text',
    align: 'left',
    minWidth: 34,
    maxWidth: 52,
    wrapText: true,
  },
  {
    key: 'pembuatSpd',
    header: 'Pengguna / Pembuat SPD',
    kind: 'text',
    align: 'left',
    minWidth: 22,
    maxWidth: 32,
    wrapText: true,
  },
  {
    key: 'bidangPembuat',
    header: 'BIDANG / BAGIAN PEMBUAT SPD',
    kind: 'text',
    align: 'left',
    minWidth: 30,
    maxWidth: 48,
    wrapText: true,
  },
  {
    key: 'tanggalPembuatan',
    header: 'Tanggal Pembuatan',
    kind: 'date',
    align: 'center',
    minWidth: 19,
    maxWidth: 20,
    numFmt: 'dd/mm/yyyy',
  },
  {
    key: 'tanggalSurat',
    header: 'Tanggal Surat',
    kind: 'date',
    align: 'center',
    minWidth: 16,
    maxWidth: 18,
    numFmt: 'dd/mm/yyyy',
  },
  {
    key: 'jenisPerjalanan',
    header: 'Jenis Perjalanan',
    kind: 'text',
    align: 'left',
    minWidth: 24,
    maxWidth: 32,
    wrapText: true,
  },
  {
    key: 'dasar',
    header: 'Dasar',
    kind: 'text',
    align: 'left',
    minWidth: 32,
    maxWidth: 52,
    wrapText: true,
  },
  {
    key: 'tujuan',
    header: 'Tujuan',
    kind: 'text',
    align: 'left',
    minWidth: 28,
    maxWidth: 46,
    wrapText: true,
  },
  {
    key: 'tempatBerangkat',
    header: 'Tempat Berangkat',
    kind: 'text',
    align: 'left',
    minWidth: 22,
    maxWidth: 32,
    wrapText: true,
  },
  {
    key: 'alatAngkutan',
    header: 'Alat Angkutan',
    kind: 'text',
    align: 'center',
    minWidth: 16,
    maxWidth: 22,
  },
  {
    key: 'tanggalMulai',
    header: 'Tanggal Mulai',
    kind: 'date',
    align: 'center',
    minWidth: 16,
    maxWidth: 18,
    numFmt: 'dd/mm/yyyy',
  },
  {
    key: 'tanggalSelesai',
    header: 'Tanggal Selesai',
    kind: 'date',
    align: 'center',
    minWidth: 16,
    maxWidth: 18,
    numFmt: 'dd/mm/yyyy',
  },
  {
    key: 'lamaHari',
    header: 'Lama (Hari)',
    kind: 'int',
    align: 'center',
    minWidth: 13,
    maxWidth: 15,
    numFmt: '#,##0',
  },
  {
    key: 'namaPegawai',
    header: 'Nama Pegawai',
    kind: 'text',
    align: 'left',
    minWidth: 24,
    maxWidth: 36,
    wrapText: true,
  },
  {
    key: 'nip',
    header: 'NIP',
    kind: 'text',
    align: 'center',
    minWidth: 22,
    maxWidth: 26,
    numFmt: '@',
  },
  {
    key: 'pangkatGol',
    header: 'Pangkat/Golongan',
    kind: 'text',
    align: 'center',
    minWidth: 18,
    maxWidth: 26,
    wrapText: true,
  },
  {
    key: 'jabatan',
    header: 'Jabatan',
    kind: 'text',
    align: 'left',
    minWidth: 26,
    maxWidth: 44,
    wrapText: true,
  },
  {
    key: 'kodeRekening',
    header: 'Kode Rekening',
    kind: 'text',
    align: 'left',
    minWidth: 28,
    maxWidth: 36,
    numFmt: '@',
  },
  {
    key: 'skpd',
    header: 'SKPD',
    kind: 'text',
    align: 'left',
    minWidth: 26,
    maxWidth: 38,
    wrapText: true,
  },
  {
    key: 'subKegiatan',
    header: 'Sub Kegiatan',
    kind: 'text',
    align: 'left',
    minWidth: 28,
    maxWidth: 44,
    wrapText: true,
  },
  {
    key: 'kegiatan',
    header: 'Kegiatan',
    kind: 'text',
    align: 'left',
    minWidth: 26,
    maxWidth: 40,
    wrapText: true,
  },
  {
    key: 'tahunAnggaran',
    header: 'Tahun Anggaran',
    kind: 'text',
    align: 'center',
    minWidth: 16,
    maxWidth: 18,
    numFmt: '@',
  },
  {
    key: 'uangHarian',
    header: 'Uang Harian',
    kind: 'currency',
    align: 'right',
    minWidth: 16,
    maxWidth: 20,
    numFmt: '#,##0',
  },
  {
    key: 'biayaTransportasi',
    header: 'Biaya Transportasi',
    kind: 'currency',
    align: 'right',
    minWidth: 19,
    maxWidth: 22,
    numFmt: '#,##0',
  },
  {
    key: 'biayaPenginapan',
    header: 'Biaya Penginapan',
    kind: 'currency',
    align: 'right',
    minWidth: 18,
    maxWidth: 22,
    numFmt: '#,##0',
  },
  {
    key: 'uangRepresentasi',
    header: 'Uang Representasi',
    kind: 'currency',
    align: 'right',
    minWidth: 19,
    maxWidth: 22,
    numFmt: '#,##0',
  },
  {
    key: 'biayaTaksi',
    header: 'Biaya Taksi',
    kind: 'currency',
    align: 'right',
    minWidth: 15,
    maxWidth: 20,
    numFmt: '#,##0',
  },
  {
    key: 'lainLain',
    header: 'Lain-Lain',
    kind: 'currency',
    align: 'right',
    minWidth: 15,
    maxWidth: 20,
    numFmt: '#,##0',
  },
  {
    key: 'totalBiaya',
    header: 'Total Biaya',
    kind: 'currency',
    align: 'right',
    minWidth: 16,
    maxWidth: 22,
    numFmt: '#,##0',
    bold: true,
  },
];

function normalizeBidangPembuat(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  const exact = BIDANG_PEMBUAT_OPTIONS.find(
    (opt) => opt.toLowerCase() === clean.toLowerCase()
  );
  return exact || clean;
}

function toExcelDate(value?: string): Date | string {
  if (!value) return '-';
  const trimmed = value.trim();
  if (!trimmed) return '-';

  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (year && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(Date.UTC(year, month - 1, day));
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    try {
      const jakartaYmd = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(parsed);
      const parts = jakartaYmd.split('-');
      if (parts.length === 3) {
        return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
      }
    } catch {
      return new Date(
        Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
      );
    }
  }

  const isoFromIndo = parseSingleIndoDateToIso(trimmed);
  if (isoFromIndo) {
    const [y, m, d] = isoFromIndo.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }

  return trimmed;
}

function formatWibDateTimeLabel(date: Date): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function getExportStatusLabel(doc: SpdDocument): 'AKTIF' | 'TIDAK AKTIF' {
  return doc.docStatus === 'Tidak Aktif' ? 'TIDAK AKTIF' : 'AKTIF';
}

function triggerWorkbookDownload(buffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function buildSpdExportWorkbook(
  documents: SpdDocument[],
  scopeLabel?: string
): Promise<{ workbook: ExcelJS.Workbook; rowCount: number }> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Sistem Administrasi SPD Komidag Kabupaten Trenggalek';
  workbook.created = new Date();
  workbook.modified = new Date();

  const worksheet = workbook.addWorksheet('DATA SPD', {
    views: [{ state: 'frozen', xSplit: 0, ySplit: 4, topLeftCell: 'A5', activeCell: 'A5' }],
    properties: { defaultRowHeight: 22 },
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '4:4',
    },
  });

  const totalAktif = documents.filter((d) => getExportStatusLabel(d) === 'AKTIF').length;
  const totalTidakAktif = documents.length - totalAktif;

  // Baris 1-3: Judul & informasi ekspor tanpa merge cell pada tabel data utama
  const titleRow = worksheet.getRow(1);
  titleRow.getCell(1).value = scopeLabel
    ? `DATABASE ADMINISTRASI SPD (${scopeLabel.toUpperCase()}) - DINAS KOMIDAG KAB. TRENGGALEK`
    : 'DATABASE ADMINISTRASI SURAT PERJALANAN DINAS (SPD) - DINAS KOMIDAG KAB. TRENGGALEK';
  titleRow.getCell(1).font = {
    name: 'Calibri',
    size: 13,
    bold: true,
    color: { argb: 'FF0B4635' },
  };
  titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  titleRow.height = 26;

  const subtitleRow = worksheet.getRow(2);
  subtitleRow.getCell(1).value = `Diekspor pada: ${formatWibDateTimeLabel(
    new Date()
  )} WIB  |  Cakupan: ${scopeLabel || 'Seluruh Bidang'}  |  Total Dokumen: ${documents.length} (${totalAktif} AKTIF, ${totalTidakAktif} TIDAK AKTIF)`;
  subtitleRow.getCell(1).font = {
    name: 'Calibri',
    size: 10,
    italic: true,
    color: { argb: 'FF475569' },
  };
  subtitleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  subtitleRow.height = 20;

  worksheet.getRow(3).height = 8;

  // Baris 4: Header Tabel Utama
  const HEADER_ROW_NUM = 4;
  const headerRow = worksheet.getRow(HEADER_ROW_NUM);
  headerRow.height = 32;

  const headerBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF073024' } },
    left: { style: 'thin', color: { argb: 'FF145A45' } },
    bottom: { style: 'medium', color: { argb: 'FF073024' } },
    right: { style: 'thin', color: { argb: 'FF145A45' } },
  };

  const cellBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  EXPORT_COLUMNS.forEach((col, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = col.header;
    cell.font = {
      name: 'Calibri',
      size: 10.5,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B4635' },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = headerBorder;
  });

  // Baris data mulai baris 5
  const maxContentWidths = EXPORT_COLUMNS.map((col) => col.header.length + 5);
  let rowIndex = 0;

  for (const doc of documents) {
    const statusLabel = getExportStatusLabel(doc);
    const employees =
      doc.pegawai.length > 0
        ? doc.pegawai
        : [
            {
              id: 'empty',
              nama: '-',
              nip: '-',
              pangkatGol: '-',
              jabatan: '-',
              biaya: createEmptyBiaya(),
            },
          ];

    for (const emp of employees) {
      rowIndex += 1;
      const excelRowNum = HEADER_ROW_NUM + rowIndex;
      const excelRow = worksheet.getRow(excelRowNum);
      const isEvenRow = rowIndex % 2 === 0;
      const b = emp.biaya || createEmptyBiaya();
      const totalBiaya = getPegawaiBiayaTotal(b);

      const record: Record<string, string | number | Date> = {
        no: rowIndex,
        statusDokumen: statusLabel,
        nomorSurat: String(doc.nomorSurat || '-'),
        namaDokumen: String(doc.dalamRangka || doc.nomorSurat || 'Dokumen SPD'),
        pembuatSpd: String(doc.ownerName || 'Pengguna SPD'),
        bidangPembuat: String(doc.bidangPembuat || '-'),
        tanggalPembuatan: toExcelDate(doc.createdAt || doc.tanggalSurat),
        tanggalSurat: toExcelDate(doc.tanggalSurat),
        jenisPerjalanan: String(doc.jenisPerjalanan || 'Perjalanan dinas Luar daerah'),
        dasar: String(doc.dasar || '-'),
        tujuan: String(doc.tujuan || '-'),
        tempatBerangkat: String(doc.tempatBerangkat || 'Diskomidag Kab. Trenggalek'),
        alatAngkutan: String(doc.alatAngkutan || 'Bus'),
        tanggalMulai: toExcelDate(doc.tanggalMulai),
        tanggalSelesai: toExcelDate(doc.tanggalSelesai),
        lamaHari: hitungLamaHari(doc.tanggalMulai, doc.tanggalSelesai),
        namaPegawai: String(emp.nama || '-'),
        nip: String(emp.nip || '-'),
        pangkatGol: String(emp.pangkatGol || '-'),
        jabatan: String(emp.jabatan || '-'),
        kodeRekening: String(doc.kodeRekening || '-'),
        skpd: String(doc.skpd || 'Dinas Komidag Kabupaten Trenggalek'),
        subKegiatan: String(doc.subKegiatan || '-'),
        kegiatan: String(doc.kegiatan || '-'),
        tahunAnggaran: String(doc.tahunAnggaran || doc.tanggalSurat?.slice(0, 4) || '2026'),
        uangHarian: Number(b.uangHarian) || 0,
        biayaTransportasi: Number(b.biayaTransportasi) || 0,
        biayaPenginapan: Number(b.biayaPenginapan) || 0,
        uangRepresentasi: Number(b.uangRepresentasi) || 0,
        biayaTaksi: Number(b.biayaTaksi) || 0,
        lainLain: Number(b.lainLain) || 0,
        totalBiaya: Number(totalBiaya) || 0,
      };

      let maxWrappedLines = 1;

      EXPORT_COLUMNS.forEach((col, colIdx) => {
        const cell = excelRow.getCell(colIdx + 1);
        const val = record[col.key];
        cell.value = val;

        if (col.numFmt) {
          cell.numFmt = col.numFmt;
        }

        // Hitung kebutuhan lebar & tinggi baris
        const displayStr =
          val instanceof Date
            ? '22/10/2026'
            : col.kind === 'currency' || col.kind === 'int'
              ? Number(val).toLocaleString('id-ID')
              : String(val ?? '');
        const lines = displayStr.split('\n');
        const longestLine = lines.reduce((m, line) => Math.max(m, line.length), 0);
        maxContentWidths[colIdx] = Math.max(maxContentWidths[colIdx], longestLine + 3);

        const targetWidth = Math.min(
          col.maxWidth,
          Math.max(col.minWidth, maxContentWidths[colIdx])
        );
        if (col.wrapText) {
          const usableChars = Math.max(targetWidth - 3, 12);
          const wrappedCount = lines.reduce(
            (sum, line) => sum + Math.max(1, Math.ceil(line.length / usableChars)),
            0
          );
          maxWrappedLines = Math.max(maxWrappedLines, wrappedCount);
        }

        cell.alignment = {
          horizontal: col.align,
          vertical: 'middle',
          wrapText: Boolean(col.wrapText),
        };
        cell.border = cellBorder;

        if (col.kind === 'status') {
          const isAktif = statusLabel === 'AKTIF';
          cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: true,
            color: { argb: isAktif ? 'FF166534' : 'FF991B1B' },
          };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isAktif ? 'FFDCFCE7' : 'FFFEE2E2' },
          };
          cell.border = {
            top: { style: 'thin', color: { argb: isAktif ? 'FF86EFAC' : 'FFFCA5A5' } },
            left: { style: 'thin', color: { argb: isAktif ? 'FF86EFAC' : 'FFFCA5A5' } },
            bottom: { style: 'thin', color: { argb: isAktif ? 'FF86EFAC' : 'FFFCA5A5' } },
            right: { style: 'thin', color: { argb: isAktif ? 'FF86EFAC' : 'FFFCA5A5' } },
          };
        } else {
          cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: Boolean(col.bold),
            color: { argb: 'FF0F172A' },
          };
          if (isEvenRow) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF8FAFC' },
            };
          } else {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFFFFFFF' },
            };
          }
        }
      });

      excelRow.height = Math.min(140, Math.max(22, maxWrappedLines * 15 + 8));
    }
  }

  // Terapkan lebar kolom otomatis setelah seluruh baris selesai diukur
  EXPORT_COLUMNS.forEach((col, colIdx) => {
    const computedWidth = Math.min(
      col.maxWidth,
      Math.max(col.minWidth, maxContentWidths[colIdx])
    );
    worksheet.getColumn(colIdx + 1).width = computedWidth;
  });

  // Aktifkan AutoFilter pada seluruh header kolom tabel utama
  const lastRowNum = Math.max(HEADER_ROW_NUM, HEADER_ROW_NUM + rowIndex);
  worksheet.autoFilter = {
    from: { row: HEADER_ROW_NUM, column: 1 },
    to: { row: lastRowNum, column: EXPORT_COLUMNS.length },
  };

  return { workbook, rowCount: rowIndex };
}

export async function exportSpdToExcel(
  documents: SpdDocument[],
  fileName?: string,
  scopeLabel?: string
): Promise<number> {
  const { workbook, rowCount } = await buildSpdExportWorkbook(documents, scopeLabel);
  const buffer = await workbook.xlsx.writeBuffer();
  const todayStamp = new Date().toISOString().slice(0, 10);
  const safeScope = scopeLabel
    ? scopeLabel
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
    : '';
  const outputName =
    fileName ||
    (safeScope
      ? `Database_SPD_${safeScope}_${todayStamp}.xlsx`
      : `Database_SPD_Pemkab_Trenggalek_${todayStamp}.xlsx`);
  triggerWorkbookDownload(buffer as ArrayBuffer, outputName);
  return rowCount;
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const candidate of candidates) {
    const found = entries.find(
      ([k]) => k.trim().toLowerCase() === candidate.trim().toLowerCase()
    );
    if (found && found[1] !== undefined && found[1] !== null) {
      return String(found[1]).trim();
    }
  }
  return '';
}

function getNumberField(row: Record<string, unknown>, candidates: string[]): number {
  const str = getField(row, candidates);
  if (!str) return 0;
  const cleaned = Number(str.replace(/[^\d.-]/g, ''));
  return Number.isFinite(cleaned) ? cleaned : 0;
}

function detectHeaderRowIndex(sheet: XLSX.WorkSheet): number {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const knownHeaders = new Set([
    'nomor surat',
    'nama',
    'nama pegawai',
    'dalam rangka',
    'nama dokumen / dalam rangka',
    'nama dokumen',
    'tujuan',
    'status dokumen',
    'bidang / bagian pembuat spd',
  ]);

  const limit = Math.min(matrix.length, 15);
  for (let i = 0; i < limit; i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    let matches = 0;
    for (const cell of row) {
      const normalized = String(cell || '').trim().toLowerCase();
      if (knownHeaders.has(normalized)) {
        matches += 1;
      }
    }
    if (matches >= 2) {
      return i;
    }
  }
  return 0;
}

export async function importSpdFromExcel(
  file: File
): Promise<{ documents: SpdDocument[]; rowCount: number }> {
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls') && !lowerName.endsWith('.csv')) {
    throw new Error('Format file tidak didukung. Gunakan file Excel (.xlsx, .xls, atau .csv).');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const preferredSheetName =
    workbook.SheetNames.find((name) => name.trim().toUpperCase() === 'DATA SPD') ||
    workbook.SheetNames[0];
  if (!preferredSheetName) {
    throw new Error('File Excel tidak memiliki lembar kerja (sheet).');
  }

  const sheet = workbook.Sheets[preferredSheetName];
  const headerRowIndex = detectHeaderRowIndex(sheet);
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    range: headerRowIndex,
    defval: '',
    raw: false,
  });

  if (rawRows.length === 0) {
    throw new Error('File Excel kosong atau tidak berisi baris data.');
  }

  const grouped = new Map<string, SpdDocument>();
  const seenEmpPerGroup = new Map<string, Set<string>>();
  let importedRowCount = 0;

  for (const row of rawRows) {
    const nama = getField(row, ['Nama Pegawai', 'Nama']);
    const nip = getField(row, ['NIP', 'NIP.']);
    const pangkatGol = getField(row, ['Pangkat/Golongan', 'Pangkat / Gol', 'Pangkat', 'Golongan']);
    const jabatan = getField(row, ['Jabatan']);
    const bidangPembuat = normalizeBidangPembuat(
      getField(row, [
        'BIDANG / BAGIAN PEMBUAT SPD',
        'BIDANG / BAGIAN YANG MEMBUAT SPD',
        'Bidang Pembuat SPD',
        'Bidang / Bagian',
        'Bidang',
      ])
    );
    const dalamRangka = getField(row, [
      'Nama Dokumen / Dalam Rangka',
      'Dalam Rangka',
      'Nama Dokumen',
      'Maksud',
      'Keperluan',
    ]);
    const tujuan = getField(row, ['Tujuan', 'Tujuan Perjalanan Dinas']);
    const tanggalStr = getField(row, ['Tanggal', 'Tanggal Perjalanan']);
    const nomorSurat = getField(row, ['Nomor Surat', 'Nomor']);
    const ownerName = getField(row, [
      'Pengguna / Pembuat SPD',
      'Nama Pengguna',
      'Pembuat SPD',
    ]);
    const jenisPerjalanan =
      getField(row, ['Jenis Perjalanan']) || 'Perjalanan dinas Luar daerah';
    const dasar = getField(row, ['Dasar', 'Dasar Surat']);
    const mulaiCol = getField(row, ['Tanggal Mulai']);
    const selesaiCol = getField(row, ['Tanggal Selesai']);
    const tanggalSuratCol = getField(row, ['Tanggal Surat']);
    const tanggalPembuatanCol = getField(row, ['Tanggal Pembuatan']);
    const alatAngkutan = getField(row, ['Alat Angkutan']) || 'Bus';
    const tempatBerangkat =
      getField(row, ['Tempat Berangkat']) || 'Diskomidag Kab. Trenggalek';
    const kodeRekening =
      getField(row, ['Kode Rekening']) || '2.17.01.2.06.09.5.1.02.04.01.0001';
    const skpd = getField(row, ['SKPD']) || 'Dinas Komidag Kabupaten Trenggalek';
    const subKegiatan =
      getField(row, ['Sub Kegiatan']) ||
      'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD';
    const kegiatan = getField(row, ['Kegiatan']) || 'Administrasi Umum Perangkat Daerah';
    const tahunAnggaranCol = getField(row, ['Tahun Anggaran']);

    if (!nama && !dalamRangka && !tujuan) continue;

    importedRowCount++;

    const parsedRange = parseTanggalRangeToIso(tanggalStr);
    const tanggalMulai = parseSingleIndoDateToIso(mulaiCol) || parsedRange.mulai;
    const tanggalSelesai = parseSingleIndoDateToIso(selesaiCol) || parsedRange.selesai;
    const tanggalSurat =
      parseSingleIndoDateToIso(tanggalSuratCol) ||
      tanggalMulai ||
      new Date().toISOString().slice(0, 10);
    const parsedCreatedDate = parseSingleIndoDateToIso(tanggalPembuatanCol);
    const createdAtIso = parsedCreatedDate
      ? `${parsedCreatedDate}T08:00:00.000Z`
      : new Date().toISOString();

    const groupKey = [
      nomorSurat || 'NO_NUM',
      dalamRangka,
      tujuan,
      tanggalMulai,
      tanggalSelesai,
    ].join('||');

    const pegawaiEntry = {
      id: generateId('peg'),
      nama: nama || '-',
      nip: nip || '-',
      pangkatGol: pangkatGol || '-',
      jabatan: jabatan || '-',
      tingkatBiaya: pangkatGol || '-',
      tanggalLahir: extractBirthDateFromNip(nip),
      biaya: {
        ...createEmptyBiaya(),
        uangHarian: getNumberField(row, ['Uang Harian']),
        biayaTransportasi: getNumberField(row, ['Biaya Transportasi']),
        biayaPenginapan: getNumberField(row, ['Biaya Penginapan']),
        uangRepresentasi: getNumberField(row, ['Uang Representasi']),
        biayaTaksi: getNumberField(row, ['Biaya Taksi']),
        lainLain: getNumberField(row, ['Lain-Lain']),
      },
    };

    const empDedupeKey = `${(nama || '').toLowerCase()}||${(nip || '').replace(/\s+/g, '')}`;
    const existing = grouped.get(groupKey);
    if (existing) {
      if (!existing.bidangPembuat && bidangPembuat) {
        existing.bidangPembuat = bidangPembuat;
      }
      const empSet = seenEmpPerGroup.get(groupKey)!;
      if (!empSet.has(empDedupeKey)) {
        empSet.add(empDedupeKey);
        existing.pegawai.push(pegawaiEntry);
      }
    } else {
      const now = new Date().toISOString();
      seenEmpPerGroup.set(groupKey, new Set([empDedupeKey]));
      grouped.set(groupKey, {
        id: generateId('spd'),
        nomorSurat:
          nomorSurat || `000.1.2.3/      /406.021/${tanggalSurat.slice(0, 4) || '2026'}`,
        bidangPembuat,
        ownerName: ownerName && ownerName !== '-' ? ownerName : undefined,
        lembarKe: '...............',
        kodeNo: '...............',
        dasar,
        jenisPerjalanan,
        dalamRangka,
        tujuan,
        tempatBerangkat,
        tempatTujuanSingkat: tujuan,
        alatAngkutan,
        tanggalMulai,
        tanggalSelesai: tanggalSelesai < tanggalMulai ? tanggalMulai : tanggalSelesai,
        tanggalSurat,
        skpd,
        kodeRekening,
        tahunAnggaran: tahunAnggaranCol || tanggalSurat.slice(0, 4) || '2026',
        noKuitansi: '',
        sudahTerimaDari: 'Pejabat Pelaksana Teknis Kegiatan',
        subKegiatan,
        kegiatan,
        keteranganLain: '-',
        penerimaKuitansiIndex: 0,
        pegawai: [pegawaiEntry],
        signature: { mode: 'none' },
        createdAt: createdAtIso,
        updatedAt: now,
      });
    }
  }

  const documents = Array.from(grouped.values());
  if (documents.length === 0) {
    throw new Error('Tidak ditemukan kolom data SPD yang valid pada file Excel.');
  }

  return { documents, rowCount: importedRowCount };
}
