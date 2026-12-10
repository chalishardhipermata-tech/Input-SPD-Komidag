import {
  KopSettings,
  Pegawai,
  PegawaiMaster,
  RincianBiayaPegawai,
  SpdDocument,
} from '../types/spd';
import { INITIAL_PEGAWAI_KOMIDAG } from '../data/pegawaiKomidag';
import { extractBirthDateFromNip } from './terbilang';

const LEGACY_STORAGE_KEYS = [
  'spd_trenggalek_documents_v1',
  'spd_trenggalek_settings_v1',
  'spd_trenggalek_initialized_v1',
  'spd_trenggalek_pegawai_db_v1',
  'spd_trenggalek_user_id_v1',
  'spd_trenggalek_user_name_v1',
];

export const DEFAULT_LOGO_PATH = '/assets/logo-trenggalek.png';
export const SPT_FOOTER_IMAGE_PATH = '/assets/aistudio/TTE_LEGAL_DINAS_616c5b42.png';

export function clearLegacyBrowserStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Abaikan jika akses storage dibatasi browser
  }
}

export function createEmptyBiaya(ketHari = ''): RincianBiayaPegawai {
  return {
    uangHarian: 0,
    ketUangHarian: ketHari,
    biayaTransportasi: 0,
    ketTransportasi: '',
    biayaPenginapan: 0,
    ketPenginapan: '',
    uangRepresentasi: 0,
    ketRepresentasi: '',
    biayaTaksi: 0,
    ketTaksi: '',
    lainLain: 0,
    ketLainLain: '',
    dibayarSemula: 0,
  };
}

export function getPegawaiBiayaTotal(biaya?: RincianBiayaPegawai): number {
  if (!biaya) return 0;
  return (
    (Number(biaya.uangHarian) || 0) +
    (Number(biaya.biayaTransportasi) || 0) +
    (Number(biaya.biayaPenginapan) || 0) +
    (Number(biaya.uangRepresentasi) || 0) +
    (Number(biaya.biayaTaksi) || 0) +
    (Number(biaya.lainLain) || 0)
  );
}

export function getDocumentTotalBiaya(doc: SpdDocument): number {
  return doc.pegawai.reduce((sum, emp) => sum + getPegawaiBiayaTotal(emp.biaya), 0);
}

export const DEFAULT_KOP_SETTINGS: KopSettings = {
  pemerintah: 'PEMERINTAH KABUPATEN TRENGGALEK',
  dinasBaris1: 'DINAS KOPERASI DAN USAHA MIKRO',
  dinasBaris2: 'DAN PERDAGANGAN',
  alamat: 'Jalan Raya Buluagung Nomor 8 Buluagung, Karangan, Trenggalek 66361,',
  teleponFaksimile: 'Telepon (0355) 791689, Faksimile - ,',
  teleponFaksimileSppd: 'Telepon (0355) 791689, Faksimile (0355) 793355,',
  lamanPosel: 'Laman - , Pos-el komidagtrenggalekkab@gmail.com',
  kota: 'Trenggalek',
  kepalaJudulBaris1: 'KEPALA DINAS KOPERASI DAN',
  kepalaJudulBaris2: 'USAHA MIKRO DAN PERDAGANGAN',
  kepalaJudulBaris3: 'KABUPATEN TRENGGALEK',
  namaPejabat: 'SANIRAN, S.Pd, M.Si',
  pangkatPejabat: 'Pembina Utama Muda',
  nipPejabat: 'NIP. 19690805 199803 1 012',
  ppkJabatan: 'Kepala Dinas',
  namaPpk: 'MISRAN, S,Sos',
  nipPpk: 'NIP. 19690108 199803 1 005',
  namaKpa: 'MISRAN, S,Sos',
  nipKpa: 'NIP. 19690801 199803 1 005',
  namaPptk: 'RENNY RATNAWATI S.Hut.',
  nipPptk: 'NIP. 198301052011012013',
  skpdDefault: 'Dinas Komidag Kabupaten Trenggalek',
  kodeRekeningDefault: '2.17.01.2.06.09.5.1.02.04.01.0001',
  subKegiatanDefault: 'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD',
  kegiatanDefault: 'Administrasi Umum Perangkat Daerah',
  logoUrl: DEFAULT_LOGO_PATH,
};

