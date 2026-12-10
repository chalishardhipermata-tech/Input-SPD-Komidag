const SATUAN = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
];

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

function terbilangLower(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num === 0) return 'nol';
  if (num < 12) return SATUAN[num];
  if (num < 20) return `${terbilangLower(num - 10)} belas`;
  if (num < 100) {
    const puluhan = Math.floor(num / 10);
    const sisa = num % 10;
    return `${SATUAN[puluhan]} puluh${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  if (num < 200) {
    const sisa = num - 100;
    return `seratus${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  if (num < 1000) {
    const ratusan = Math.floor(num / 100);
    const sisa = num % 100;
    return `${SATUAN[ratusan]} ratus${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  if (num < 2000) {
    const sisa = num - 1000;
    return `seribu${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  if (num < 1000000) {
    const ribuan = Math.floor(num / 1000);
    const sisa = num % 1000;
    return `${terbilangLower(ribuan)} ribu${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  if (num < 1000000000) {
    const jutaan = Math.floor(num / 1000000);
    const sisa = num % 1000000;
    return `${terbilangLower(jutaan)} juta${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  if (num < 1000000000000) {
    const miliaran = Math.floor(num / 1000000000);
    const sisa = num % 1000000000;
    return `${terbilangLower(miliaran)} miliar${sisa ? ` ${terbilangLower(sisa)}` : ''}`;
  }
  return String(num);
}

export function toTitleCaseWords(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function terbilangAngkaLower(n: number): string {
  return terbilangLower(n);
}

export function terbilangRupiah(n: number): string {
  if (!n || n <= 0) return 'Nol Rupiah';
  return `${toTitleCaseWords(terbilangLower(n))} Rupiah`;
}

export function formatNominal(n: number | undefined): string {
  if (!n || n <= 0) return '-';
  return new Intl.NumberFormat('id-ID').format(Math.round(n));
}

export function extractBirthDateFromNip(nip: string): string {
  const digits = (nip || '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  if (year < 1940 || year > 2020 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  return `${day} ${BULAN_INDO[month - 1]} ${year}`;
}
