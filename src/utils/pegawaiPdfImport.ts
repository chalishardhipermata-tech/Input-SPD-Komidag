import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import { PegawaiMaster } from '../types/spd';
import { deduplicatePegawaiDatabase, generateId } from './storage';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PositionedText {
  str: string;
  x: number;
  y: number;
}

interface TableRowItems {
  y: number;
  items: PositionedText[];
}

function groupItemsByRow(items: PositionedText[], yTolerance = 3.5): TableRowItems[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TableRowItems[] = [];

  for (const item of sorted) {
    const existing = rows.find((r) => Math.abs(r.y - item.y) <= yTolerance);
    if (existing) {
      existing.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }

  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
  }

  return rows;
}

function joinTokens(tokens: PositionedText[]): string {
  return tokens
    .map((t) => t.str)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function parsePegawaiFromPdfFile(file: File): Promise<PegawaiMaster[]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const extracted: PegawaiMaster[] = [];
  let totalTextItems = 0;

  let colBounds: {
    nipX: number;
    pangkatX: number;
    jabatanX: number;
    unitX?: number;
  } | null = null;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const items: PositionedText[] = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
      const transform = rawItem.transform as number[];
      items.push({
        str: rawItem.str.trim(),
        x: transform[4] ?? 0,
        y: transform[5] ?? 0,
      });
    }

    totalTextItems += items.length;
    const rows = groupItemsByRow(items);

    for (const row of rows) {
      const fullLine = joinTokens(row.items);
      const lowerLine = fullLine.toLowerCase();

      // Deteksi baris header tabel (Nama Pegawai | NIP | Pangkat/Golongan | Jabatan | Unit Kerja)
      if (
        lowerLine.includes('nama') &&
        (lowerLine.includes('nip') || lowerLine.includes('pangkat') || lowerLine.includes('jabatan'))
      ) {
        const nipTok = row.items.find((it) => it.str.toLowerCase().includes('nip'));
        const pangkatTok = row.items.find((it) => it.str.toLowerCase().includes('pangkat'));
        const jabatanTok = row.items.find((it) => it.str.toLowerCase().includes('jabatan'));
        const unitTok = row.items.find((it) => it.str.toLowerCase().includes('unit'));

        if (nipTok && pangkatTok && jabatanTok) {
          colBounds = {
            nipX: nipTok.x - 35,
            pangkatX: pangkatTok.x - 35,
            jabatanX: jabatanTok.x - 25,
            unitX: unitTok ? unitTok.x - 20 : undefined,
          };
        }
        continue;
      }

      // Cari token NIP (14-18 digit, dengan atau tanpa spasi)
      const nipItem = row.items.find((it) => /^\d{12,20}$/.test(it.str.replace(/\s+/g, '')));

      if (nipItem) {
        const nipClean = nipItem.str.trim();
        const nipLeft = colBounds ? Math.min(colBounds.nipX, nipItem.x - 2) : nipItem.x - 2;

        const namaTokens = row.items.filter((it) => it !== nipItem && it.x < nipLeft);
        const rightTokens = row.items.filter((it) => it !== nipItem && it.x >= nipItem.x);

        let pangkatTokens: PositionedText[] = [];
        let jabatanTokens: PositionedText[] = [];
        let unitTokens: PositionedText[] = [];

        if (colBounds) {
          pangkatTokens = rightTokens.filter(
            (it) => it.x >= colBounds!.pangkatX && it.x < colBounds!.jabatanX
          );
          jabatanTokens = rightTokens.filter((it) =>
            colBounds!.unitX
              ? it.x >= colBounds!.jabatanX && it.x < colBounds!.unitX
              : it.x >= colBounds!.jabatanX
          );
          if (colBounds.unitX) {
            unitTokens = rightTokens.filter((it) => it.x >= colBounds!.unitX!);
          }
        } else {
          // Fallback heuristik tanpa header
          pangkatTokens = rightTokens.slice(0, 1);
          jabatanTokens = rightTokens.slice(1);
        }

        const nama = joinTokens(namaTokens);
        if (nama) {
          extracted.push({
            id: generateId('ref'),
            nama,
            nip: nipClean,
            pangkatGol: joinTokens(pangkatTokens),
            jabatan: joinTokens(jabatanTokens),
            unitKerja: joinTokens(unitTokens),
          });
        }
      } else if (extracted.length > 0 && colBounds) {
        // Baris lanjutan dari sel yang terbungkus ke baris kedua (mis. "Kemetrologian")
        const last = extracted[extracted.length - 1];
        const contNama = joinTokens(row.items.filter((it) => it.x < colBounds!.nipX));
        const contPangkat = joinTokens(
          row.items.filter((it) => it.x >= colBounds!.pangkatX && it.x < colBounds!.jabatanX)
        );
        const contJabatan = joinTokens(
          row.items.filter((it) =>
            colBounds!.unitX
              ? it.x >= colBounds!.jabatanX && it.x < colBounds!.unitX
              : it.x >= colBounds!.jabatanX
          )
        );
        const contUnit = colBounds.unitX
          ? joinTokens(row.items.filter((it) => it.x >= colBounds!.unitX!))
          : '';

        if (contNama && !/^\d+$/.test(contNama)) {
          last.nama = `${last.nama} ${contNama}`.trim();
        }
        if (contPangkat) {
          last.pangkatGol = `${last.pangkatGol} ${contPangkat}`.trim();
        }
        if (contJabatan) {
          last.jabatan = `${last.jabatan} ${contJabatan}`.trim();
        }
        if (contUnit) {
          last.unitKerja = `${last.unitKerja || ''} ${contUnit}`.trim();
        }
      }
    }
  }

  if (totalTextItems === 0) {
    throw new Error(
      'File PDF ini berupa gambar/scan tanpa lapisan teks. Silakan gunakan PDF berbasis teks atau perbarui melalui file Excel (.xlsx/.csv).'
    );
  }

  const deduped = deduplicatePegawaiDatabase(extracted);
  if (deduped.length === 0) {
    throw new Error(
      'Tidak ditemukan baris data pegawai (Nama & NIP) yang valid di dalam file PDF.'
    );
  }

  return deduped;
}

