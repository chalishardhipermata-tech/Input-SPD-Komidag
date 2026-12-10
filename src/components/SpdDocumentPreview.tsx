import React, { useEffect, useState } from 'react';
import { KopSettings, SpdDocument } from '../types/spd';
import { buildUntukSentence, formatTanggalIndo } from '../utils/dateFormat';
import { DEFAULT_LOGO_PATH, SPT_FOOTER_IMAGE_PATH } from '../utils/storage';

interface SpdDocumentPreviewProps {
  document: SpdDocument;
  settings: KopSettings;
  scale?: number;
  className?: string;
}

export const SpdDocumentPreview: React.FC<SpdDocumentPreviewProps> = ({
  document: doc,
  settings,
  scale = 1,
  className = '',
}) => {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [settings.logoUrl]);

  const untukText = buildUntukSentence({
    jenisPerjalanan: doc.jenisPerjalanan,
    dalamRangka: doc.dalamRangka,
    tujuan: doc.tujuan,
    tanggalMulai: doc.tanggalMulai,
    tanggalSelesai: doc.tanggalSelesai,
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
        className="spd-a4-sheet flex flex-col shadow-sm border border-slate-200 print:border-0 print:shadow-none"
        style={sheetStyle}
      >
        <div className="flex-1">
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

        {/* JUDUL SURAT */}
        <div className="text-center text-black mt-[3.5mm]">
          <div className="text-[11pt] font-bold leading-[1.3] tracking-[0.01em]">
            SURAT TUGAS
          </div>
          <div className="text-[11pt] font-normal leading-[1.3]">
            NOMOR : {doc.nomorSurat || '000.1.2.3/      /406.021/2026'}
          </div>
        </div>

        {/* ISI SURAT */}
        <div className="mt-[6.5mm] text-[10.5pt] leading-[1.38] text-black">
          {/* DASAR */}
          <div className="flex items-start">
            <div className="w-[17mm] shrink-0">Dasar</div>
            <div className="w-[4.5mm] shrink-0">:</div>
            <div className="flex-1 text-justify break-words">
              {doc.dasar?.trim() || '-'}
            </div>
          </div>

          {/* MEMERINTAHKAN */}
          <div className="text-center font-bold text-[11pt] my-[6mm] tracking-[0.02em]">
            MEMERINTAHKAN
          </div>

          {/* KEPADA */}
          <div className="flex items-start">
            <div className="w-[17mm] shrink-0">Kepada</div>
            <div className="w-[4.5mm] shrink-0">:</div>
            <div className="flex-1">
              {doc.pegawai.map((emp, idx) => (
                <div
                  key={emp.id || idx}
                  className={`spd-employee-block flex items-start ${
                    idx < doc.pegawai.length - 1 ? 'mb-[4.2mm]' : ''
                  }`}
                >
                  <div className="w-[6mm] shrink-0 tabular-nums">{idx + 1}</div>
                  <div className="flex-1">
                    <div className="flex items-start">
                      <div className="w-[27mm] shrink-0">Nama</div>
                      <div className="w-[3.5mm] shrink-0">:</div>
                      <div className="flex-1 break-words">{emp.nama || '-'}</div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-[27mm] shrink-0">NIP.</div>
                      <div className="w-[3.5mm] shrink-0">:</div>
                      <div className="flex-1 tabular-nums break-words">{emp.nip || '-'}</div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-[27mm] shrink-0">Pangkat / Gol</div>
                      <div className="w-[3.5mm] shrink-0">:</div>
                      <div className="flex-1 break-words">{emp.pangkatGol || '-'}</div>
                    </div>
                    <div className="flex items-start">
                      <div className="w-[27mm] shrink-0">Jabatan</div>
                      <div className="w-[3.5mm] shrink-0">:</div>
                      <div className="flex-1 break-words">{emp.jabatan || '-'}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* UNTUK */}
          <div className="flex items-start mt-[5mm]">
            <div className="w-[17mm] shrink-0">Untuk</div>
            <div className="w-[4.5mm] shrink-0">:</div>
            <div className="flex-1 text-justify break-words">
              {untukText || '-'}
            </div>
          </div>
        </div>

        {/* BLOK TANDA TANGAN */}
        <div className="spd-ttd-block mt-[9mm] ml-[84mm] text-[10.5pt] leading-[1.35] text-black">
          <div className="pl-[6mm] mb-[6mm]">
            {settings.kota}, {formatTanggalIndo(doc.tanggalSurat)}
          </div>

          <div>
            <div>{settings.kepalaJudulBaris1}</div>
            {settings.kepalaJudulBaris2 && <div>{settings.kepalaJudulBaris2}</div>}
            {settings.kepalaJudulBaris3 && <div>{settings.kepalaJudulBaris3}</div>}
          </div>

          <div className="h-[24mm] flex items-center my-[1mm]">
            {doc.signature?.mode === 'image' && doc.signature.imageDataUrl && (
              <img
                src={doc.signature.imageDataUrl}
                alt="Tanda Tangan Digital"
                className="max-h-[22mm] max-w-[56mm] object-contain"
              />
            )}
            {doc.signature?.mode === 'qr' && (
              <div className="text-[10.5pt] leading-[1.35] text-black">
                {'${ttd_pengirim}'}
              </div>
            )}
          </div>

          <div className="font-bold underline underline-offset-2">
            {settings.namaPejabat}
          </div>
          <div>{settings.pangkatPejabat}</div>
          <div className="tabular-nums">{settings.nipPejabat}</div>
        </div>
        </div>

        {doc.showSptFooterSignature && (
          <div className="mt-auto pt-[5mm] w-full break-inside-avoid">
            <img
              src={SPT_FOOTER_IMAGE_PATH}
              alt="Catatan Tanda Tangan Elektronik BSrE"
              className="w-full h-auto block"
            />
          </div>
        )}
      </div>
    </div>
  );
};
