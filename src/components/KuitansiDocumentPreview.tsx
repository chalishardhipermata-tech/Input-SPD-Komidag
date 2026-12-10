import React, { useEffect, useState } from 'react';
import { KopSettings, SpdDocument } from '../types/spd';
import { formatRentangTanggalIndo } from '../utils/dateFormat';
import { DEFAULT_LOGO_PATH, getDocumentTotalBiaya } from '../utils/storage';
import { formatNominal, terbilangRupiah } from '../utils/terbilang';

interface KuitansiDocumentPreviewProps {
  document: SpdDocument;
  settings: KopSettings;
  scale?: number;
  className?: string;
}

export const KuitansiDocumentPreview: React.FC<KuitansiDocumentPreviewProps> = ({
  document: doc,
  settings,
  scale = 1,
  className = '',
}) => {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [settings.logoUrl]);

  const sumByField = (
    field:
      | 'uangHarian'
      | 'biayaTransportasi'
      | 'biayaPenginapan'
      | 'uangRepresentasi'
      | 'biayaTaksi'
      | 'lainLain'
  ) => doc.pegawai.reduce((acc, emp) => acc + (Number(emp.biaya?.[field]) || 0), 0);

  const totalUangHarian = sumByField('uangHarian');
  const totalTransportasi = sumByField('biayaTransportasi');
  const totalPenginapan = sumByField('biayaPenginapan');
  const totalRepresentasi = sumByField('uangRepresentasi');
  const totalTaksi = sumByField('biayaTaksi');
  const totalLain = sumByField('lainLain');
  const totalKeseluruhan = getDocumentTotalBiaya(doc);

  const penerima =
    doc.pegawai[doc.penerimaKuitansiIndex ?? 0] ||
    doc.pegawai[0] || {
      id: 'empty',
      nama: '-',
      nip: '-',
      pangkatGol: '-',
      jabatan: '-',
    };

  const namaPegawaiSemua = doc.pegawai.map((p) => p.nama).filter(Boolean).join(' , ');
  const rentangTgl = formatRentangTanggalIndo(doc.tanggalMulai, doc.tanggalSelesai);

  const subKegiatan =
    doc.subKegiatan ||
    settings.subKegiatanDefault ||
    'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD';
  const kegiatan =
    doc.kegiatan || settings.kegiatanDefault || 'Administrasi Umum Perangkat Daerah';

  const pengeluaranText = `${(doc.jenisPerjalanan || 'Perjalanan dinas luar daerah').trim()} dalam rangka ${doc.dalamRangka || '-'}${doc.tujuan ? ` di ${doc.tujuan}` : ''}, tanggal ${rentangTgl} a.n ${namaPegawaiSemua || '-'} pada sub kegiatan ${subKegiatan} kegiatan ${kegiatan}.`;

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
              <div>{settings.teleponFaksimile}</div>
              <div>{settings.lamanPosel}</div>
            </div>
          </div>
        </div>

        {/* GARIS GANDA KOP SURAT */}
        <div className="spd-kop-divider" />

        {/* TAHUN ANGGARAN & NO KUITANSI */}
        <div className="text-[10pt] leading-[1.4] text-black mt-[2mm]">
          <div className="text-right tabular-nums">
            Tahun Anggaran : {doc.tahunAnggaran || doc.tanggalSurat?.slice(0, 4) || '2026'}
          </div>
          <div className="flex mt-[0.5mm]">
            <div className="w-[34mm] shrink-0">No. Kuitansi</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div className="tabular-nums">{doc.noKuitansi || ''}</div>
          </div>
        </div>

        {/* JUDUL */}
        <div className="text-center font-bold underline underline-offset-2 text-[11pt] text-black my-[5mm]">
          KUITANSI
        </div>

        {/* RINCIAN KUITANSI */}
        <div className="text-[10pt] leading-[1.42] text-black space-y-[0.8mm]">
          <div className="flex items-start">
            <div className="w-[36mm] shrink-0">Kode Rekening</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div className="tabular-nums">
              {doc.kodeRekening || settings.kodeRekeningDefault || '2.17.01.2.06.09.5.1.02.04.01.0001'}
            </div>
          </div>

          <div className="flex items-start">
            <div className="w-[36mm] shrink-0">Sudah Terima Dari</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div>{doc.sudahTerimaDari || 'Pejabat Pelaksana Teknis Kegiatan'}</div>
          </div>

          <div className="flex items-start font-bold">
            <div className="w-[36mm] shrink-0 font-normal">Sebesar</div>
            <div className="w-[4mm] shrink-0 font-normal">:</div>
            <div className="w-[44mm] flex justify-between tabular-nums">
              <span>Rp</span>
              <span>{formatNominal(totalKeseluruhan)}</span>
            </div>
          </div>

          <div className="flex items-start">
            <div className="w-[36mm] shrink-0">Terbilang</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div className="italic">{terbilangRupiah(totalKeseluruhan)}</div>
          </div>

          <div className="flex items-start">
            <div className="w-[36mm] shrink-0">Untuk Pengeluaran</div>
            <div className="w-[4mm] shrink-0">:</div>
            <div className="flex-1 text-justify">{pengeluaranText}</div>
          </div>
        </div>

        {/* SUB RINCIAN */}
        <div className="ml-[40mm] mt-[6mm] text-[10pt] leading-[1.42] text-black">
          <div>dengan rincian :</div>
          <div className="space-y-[0.4mm] mt-[0.5mm] tabular-nums">
            <div className="flex">
              <div className="w-[6mm] shrink-0">1.</div>
              <div className="w-[66mm] shrink-0">Uang harian</div>
              <div className="w-[4mm] shrink-0">:</div>
              <div className="w-[38mm] flex justify-between">
                <span>Rp</span>
                <span>{formatNominal(totalUangHarian)}</span>
              </div>
            </div>
            <div className="flex">
              <div className="w-[6mm] shrink-0">2.</div>
              <div className="w-[66mm] shrink-0">Biaya transportasi</div>
              <div className="w-[4mm] shrink-0">:</div>
              <div className="w-[38mm] flex justify-between">
                <span>Rp</span>
                <span>{formatNominal(totalTransportasi)}</span>
              </div>
            </div>
            <div className="flex">
              <div className="w-[6mm] shrink-0">3.</div>
              <div className="w-[66mm] shrink-0">Biaya penginapan</div>
              <div className="w-[4mm] shrink-0">:</div>
              <div className="w-[38mm] flex justify-between">
                <span>Rp</span>
                <span>{formatNominal(totalPenginapan)}</span>
              </div>
            </div>
            <div className="flex">
              <div className="w-[6mm] shrink-0">4.</div>
              <div className="w-[66mm] shrink-0">Uang representasi perjalanan dinas</div>
              <div className="w-[4mm] shrink-0">:</div>
              <div className="w-[38mm] flex justify-between">
                <span>Rp</span>
                <span>{formatNominal(totalRepresentasi)}</span>
              </div>
            </div>
            <div className="flex">
              <div className="w-[6mm] shrink-0">5.</div>
              <div className="w-[66mm] shrink-0">Biaya taksi</div>
              <div className="w-[4mm] shrink-0">:</div>
              <div className="w-[38mm] flex justify-between">
                <span>Rp</span>
                <span>{formatNominal(totalTaksi)}</span>
              </div>
            </div>
            {totalLain > 0 && (
              <div className="flex">
                <div className="w-[6mm] shrink-0">6.</div>
                <div className="w-[66mm] shrink-0">Lain-Lain</div>
                <div className="w-[4mm] shrink-0">:</div>
                <div className="w-[38mm] flex justify-between">
                  <span>Rp</span>
                  <span>{formatNominal(totalLain)}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* BLOK TANDA TANGAN 3 PEJABAT */}
        <div className="spd-ttd-block mt-[7mm] text-[10pt] leading-[1.35] text-black">
          {/* Penerima di kanan atas */}
          <div className="flex justify-end pr-[12mm]">
            <div className="text-center w-[64mm]">
              <div>{settings.kota},</div>
              <div className="mt-[2mm]">Penerima</div>
              <div className="h-[16mm]" />
              <div className="font-bold underline underline-offset-2">
                {penerima.nama || '-'}
              </div>
              <div className="tabular-nums">NIP. {penerima.nip || '-'}</div>
            </div>
          </div>

          {/* Mengetahui KPA & PPTK */}
          <div className="mt-[2mm]">Mengetahui :</div>
          <div className="grid grid-cols-2 gap-8 mt-[1mm]">
            <div className="text-center">
              <div>Kuasa Pengguna Anggaran</div>
              <div className="h-[17mm] my-[1mm]" />
              <div className="font-bold underline underline-offset-2">
                {(settings.namaKpa ?? 'MISRAN, S,Sos') || '\u00A0'}
              </div>
              <div className="tabular-nums">{(settings.nipKpa ?? 'NIP. 19690801 199803 1 005') || '\u00A0'}</div>
            </div>

            <div className="text-center">
              <div>Pejabat Pelaksana Teknis Kegiatan</div>
              <div className="h-[17mm]" />
              <div className="font-bold underline underline-offset-2">
                {(settings.namaPptk ?? 'RENNY RATNAWATI S.Hut.') || '\u00A0'}
              </div>
              <div className="tabular-nums">
                {(settings.nipPptk ?? 'NIP. 198301052011012013') || '\u00A0'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
