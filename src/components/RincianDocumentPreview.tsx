import React from 'react';
import { KopSettings, Pegawai, SpdDocument } from '../types/spd';
import { formatTanggalIndo, hitungLamaHari } from '../utils/dateFormat';
import { createEmptyBiaya, getPegawaiBiayaTotal } from '../utils/storage';
import { formatNominal, terbilangAngkaLower, terbilangRupiah } from '../utils/terbilang';

interface RincianDocumentPreviewProps {
  document: SpdDocument;
  settings: KopSettings;
  pegawaiIndex?: number;
  scale?: number;
  className?: string;
}

export const RincianDocumentPreview: React.FC<RincianDocumentPreviewProps> = ({
  document: doc,
  settings,
  pegawaiIndex = 0,
  scale = 1,
  className = '',
}) => {
  const emp: Pegawai = doc.pegawai[pegawaiIndex] ||
    doc.pegawai[0] || {
      id: 'empty',
      nama: '-',
      nip: '-',
      pangkatGol: '-',
      jabatan: '-',
      biaya: createEmptyBiaya(),
    };

  const biaya = emp.biaya || createEmptyBiaya();
  const lamaHari = hitungLamaHari(doc.tanggalMulai, doc.tanggalSelesai);
  const defaultKetHari = `${lamaHari} (${terbilangAngkaLower(lamaHari)}) hari`;

  const totalBiaya = getPegawaiBiayaTotal(biaya);
  const dibayarSemula = Number(biaya.dibayarSemula) || 0;
  const sisaKurangLebih = totalBiaya - dibayarSemula;

  const items = [
    {
      no: '1.',
      label: 'Uang harian',
      nilai: Number(biaya.uangHarian) || 0,
      ket: biaya.ketUangHarian || defaultKetHari,
    },
    {
      no: '2.',
      label: 'Biaya transportasi',
      nilai: Number(biaya.biayaTransportasi) || 0,
      ket: biaya.ketTransportasi || '',
    },
    {
      no: '3.',
      label: 'Biaya penginapan',
      nilai: Number(biaya.biayaPenginapan) || 0,
      ket: biaya.ketPenginapan || '',
    },
    {
      no: '4.',
      label: 'Uang representasi',
      nilai: Number(biaya.uangRepresentasi) || 0,
      ket: biaya.ketRepresentasi || '',
    },
    {
      no: '5.',
      label: 'Biaya taxi',
      nilai: Number(biaya.biayaTaksi) || 0,
      ket: biaya.ketTaksi || '',
    },
    {
      no: '6.',
      label: 'Lain-Lain',
      nilai: Number(biaya.lainLain) || 0,
      ket: biaya.ketLainLain || '',
    },
  ];

  const sheetStyle: React.CSSProperties =
    scale !== 1
      ? {
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }
      : {};

  return (
    <div
      className={`print-container ${className}`}
      style={
        scale !== 1
          ? {
              width: `calc(210mm * ${scale})`,
              height: `calc(297mm * ${scale})`,
            }
          : undefined
      }
    >
      <div
        className="spd-a4-sheet shadow-sm border border-slate-200 print:border-0 print:shadow-none"
        style={sheetStyle}
      >
        <div className="text-center text-[11pt] font-normal text-black mt-[2mm]">
          RINCIAN BIAYA PERJALANAN DINAS
        </div>

        <div className="mt-[6mm] text-[10pt] leading-[1.4] text-black">
          <div className="flex">
            <div className="w-[40mm] shrink-0">Lampiran SPT Nomor</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div className="tabular-nums">{doc.nomorSurat || '-'}</div>
          </div>
          <div className="flex">
            <div className="w-[40mm] shrink-0">Tanggal</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div className="tabular-nums">{formatTanggalIndo(doc.tanggalSurat)}</div>
          </div>
        </div>

        {/* TABEL RINCIAN */}
        <table className="w-full border-collapse border-[1.5px] border-black mt-[4mm] text-[10pt] leading-[1.35] text-black">
          <thead>
            <tr>
              <th className="border border-black py-[1mm] px-[1.5mm] w-[10mm] font-bold text-center">
                NO
              </th>
              <th className="border border-black py-[1mm] px-[2mm] w-[54mm] font-bold text-center">
                PERINCIAN BIAYA
              </th>
              <th className="border border-black py-[1mm] px-[2mm] w-[42mm] font-bold text-center">
                JUMLAH
              </th>
              <th className="border border-black py-[1mm] px-[2mm] font-bold text-center">
                KETERANGAN
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border-x border-black px-[1.5mm] py-[1mm] align-top text-center">
                {items.map((it) => (
                  <div key={it.no}>{it.no}</div>
                ))}
              </td>
              <td className="border-x border-black px-[2mm] py-[1mm] align-top">
                {items.map((it) => (
                  <div key={it.no}>{it.label}</div>
                ))}
              </td>
              <td className="border-x border-black px-[2mm] py-[1mm] align-top tabular-nums">
                {items.map((it) => (
                  <div key={it.no} className="flex justify-between">
                    <span>Rp</span>
                    <span>{formatNominal(it.nilai)}</span>
                  </div>
                ))}
              </td>
              <td className="border-x border-black px-[2mm] py-[1mm] align-top">
                {items.map((it) => (
                  <div key={it.no}>{it.ket || '\u00A0'}</div>
                ))}
              </td>
            </tr>
            <tr className="border-t border-black font-bold">
              <td className="border border-black px-[1.5mm] py-[1mm]" />
              <td className="border border-black px-[2mm] py-[1mm]">JUMLAH</td>
              <td className="border border-black px-[2mm] py-[1mm] tabular-nums">
                <div className="flex justify-between">
                  <span>Rp</span>
                  <span>{formatNominal(totalBiaya)}</span>
                </div>
              </td>
              <td className="border border-black px-[2mm] py-[1mm]" />
            </tr>
            <tr className="border-t border-black">
              <td colSpan={4} className="border border-black px-[2mm] py-[1mm] italic">
                <span className="ml-[8mm]">Terbilang :</span>{' '}
                <span>{terbilangRupiah(totalBiaya)}</span>
              </td>
            </tr>
          </tbody>
        </table>

        {/* TANDA TERIMA PEMBAYARAN */}
        <div className="mt-[5mm] text-[10pt] leading-[1.38] text-black">
          <div className="text-right pr-[16mm] mb-[3mm]">{settings.kota},</div>

          <div className="grid grid-cols-2 gap-6">
            <div>
              <div>Telah dibayar sejumlah</div>
              <div className="flex justify-between w-[48mm] pl-[2mm] tabular-nums">
                <span>Rp</span>
                <span>{formatNominal(totalBiaya)}</span>
              </div>
              <div className="mt-[4mm]">Pejabat Pelaksana Teknis Kegiatan</div>
              <div className="h-[18mm]" />
              <div className="text-center w-[64mm]">
                <div className="font-bold underline underline-offset-2">
                  {(settings.namaPptk ?? 'RENNY RATNAWATI S.Hut.') || '\u00A0'}
                </div>
                <div className="tabular-nums">
                  {(settings.nipPptk ?? 'NIP. 198301052011012013') || '\u00A0'}
                </div>
              </div>
            </div>

            <div>
              <div>Telah menerima jumlah uang sebesar</div>
              <div className="flex justify-between w-[48mm] pl-[18mm] tabular-nums">
                <span>Rp</span>
                <span>{formatNominal(totalBiaya)}</span>
              </div>
              <div className="mt-[4mm] pl-[14mm]">Yang Menerima</div>
              <div className="h-[18mm]" />
              <div className="text-center w-[64mm]">
                <div className="font-bold underline underline-offset-2">
                  {emp.nama || '-'}
                </div>
                <div className="tabular-nums">NIP. {emp.nip || '-'}</div>
              </div>
            </div>
          </div>
        </div>

        {/* PERHITUNGAN SPPD RAMPUNG */}
        <div className="spd-ttd-block mt-[10mm] text-[10pt] leading-[1.4] text-black">
          <div className="text-center mb-[4mm]">PERHITUNGAN SPPD RAMPUNG</div>

          <div className="ml-[10mm] w-[96mm] space-y-[0.5mm] tabular-nums">
            <div className="flex justify-between">
              <span className="w-[54mm]">Ditetapkan Sejumlah</span>
              <span className="flex justify-between flex-1">
                <span>Rp</span>
                <span>{formatNominal(totalBiaya)}</span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="w-[54mm]">Yang telah dibayar semula</span>
              <span className="flex justify-between flex-1">
                <span>Rp</span>
                <span>{formatNominal(dibayarSemula)}</span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="w-[54mm]">Sisa kurang/lebih</span>
              <span className="flex justify-between flex-1">
                <span>Rp</span>
                <span>{formatNominal(sisaKurangLebih)}</span>
              </span>
            </div>
          </div>

          <div className="mt-[5mm] ml-[90mm] text-center w-[66mm]">
            <div>Kuasa Pengguna Anggaran</div>
            <div className="h-[18mm] my-[1mm]" />
            <div className="font-bold underline underline-offset-2">
              {(settings.namaKpa ?? 'MISRAN, S,Sos') || '\u00A0'}
            </div>
            <div className="tabular-nums">{(settings.nipKpa ?? 'NIP. 19690801 199803 1 005') || '\u00A0'}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
