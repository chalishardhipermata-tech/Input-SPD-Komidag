const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const BULAN_MAP: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agu: 8,
  agt: 8,
  september: 9,
  sep: 9,
  oktober: 10,
  okt: 10,
  november: 11,
  nov: 11,
  desember: 12,
  des: 12,
};

export function formatTanggalIndo(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIndex = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!year || monthIndex < 0 || monthIndex > 11 || !day) return isoDate;
  return `${day} ${BULAN_INDO[monthIndex]} ${year}`;
}

export function formatRentangTanggalIndo(mulai: string, selesai: string): string {
  if (!mulai && !selesai) return '-';
  if (!selesai || mulai === selesai) {
    return formatTanggalIndo(mulai || selesai);
  }
  return `${formatTanggalIndo(mulai)} s.d ${formatTanggalIndo(selesai)}`;
}

export function hitungLamaHari(mulai: string, selesai: string): number {
  if (!mulai) return 0;
  const start = new Date(`${mulai}T00:00:00`);
  const end = new Date(`${(selesai || mulai)}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  return diffDays > 0 ? diffDays : 1;
}

export function parseSingleIndoDateToIso(text: string): string {
  const cleaned = text.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  // "22 Oktober 2026"
  const indo = cleaned.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
  if (indo) {
    const month = BULAN_MAP[indo[2].toLowerCase()];
    if (month) {
      return `${indo[3]}-${String(month).padStart(2, '0')}-${indo[1].padStart(2, '0')}`;
    }
  }

  return '';
}

export function parseTanggalRangeToIso(text: string): { mulai: string; selesai: string } {
  const cleaned = (text || '').trim();
  if (!cleaned) {
    const today = new Date().toISOString().slice(0, 10);
    return { mulai: today, selesai: today };
  }

  const parts = cleaned.split(/\s*(?:s\.d\.?|s\/d|-|–)\s*/i);
  if (parts.length >= 2) {
    const mulai = parseSingleIndoDateToIso(parts[0]);
    const selesai = parseSingleIndoDateToIso(parts[1]);
    if (mulai && selesai) return { mulai, selesai };
  }

  const single = parseSingleIndoDateToIso(cleaned);
  if (single) return { mulai: single, selesai: single };

  const today = new Date().toISOString().slice(0, 10);
  return { mulai: today, selesai: today };
}

export function buildUntukSentence(params: {
  jenisPerjalanan: string;
  dalamRangka: string;
  tujuan: string;
  tanggalMulai: string;
  tanggalSelesai: string;
}): string {
  const jenis = (params.jenisPerjalanan || 'Perjalanan dinas Luar daerah').trim();
  const rangka = (params.dalamRangka || '').trim();
  const tujuan = (params.tujuan || '').trim();
  const rentang = formatRentangTanggalIndo(params.tanggalMulai, params.tanggalSelesai);

  const rangkaPart = rangka ? `dalam rangka ${rangka}` : '';
  const tujuanPart = tujuan ? `di ${tujuan}` : '';
  const tanggalPart = rentang !== '-' ? `Pada tanggal ${rentang}.` : '';

  return [jenis, rangkaPart, tujuanPart, tanggalPart].filter(Boolean).join(' ');
}