export async function parsePegawaiFromExcelFile(file: File): Promise<PegawaiMaster[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) throw new Error('File Excel tidak memiliki sheet.');

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    workbook.Sheets[firstSheet],
    { defval: '', raw: false }
  );

  const pick = (row: Record<string, unknown>, keys: string[]) => {
    for (const k of keys) {
      if (row[k] !== undefined && String(row[k]).trim()) return String(row[k]).trim();
      const lower = k.toLowerCase();
      const found = Object.keys(row).find((rk) => rk.toLowerCase().trim() === lower);
      if (found && String(row[found]).trim()) return String(row[found]).trim();
    }
    return '';
  };

  const parsed: PegawaiMaster[] = rows
    .map((r) => ({
      id: generateId('ref'),
      nama: pick(r, ['Nama Pegawai', 'Nama', 'nama']),
      nip: pick(r, ['NIP', 'nip']),
      pangkatGol: pick(r, ['Pangkat/Golongan', 'Pangkat / Golongan', 'Pangkat', 'Golongan']),
      jabatan: pick(r, ['Jabatan', 'jabatan']),
      unitKerja: pick(r, ['Unit Kerja', 'unit_kerja', 'SKPD']),
    }))
    .filter((item) => item.nama);

  const deduped = deduplicatePegawaiDatabase(parsed);
  if (deduped.length === 0) {
    throw new Error('Tidak ditemukan kolom "Nama Pegawai" / "Nama" pada file Excel.');
  }
  return deduped;
}

export function exportPegawaiDbToExcel(list: PegawaiMaster[]): void {
  const rows = list.map((emp, idx) => ({
    No: idx + 1,
    'Nama Pegawai': emp.nama,
    NIP: emp.nip,
    'Pangkat/Golongan': emp.pangkatGol,
    Jabatan: emp.jabatan,
    'Unit Kerja': emp.unitKerja || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 32 },
    { wch: 24 },
    { wch: 28 },
    { wch: 44 },
    { wch: 36 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Database Pegawai');
  XLSX.writeFile(wb, `Database_Pegawai_Komidag_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
