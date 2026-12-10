import React, { useEffect, useState } from 'react';
import { KopSettings, Pegawai, SpdDocument } from '../types/spd';
import { formatTanggalIndo, hitungLamaHari } from '../utils/dateFormat';
import { DEFAULT_LOGO_PATH } from '../utils/storage';
import { extractBirthDateFromNip, terbilangAngkaLower } from '../utils/terbilang';

interface SppdDocumentPreviewProps {
  document: SpdDocument;
  settings: KopSettings;
  pegawaiIndex?: number;
  scale?: number;
  className?: string;
}

export const SppdDocumentPreview: React.FC<SppdDocumentPreviewProps> = ({
  document: doc,
  settings,
  pegawaiIndex = 0,
  scale = 1,
  className = '',
}) => {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [settings.logoUrl]);

  const emp: Pegawai = doc.pegawai[0] || {
    id: 'empty',
    nama: '-',
    nip: '-',
    pangkatGol: '-',
    jabatan: '-',
    tingkatBiaya: '-',
    tanggalLahir: '-',
  };

  const lamaHari = hitungLamaHari(doc.tanggalMulai, doc.tanggalSelesai);
  const lamaTerbilang = terbilangAngkaLower(lamaHari);

  // Kolom 8 Pengikut: otomatis dari personel urutan kedua dan seterusnya pada SPT
  const followers = doc.pegawai.slice(1);
  const pengikutRowCount = Math.max(5, followers.length);
  const pengikutRows = Array.from({ length: pengikutRowCount }, (_, idx) => {
    const follower = followers[idx];
    if (follower) {
      return {
        no: idx + 1,
        nama: follower.nama || '-',
        tanggalLahir:
          follower.tanggalLahir || extractBirthDateFromNip(follower.nip) || '-',
        keterangan: follower.jabatan || '-',
      };
    }
    return {
      no: idx + 1,
      nama: '-',
      tanggalLahir: '-',
      keterangan: '-',
    };
  });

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
        {/* KOP SURAT */}
        <div className="flex items-start gap-[4mm]">
          <div className="w-[23mm] shrink-0 flex items-center justify-center pt-[0.5mm]">
            {!logoError ? (
              <img
                src={settings.logoUrl || DEFAULT_LOGO_PATH}
                alt="Logo Pemerintah Kabupaten Trenggalek"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-[21.5mm] h-[26.8mm] object-contain"
              />
            ) : (
              <div className="w-[21.5mm] h-[26.8mm] border border-black/30 flex items-center justify-center text-[7pt] text-center p-1">
                Logo Pemkab
              </div>
            )}
          </div>

          <div className="flex-1 text-center text-black pt-[0.5mm]">
            <div className="text-[11.5pt] leading-[1.22] font-normal tracking-[0.01em]">
              {settings.pemerintah}
            </div>
            <div className="text-[14pt] leading-[1.18] font-bold uppercase">
              {settings.dinasBaris1}
            </div>
            {settings.dinasBaris2 && (
              <div className="text-[14pt] leading-[1.18] font-bold uppercase">
                {settings.dinasBaris2}
              </div>
            )}
            <div className="text-[9.5pt] leading-[1.34] mt-[1.2mm]">
              <div>{settings.alamat}</div>
              <div>{settings.teleponFaksimileSppd || settings.teleponFaksimile}</div>
              <div>{settings.lamanPosel}</div>
            </div>
          </div>
        </div>

        {/* GARIS GANDA KOP SURAT */}
        <div className="spd-kop-divider" />

        {/* NOMOR LEMBAR KANAN ATAS */}
        <div className="flex justify-end text-[9.5pt] leading-[1.35] text-black mt-[2mm]">
          <table className="w-[82mm]">
            <tbody>
              <tr>
                <td className="w-[22mm]">Lembar ke</td>
                <td className="w-[4mm]">:</td>
                <td>{doc.lembarKe || '...............'}</td>
              </tr>
              <tr>
                <td>Kode No.</td>
                <td>:</td>
                <td>{doc.kodeNo || '...............'}</td>
              </tr>
              <tr>
                <td>Nomor</td>
                <td>:</td>
                <td className="tabular-nums">{doc.nomorSurat || '-'}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* JUDUL SURAT */}
        <div className="text-center text-black font-bold underline underline-offset-2 text-[11pt] mt-[4mm] mb-[4mm]">
          SURAT PERJALANAN DINAS (SPD)
        </div>

        {/* TABEL SPD 10 BARIS */}
        <table className="w-full border-collapse border border-black text-[9.5pt] leading-[1.3] text-black">
          <tbody>
            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] w-[7mm] align-top">1.</td>
              <td className="border border-black px-[2mm] py-[1mm] w-[62mm] align-top">
                Pejabat Pembuat Komitmen
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top" colSpan={2}>
                {settings.ppkJabatan || 'Kepala Dinas'}
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">2.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                Nama / NIP Pegawai yang melaksanakan perjalanan dinas
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top tabular-nums" colSpan={2}>
                {emp.nama || '-'} / {emp.nip || '-'}
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">3.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                <div>a. Pangkat dan Golongan</div>
                <div>b. Jabatan/Instansi</div>
                <div>c. Tingkat Biaya Pejalanan Dinas</div>
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top" colSpan={2}>
                <div>a. {emp.pangkatGol || '-'}</div>
                <div>b. {emp.jabatan || '-'}</div>
                <div>c. {emp.tingkatBiaya || emp.pangkatGol || '-'}</div>
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">4.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                Maksud Perjalanan Dinas
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top text-justify" colSpan={2}>
                {doc.dalamRangka}
                {doc.tujuan ? ` di ${doc.tujuan}` : ''}
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">5.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                Alat angkutan yang dipergunakan
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top" colSpan={2}>
                {doc.alatAngkutan || 'Bus'}
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">6.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                <div>a. Tempat berangkat</div>
                <div>b. Tempat tujuan</div>
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top" colSpan={2}>
                <div>a. {doc.tempatBerangkat || 'Diskomidag Kab. Trenggalek'}</div>
                <div>b. {doc.tempatTujuanSingkat || doc.tujuan || '-'}</div>
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">7.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                <div>a. Lamanya Perjalanan Dinas</div>
                <div>b. Tanggal berangkat</div>
                <div>c. Tanggal harus kembali</div>
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top tabular-nums" colSpan={2}>
                <div>
                  a. {lamaHari} ({lamaTerbilang}) hari
                </div>
                <div>b. {formatTanggalIndo(doc.tanggalMulai)}</div>
                <div>c. {formatTanggalIndo(doc.tanggalSelesai)}</div>
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">8.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                <div>Pengikut : Nama</div>
                {pengikutRows.map((row) => (
                  <div key={row.no} className="truncate max-w-[58mm]">
                    {row.no}. {row.nama}
                  </div>
                ))}
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top w-[30mm]">
                <div className="text-center">Tanggal Lahir</div>
                {pengikutRows.map((row) => (
                  <div key={row.no} className="text-center tabular-nums">
                    {row.tanggalLahir}
                  </div>
                ))}
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                <div className="text-center">Keterangan</div>
                {pengikutRows.map((row) => (
                  <div key={row.no} className="truncate max-w-[66mm]">
                    {row.keterangan}
                  </div>
                ))}
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">9.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                <div>Pembebanan Anggaran</div>
                <div>a. SKPD</div>
                <div>b. Kode Rekening</div>
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top" colSpan={2}>
                <div>&nbsp;</div>
                <div>a. {doc.skpd || settings.skpdDefault || 'Dinas Komidag Kabupaten Trenggalek'}</div>
                <div className="tabular-nums">
                  b. {doc.kodeRekening || settings.kodeRekeningDefault || '2.17.01.2.06.09.5.1.02.04.01.0001'}
                </div>
              </td>
            </tr>

            <tr>
              <td className="border border-black px-[1.5mm] py-[1mm] align-top">10.</td>
              <td className="border border-black px-[2mm] py-[1mm] align-top">
                Keterangan lain-lain
              </td>
              <td className="border border-black px-[2mm] py-[1mm] align-top" colSpan={2}>
                {doc.keteranganLain || '-'}
              </td>
            </tr>
          </tbody>
        </table>

        {/* TANDA TANGAN PPK */}
        <div className="spd-ttd-block mt-[6mm] ml-[76mm] text-[9.5pt] leading-[1.35] text-black">
          <div>Dikeluarkan di {settings.kota}</div>
          <div>Tanggal : {formatTanggalIndo(doc.tanggalSurat)}</div>
          <div className="mt-[4mm] text-center w-[62mm] ml-[12mm]">
            <div>Pejabat Pembuat Komitmen</div>
            <div className="h-[18mm] my-[1mm]" />
            <div className="font-bold underline underline-offset-2">
              {(settings.namaPpk ?? 'MISRAN, S,Sos') || '\u00A0'}
            </div>
            <div className="tabular-nums">{(settings.nipPpk ?? 'NIP. 19690108 199803 1 005') || '\u00A0'}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