export const SAMPLE_SPD_DOCUMENT: SpdDocument = {
  id: 'spd-sample-4054-2026',
  nomorSurat: '000.1.2.3/ 4054 /406.021/2026',
  bidangPembuat: 'Sekretariat',
  lembarKe: '...............',
  kodeNo: '...............',
  dasar:
    'Surat dari Sekretariat Daerah Kabupaten Trenggalek Nomor : 000.7.2.2/613/406.027/2026 tanggal 16 Oktober 2026 Perihal Undangan Rapat Koordinasi Persiapan Penyusunan Ranwal RKPD Tahun 2028',
  jenisPerjalanan: 'Perjalanan dinas Luar daerah',
  dalamRangka:
    'menghadiri acara Undangan Rapat Koordinasi Persiapan Penyusunan Ranwal RKPD Tahun 2028',
  tujuan: 'Grand HAP Kintamani Hotel, Jl. Raya Telaga Sarangan, Kec. Plaosan, Kab. Magetan',
  tempatBerangkat: 'Diskomidag Kab. Trenggalek',
  tempatTujuanSingkat: 'Grand HAP Kintamani Hotel, Sarangan, Magetan',
  alatAngkutan: 'Bus',
  tanggalMulai: '2026-10-22',
  tanggalSelesai: '2026-10-23',
  tanggalSurat: '2026-10-20',
  skpd: 'Dinas Komidag Kabupaten Trenggalek',
  kodeRekening: '2.17.01.2.06.09.5.1.02.04.01.0001',
  tahunAnggaran: '2026',
  noKuitansi: '',
  sudahTerimaDari: 'Pejabat Pelaksana Teknis Kegiatan',
  subKegiatan: 'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD',
  kegiatan: 'Administrasi Umum Perangkat Daerah',
  keteranganLain: '-',
  penerimaKuitansiIndex: 0,
  pegawai: [
    {
      id: 'peg-sample-1',
      nama: 'IKA SETYOWATI STP',
      nip: '19840911 201101 2 007',
      pangkatGol: 'Penata Tingkat I',
      jabatan: 'Kasubbag. Keuangan Perencanaan dan Pelaporan',
      tingkatBiaya: 'III/d',
      tanggalLahir: '11 September 1984',
      biaya: createEmptyBiaya('2 (dua) hari'),
    },
    {
      id: 'peg-sample-2',
      nama: 'CHALISH ARDHI PERMATA',
      nip: '19930421 202521 1 015',
      pangkatGol: 'V',
      jabatan: 'Pengadministrasi Perkantoran',
      tingkatBiaya: 'V',
      tanggalLahir: '21 April 1993',
      biaya: createEmptyBiaya('2 (dua) hari'),
    },
  ],
  signature: {
    mode: 'none',
  },
  showSptFooterSignature: false,
  createdAt: '2026-10-20T08:00:00.000Z',
  updatedAt: '2026-10-20T08:00:00.000Z',
};

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyPegawai(): Pegawai {
  return {
    id: generateId('peg'),
    nama: '',
    nip: '',
    pangkatGol: '',
    jabatan: '',
    tingkatBiaya: '',
    tanggalLahir: '',
    biaya: createEmptyBiaya(),
  };
}

export function normalizePegawai(emp: Pegawai): Pegawai {
  return {
    ...emp,
    tingkatBiaya: emp.tingkatBiaya ?? emp.pangkatGol ?? '',
    tanggalLahir: emp.tanggalLahir || extractBirthDateFromNip(emp.nip),
    biaya: {
      ...createEmptyBiaya(),
      ...(emp.biaya || {}),
    },
  };
}

