import QRCode from 'qrcode';
import { KopSettings, SpdDocument } from '../types/spd';
import { formatRentangTanggalIndo, formatTanggalIndo } from './dateFormat';

export function buildVerificationPayload(doc: SpdDocument, settings: KopSettings): string {
  const pegawaiList = doc.pegawai
    .map((p, idx) => `${idx + 1}. ${p.nama || '-'} (${p.nip || '-'})`)
    .join('; ');
  return [
    'DOKUMEN SURAT TUGAS RESMI',
    `Instansi: ${settings.pemerintah} - ${settings.dinasBaris1} ${settings.dinasBaris2}`,
    `Nomor: ${doc.nomorSurat}`,
    `Tanggal Surat: ${formatTanggalIndo(doc.tanggalSurat)}`,
    `Tujuan: ${doc.tujuan}`,
    `Pelaksanaan: ${formatRentangTanggalIndo(doc.tanggalMulai, doc.tanggalSelesai)}`,
    `Pegawai: ${pegawaiList}`,
    `Penandatangan: ${settings.namaPejabat} (${settings.nipPejabat})`,
  ].join('\n');
}

export async function generateSignatureQrDataUrl(
  doc: SpdDocument,
  settings: KopSettings
): Promise<string> {
  const payload = buildVerificationPayload(doc, settings);
  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
}