export function normalizeDocument(doc: SpdDocument, settings?: KopSettings): SpdDocument {
  const s = settings || DEFAULT_KOP_SETTINGS;
  return {
    ...doc,
    bidangPembuat: doc.bidangPembuat ?? '',
    lembarKe: doc.lembarKe ?? '...............',
    kodeNo: doc.kodeNo ?? '...............',
    tempatBerangkat: doc.tempatBerangkat ?? 'Diskomidag Kab. Trenggalek',
    tempatTujuanSingkat: doc.tempatTujuanSingkat ?? '',
    alatAngkutan: doc.alatAngkutan ?? 'Bus',
    skpd: doc.skpd ?? s.skpdDefault ?? 'Dinas Komidag Kabupaten Trenggalek',
    kodeRekening: doc.kodeRekening ?? s.kodeRekeningDefault ?? '2.17.01.2.06.09.5.1.02.04.01.0001',
    tahunAnggaran: doc.tahunAnggaran ?? (doc.tanggalSurat?.slice(0, 4) || '2026'),
    noKuitansi: doc.noKuitansi ?? '',
    sudahTerimaDari: doc.sudahTerimaDari ?? 'Pejabat Pelaksana Teknis Kegiatan',
    subKegiatan: doc.subKegiatan ?? s.subKegiatanDefault ?? 'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD',
    kegiatan: doc.kegiatan ?? s.kegiatanDefault ?? 'Administrasi Umum Perangkat Daerah',
    keteranganLain: doc.keteranganLain ?? '-',
    penerimaKuitansiIndex: doc.penerimaKuitansiIndex ?? 0,
    pegawai: (doc.pegawai || []).map(normalizePegawai),
    signature: doc.signature || { mode: 'none' },
    showSptFooterSignature: Boolean(doc.showSptFooterSignature),
  };
}

export function createEmptyDocument(settings?: KopSettings): SpdDocument {
  const s = settings || DEFAULT_KOP_SETTINGS;
  const today = new Date().toISOString().slice(0, 10);
  const year = today.slice(0, 4);
  return {
    id: generateId('spd'),
    nomorSurat: `000.1.2.3/      /406.021/${year}`,
    bidangPembuat: '',
    lembarKe: '...............',
    kodeNo: '...............',
    dasar: '',
    jenisPerjalanan: 'Perjalanan dinas Luar daerah',
    dalamRangka: '',
    tujuan: '',
    tempatBerangkat: 'Diskomidag Kab. Trenggalek',
    tempatTujuanSingkat: '',
    alatAngkutan: 'Bus',
    tanggalMulai: today,
    tanggalSelesai: today,
    tanggalSurat: today,
    skpd: s.skpdDefault || 'Dinas Komidag Kabupaten Trenggalek',
    kodeRekening: s.kodeRekeningDefault || '2.17.01.2.06.09.5.1.02.04.01.0001',
    tahunAnggaran: year,
    noKuitansi: '',
    sudahTerimaDari: 'Pejabat Pelaksana Teknis Kegiatan',
    subKegiatan: s.subKegiatanDefault || 'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD',
    kegiatan: s.kegiatanDefault || 'Administrasi Umum Perangkat Daerah',
    keteranganLain: '-',
    penerimaKuitansiIndex: 0,
    pegawai: [createEmptyPegawai()],
    signature: s.defaultSignature ? { ...s.defaultSignature } : { mode: 'none' },
    showSptFooterSignature: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function extractTingkatBiaya(pangkatGol: string): string {
  const clean = (pangkatGol || '').trim();
  if (!clean) return '';
  const slashIdx = clean.indexOf('/');
  if (slashIdx >= 0) {
    const gol = clean.slice(slashIdx + 1).trim();
    if (gol) return gol;
  }
  return clean;
}

export function deduplicatePegawaiDatabase(list: PegawaiMaster[]): PegawaiMaster[] {
  const seenNames = new Set<string>();
  const seenNips = new Set<string>();
  const result: PegawaiMaster[] = [];

  for (const item of list) {
    const nama = (item.nama || '').trim();
    if (!nama) continue;
    const nip = (item.nip || '').trim();
    const normName = nama.toLowerCase().replace(/\s+/g, ' ');
    const normNip = nip.replace(/\D/g, '');

    if (seenNames.has(normName)) continue;
    if (normNip && seenNips.has(normNip)) continue;

    seenNames.add(normName);
    if (normNip) seenNips.add(normNip);

    result.push({
      id: item.id || generateId('ref'),
      nama,
      nip,
      pangkatGol: (item.pangkatGol || '').trim(),
      jabatan: (item.jabatan || '').trim(),
      unitKerja: (item.unitKerja || '').trim(),
    });
  }

  return result;
}

export function getInitialPegawaiSeed(): PegawaiMaster[] {
  return deduplicatePegawaiDatabase(INITIAL_PEGAWAI_KOMIDAG);
}
