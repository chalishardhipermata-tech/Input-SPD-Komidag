import { jsPDF } from 'jspdf';
import { DocumentType, KopSettings, Pegawai, SpdDocument } from '../types/spd';
import {
  buildUntukSentence,
  formatTanggalIndo,
  hitungLamaHari,
} from './dateFormat';
import {
  SPT_FOOTER_IMAGE_PATH,
  createEmptyBiaya,
  getDocumentTotalBiaya,
  getPegawaiBiayaTotal,
} from './storage';
import {
  extractBirthDateFromNip,
  formatNominal,
  terbilangAngkaLower,
  terbilangRupiah,
} from './terbilang';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawKopSurat(
  pdf: jsPDF,
  settings: KopSettings,
  logoDataUrl: string | null,
  useSppdPhone = false
): number {
  const pageWidth = 210;
  const marginLeft = 19;
  const marginRight = 19;
  const contentWidth = pageWidth - marginLeft - marginRight;

  if (logoDataUrl) {
    pdf.addImage(logoDataUrl, 'PNG', marginLeft + 1, 12.5, 22, 27.3);
  }

  const textCenterX = marginLeft + 26 + (contentWidth - 26) / 2;

  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11.5);
  pdf.text(settings.pemerintah, textCenterX, 16.5, { align: 'center' });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(settings.dinasBaris1, textCenterX, 22, { align: 'center' });
  if (settings.dinasBaris2) {
    pdf.text(settings.dinasBaris2, textCenterX, 27.5, { align: 'center' });
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  const addrY = settings.dinasBaris2 ? 32.5 : 27.5;
  pdf.text(settings.alamat, textCenterX, addrY, { align: 'center' });
  pdf.text(
    useSppdPhone
      ? settings.teleponFaksimileSppd || settings.teleponFaksimile
      : settings.teleponFaksimile,
    textCenterX,
    addrY + 4.3,
    { align: 'center' }
  );
  pdf.text(settings.lamanPosel, textCenterX, addrY + 8.6, { align: 'center' });

  const ruleY = addrY + 11.2;
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.35);
  pdf.line(marginLeft, ruleY, pageWidth - marginRight, ruleY);
  pdf.setLineWidth(1.0);
  pdf.line(marginLeft, ruleY + 1.0, pageWidth - marginRight, ruleY + 1.0);

  return ruleY + 8.5;
}

function drawSignatureContent(
  pdf: jsPDF,
  docData: SpdDocument,
  x: number,
  y: number,
  centeredWidth = 0
): number {
  if (docData.signature?.mode === 'image' && docData.signature.imageDataUrl) {
    try {
      const imgX = centeredWidth > 0 ? x + (centeredWidth - 42) / 2 : x + 4;
      pdf.addImage(docData.signature.imageDataUrl, 'PNG', imgX, y + 1, 42, 18);
    } catch {
      // ignore invalid image
    }
    return y + 21;
  }
  if (docData.signature?.mode === 'qr') {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    if (centeredWidth > 0) {
      pdf.text('${ttd_pengirim}', x + centeredWidth / 2, y + 11, { align: 'center' });
    } else {
      pdf.text('${ttd_pengirim}', x, y + 11);
    }
    return y + 21;
  }
  return y + 21;
}

function drawSptPage(
  pdf: jsPDF,
  docData: SpdDocument,
  settings: KopSettings,
  logoDataUrl: string | null,
  sptFooterDataUrl: string | null
) {
  const pageWidth = 210;
  const pageHeight = 297;
  const marginLeft = 19;
  const marginRight = 19;

  let y = drawKopSurat(pdf, settings, logoDataUrl, false);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.text('SURAT TUGAS', pageWidth / 2, y, { align: 'center' });
  y += 5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  pdf.text(`NOMOR : ${docData.nomorSurat}`, pageWidth / 2, y, { align: 'center' });
  y += 9;

  const labelX = marginLeft;
  const colonX = marginLeft + 17;
  const bodyX = marginLeft + 21;
  const bodyWidth = pageWidth - marginRight - bodyX;
  const lineH = 4.9;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      pdf.addPage();
      y = 20;
    }
  };

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.5);
  pdf.text('Dasar', labelX, y);
  pdf.text(':', colonX, y);
  const dasarText = docData.dasar?.trim() || '-';
  const dasarLines = pdf.splitTextToSize(dasarText, bodyWidth);
  pdf.text(dasarLines, bodyX, y);
  y += Math.max(dasarLines.length, 1) * lineH + 6;

  ensureSpace(14);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('MEMERINTAHKAN', pageWidth / 2, y, { align: 'center' });
  y += 9;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.5);
  pdf.text('Kepada', labelX, y);
  pdf.text(':', colonX, y);

  const numX = bodyX;
  const fieldLabelX = bodyX + 6;
  const fieldColonX = bodyX + 33;
  const fieldValX = bodyX + 37;
  const fieldValWidth = pageWidth - marginRight - fieldValX;

  docData.pegawai.forEach((emp, idx) => {
    const namaLines = pdf.splitTextToSize(emp.nama || '-', fieldValWidth);
    const nipLines = pdf.splitTextToSize(emp.nip || '-', fieldValWidth);
    const pangkatLines = pdf.splitTextToSize(emp.pangkatGol || '-', fieldValWidth);
    const jabLines = pdf.splitTextToSize(emp.jabatan || '-', fieldValWidth);
    const needed =
      (namaLines.length + nipLines.length + pangkatLines.length + jabLines.length) * lineH + 6;

    ensureSpace(needed);

    pdf.text(`${idx + 1}`, numX, y);
    pdf.text('Nama', fieldLabelX, y);
    pdf.text(':', fieldColonX, y);
    pdf.text(namaLines, fieldValX, y);
    y += namaLines.length * lineH;

    pdf.text('NIP.', fieldLabelX, y);
    pdf.text(':', fieldColonX, y);
    pdf.text(nipLines, fieldValX, y);
    y += nipLines.length * lineH;

    pdf.text('Pangkat / Gol', fieldLabelX, y);
    pdf.text(':', fieldColonX, y);
    pdf.text(pangkatLines, fieldValX, y);
    y += pangkatLines.length * lineH;

    pdf.text('Jabatan', fieldLabelX, y);
    pdf.text(':', fieldColonX, y);
    pdf.text(jabLines, fieldValX, y);
    y += jabLines.length * lineH + 4.5;
  });

  y += 2;

  const untukText = buildUntukSentence({
    jenisPerjalanan: docData.jenisPerjalanan,
    dalamRangka: docData.dalamRangka,
    tujuan: docData.tujuan,
    tanggalMulai: docData.tanggalMulai,
    tanggalSelesai: docData.tanggalSelesai,
  });
  const untukLines = pdf.splitTextToSize(untukText || '-', bodyWidth);
  ensureSpace(untukLines.length * lineH + 10);

  pdf.text('Untuk', labelX, y);
  pdf.text(':', colonX, y);
  pdf.text(untukLines, bodyX, y);
  y += untukLines.length * lineH + 8;

  ensureSpace(58);
  const signLeftX = 104;
  pdf.text(`${settings.kota}, ${formatTanggalIndo(docData.tanggalSurat)}`, signLeftX + 5, y);
  y += 8.5;

  pdf.text(settings.kepalaJudulBaris1, signLeftX, y);
  y += 4.8;
  if (settings.kepalaJudulBaris2) {
    pdf.text(settings.kepalaJudulBaris2, signLeftX, y);
    y += 4.8;
  }
  if (settings.kepalaJudulBaris3) {
    pdf.text(settings.kepalaJudulBaris3, signLeftX, y);
    y += 4.8;
  }

  y = drawSignatureContent(pdf, docData, signLeftX, y);

  pdf.setFont('helvetica', 'bold');
  pdf.text(settings.namaPejabat, signLeftX, y);
  const nameWidth = pdf.getTextWidth(settings.namaPejabat);
  pdf.setLineWidth(0.35);
  pdf.line(signLeftX, y + 0.8, signLeftX + nameWidth, y + 0.8);
  y += 4.8;

  pdf.setFont('helvetica', 'normal');
  pdf.text(settings.pangkatPejabat, signLeftX, y);
  y += 4.8;
  pdf.text(settings.nipPejabat, signLeftX, y);

  if (docData.showSptFooterSignature && sptFooterDataUrl) {
    const footerW = pageWidth - marginLeft - marginRight;
    let footerH = 19.9;
    try {
      const props = pdf.getImageProperties(sptFooterDataUrl);
      if (props.width > 0 && props.height > 0) {
        footerH = footerW * (props.height / props.width);
      }
    } catch {
      // fallback default ratio
    }
    const footerBottomMargin = 14;
    const minGapBelowSignature = 6;
    let footerY = pageHeight - footerBottomMargin - footerH;
    if (y + minGapBelowSignature > footerY) {
      pdf.addPage();
      footerY = pageHeight - footerBottomMargin - footerH;
    }
    try {
      pdf.addImage(sptFooterDataUrl, 'PNG', marginLeft, footerY, footerW, footerH);
    } catch {
      // ignore invalid footer image
    }
  }
}

function drawSppdPage(
  pdf: jsPDF,
  docData: SpdDocument,
  settings: KopSettings,
  logoDataUrl: string | null,
  emp: Pegawai
) {
  const pageWidth = 210;
  const marginLeft = 19;
  const marginRight = 19;
  const tableWidth = pageWidth - marginLeft - marginRight; // 172mm

  let y = drawKopSurat(pdf, settings, logoDataUrl, true) - 2;

  // Sub-header kanan
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  const metaX = 108;
  pdf.text('Lembar ke', metaX, y);
  pdf.text(':', metaX + 22, y);
  pdf.text(docData.lembarKe || '...............', metaX + 26, y);
  y += 4.5;
  pdf.text('Kode No.', metaX, y);
  pdf.text(':', metaX + 22, y);
  pdf.text(docData.kodeNo || '...............', metaX + 26, y);
  y += 4.5;
  pdf.text('Nomor', metaX, y);
  pdf.text(':', metaX + 22, y);
  pdf.text(docData.nomorSurat || '-', metaX + 26, y);
  y += 8;

  // Title
  const title = 'SURAT PERJALANAN DINAS (SPD)';
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(title, pageWidth / 2, y, { align: 'center' });
  const titleW = pdf.getTextWidth(title);
  pdf.setLineWidth(0.35);
  pdf.line(pageWidth / 2 - titleW / 2, y + 0.8, pageWidth / 2 + titleW / 2, y + 0.8);
  y += 5;

  const col1W = 7;
  const col2W = 63;
  const col3W = tableWidth - col1W - col2W; // 102
  const x1 = marginLeft;
  const x2 = x1 + col1W;
  const x3 = x2 + col2W;
  const lineH = 4.2;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setLineWidth(0.25);

  const drawRow = (no: string, leftLines: string[], rightLines: string[]) => {
    const wrappedLeft = leftLines.flatMap((l) => pdf.splitTextToSize(l, col2W - 4));
    const wrappedRight = rightLines.flatMap((l) => pdf.splitTextToSize(l, col3W - 4));
    const rows = Math.max(wrappedLeft.length, wrappedRight.length, 1);
    const rowH = rows * lineH + 2.6;

    pdf.rect(x1, y, col1W, rowH);
    pdf.rect(x2, y, col2W, rowH);
    pdf.rect(x3, y, col3W, rowH);

    if (no) pdf.text(no, x1 + 1.5, y + 4);
    pdf.text(wrappedLeft, x2 + 2, y + 4);
    pdf.text(wrappedRight, x3 + 2, y + 4);
    y += rowH;
  };

  drawRow('1.', ['Pejabat Pembuat Komitmen'], [settings.ppkJabatan || 'Kepala Dinas']);
  drawRow(
    '2.',
    ['Nama / NIP Pegawai yang melaksanakan perjalanan dinas'],
    [`${emp.nama || '-'} / ${emp.nip || '-'}`]
  );
  drawRow(
    '3.',
    ['a. Pangkat dan Golongan', 'b. Jabatan/Instansi', 'c. Tingkat Biaya Pejalanan Dinas'],
    [
      `a. ${emp.pangkatGol || '-'}`,
      `b. ${emp.jabatan || '-'}`,
      `c. ${emp.tingkatBiaya || emp.pangkatGol || '-'}`,
    ]
  );
  drawRow(
    '4.',
    ['Maksud Perjalanan Dinas'],
    [`${docData.dalamRangka || '-'}${docData.tujuan ? ` di ${docData.tujuan}` : ''}`]
  );
  drawRow('5.', ['Alat angkutan yang dipergunakan'], [docData.alatAngkutan || 'Bus']);
  drawRow(
    '6.',
    ['a. Tempat berangkat', 'b. Tempat tujuan'],
    [
      `a. ${docData.tempatBerangkat || 'Diskomidag Kab. Trenggalek'}`,
      `b. ${docData.tempatTujuanSingkat || docData.tujuan || '-'}`,
    ]
  );

  const lamaHari = hitungLamaHari(docData.tanggalMulai, docData.tanggalSelesai);
  drawRow(
    '7.',
    ['a. Lamanya Perjalanan Dinas', 'b. Tanggal berangkat', 'c. Tanggal harus kembali'],
    [
      `a. ${lamaHari} (${terbilangAngkaLower(lamaHari)}) hari`,
      `b. ${formatTanggalIndo(docData.tanggalMulai)}`,
      `c. ${formatTanggalIndo(docData.tanggalSelesai)}`,
    ]
  );

  // Row 8: Pengikut diisi otomatis dari personel urutan ke-2 dst pada SPT
  const followers = docData.pegawai.slice(1);
  const followerRowCount = Math.max(5, followers.length);
  const subCol3a = 30;
  const subCol3b = col3W - subCol3a;
  const r8H = (followerRowCount + 1) * lineH + 2.6;
  pdf.rect(x1, y, col1W, r8H);
  pdf.rect(x2, y, col2W, r8H);
  pdf.rect(x3, y, subCol3a, r8H);
  pdf.rect(x3 + subCol3a, y, subCol3b, r8H);
  pdf.text('8.', x1 + 1.5, y + 4);
  pdf.text('Pengikut : Nama', x2 + 2, y + 4);
  pdf.text('Tanggal Lahir', x3 + subCol3a / 2, y + 4, { align: 'center' });
  pdf.text('Keterangan', x3 + subCol3a + subCol3b / 2, y + 4, { align: 'center' });

  for (let i = 0; i < followerRowCount; i++) {
    const ry = y + 4 + (i + 1) * lineH;
    const f = followers[i];
    if (f) {
      const fBirth = f.tanggalLahir || extractBirthDateFromNip(f.nip) || '-';
      pdf.text(`${i + 1}. ${(f.nama || '-').slice(0, 32)}`, x2 + 2, ry);
      pdf.text(fBirth, x3 + subCol3a / 2, ry, { align: 'center' });
      pdf.text((f.jabatan || '-').slice(0, 34), x3 + subCol3a + 2, ry);
    } else {
      pdf.text(`${i + 1}. -`, x2 + 2, ry);
      pdf.text('-', x3 + subCol3a / 2, ry, { align: 'center' });
      pdf.text('-', x3 + subCol3a + 2, ry);
    }
  }
  y += r8H;

  drawRow(
    '9.',
    ['Pembebanan Anggaran', 'a. SKPD', 'b. Kode Rekening'],
    [
      ' ',
      `a. ${docData.skpd || settings.skpdDefault || 'Dinas Komidag Kabupaten Trenggalek'}`,
      `b. ${docData.kodeRekening || settings.kodeRekeningDefault || '2.17.01.2.06.09.5.1.02.04.01.0001'}`,
    ]
  );
  drawRow('10.', ['Keterangan lain-lain'], [docData.keteranganLain || '-']);

  // Signature block PPK
  y += 8;
  const sigX = 95;
  pdf.text(`Dikeluarkan di ${settings.kota}`, sigX, y);
  y += 4.3;
  pdf.text(`Tanggal : ${formatTanggalIndo(docData.tanggalSurat)}`, sigX, y);
  y += 7;

  const boxCenterX = sigX + 42;
  pdf.text('Pejabat Pembuat Komitmen', boxCenterX, y, { align: 'center' });
  y += 23;

  const ppkName = settings.namaPpk ?? 'MISRAN, S,Sos';
  pdf.setFont('helvetica', 'bold');
  if (ppkName) {
    pdf.text(ppkName, boxCenterX, y, { align: 'center' });
    const w = pdf.getTextWidth(ppkName);
    pdf.setLineWidth(0.35);
    pdf.line(boxCenterX - w / 2, y + 0.8, boxCenterX + w / 2, y + 0.8);
  }
  y += 4.3;
  pdf.setFont('helvetica', 'normal');
  pdf.text(settings.nipPpk ?? 'NIP. 19690108 199803 1 005', boxCenterX, y, { align: 'center' });
}

function drawRincianPage(
  pdf: jsPDF,
  docData: SpdDocument,
  settings: KopSettings,
  emp: Pegawai
) {
  const pageWidth = 210;
  const marginLeft = 19;
  const marginRight = 19;
  const tableWidth = pageWidth - marginLeft - marginRight; // 172mm

  let y = 18;
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  pdf.text('RINCIAN BIAYA PERJALANAN DINAS', pageWidth / 2, y, { align: 'center' });
  y += 10;

  pdf.setFontSize(10);
  pdf.text('Lampiran SPT Nomor', marginLeft, y);
  pdf.text(':', marginLeft + 40, y);
  pdf.text(docData.nomorSurat || '-', marginLeft + 44, y);
  y += 4.8;
  pdf.text('Tanggal', marginLeft, y);
  pdf.text(':', marginLeft + 40, y);
  pdf.text(formatTanggalIndo(docData.tanggalSurat), marginLeft + 44, y);
  y += 6;

  const biaya = emp.biaya || createEmptyBiaya();
  const lamaHari = hitungLamaHari(docData.tanggalMulai, docData.tanggalSelesai);
  const ketHari = biaya.ketUangHarian || `${lamaHari} (${terbilangAngkaLower(lamaHari)}) hari`;
  const totalBiaya = getPegawaiBiayaTotal(biaya);
  const dibayarSemula = Number(biaya.dibayarSemula) || 0;
  const sisa = totalBiaya - dibayarSemula;

  const c1 = 10;
  const c2 = 54;
  const c3 = 42;
  const c4 = tableWidth - c1 - c2 - c3;

  // Header
  pdf.setLineWidth(0.35);
  pdf.setFont('helvetica', 'bold');
  pdf.rect(marginLeft, y, c1, 6.5);
  pdf.rect(marginLeft + c1, y, c2, 6.5);
  pdf.rect(marginLeft + c1 + c2, y, c3, 6.5);
  pdf.rect(marginLeft + c1 + c2 + c3, y, c4, 6.5);
  pdf.text('NO', marginLeft + c1 / 2, y + 4.4, { align: 'center' });
  pdf.text('PERINCIAN BIAYA', marginLeft + c1 + c2 / 2, y + 4.4, { align: 'center' });
  pdf.text('JUMLAH', marginLeft + c1 + c2 + c3 / 2, y + 4.4, { align: 'center' });
  pdf.text('KETERANGAN', marginLeft + c1 + c2 + c3 + c4 / 2, y + 4.4, { align: 'center' });
  y += 6.5;

  const rows = [
    { no: '1.', label: 'Uang harian', val: Number(biaya.uangHarian) || 0, ket: ketHari },
    { no: '2.', label: 'Biaya transportasi', val: Number(biaya.biayaTransportasi) || 0, ket: biaya.ketTransportasi || '' },
    { no: '3.', label: 'Biaya penginapan', val: Number(biaya.biayaPenginapan) || 0, ket: biaya.ketPenginapan || '' },
    { no: '4.', label: 'Uang representasi', val: Number(biaya.uangRepresentasi) || 0, ket: biaya.ketRepresentasi || '' },
    { no: '5.', label: 'Biaya taxi', val: Number(biaya.biayaTaksi) || 0, ket: biaya.ketTaksi || '' },
    { no: '6.', label: 'Lain-Lain', val: Number(biaya.lainLain) || 0, ket: biaya.ketLainLain || '' },
  ];

  const bodyH = rows.length * 4.8 + 2.5;
  pdf.setFont('helvetica', 'normal');
  pdf.rect(marginLeft, y, c1, bodyH);
  pdf.rect(marginLeft + c1, y, c2, bodyH);
  pdf.rect(marginLeft + c1 + c2, y, c3, bodyH);
  pdf.rect(marginLeft + c1 + c2 + c3, y, c4, bodyH);

  rows.forEach((r, i) => {
    const ry = y + 4.2 + i * 4.8;
    pdf.text(r.no, marginLeft + c1 / 2, ry, { align: 'center' });
    pdf.text(r.label, marginLeft + c1 + 2, ry);
    pdf.text('Rp', marginLeft + c1 + c2 + 2, ry);
    pdf.text(formatNominal(r.val), marginLeft + c1 + c2 + c3 - 2, ry, { align: 'right' });
    if (r.ket) pdf.text(r.ket, marginLeft + c1 + c2 + c3 + 2, ry);
  });
  y += bodyH;

  // JUMLAH row
  pdf.setFont('helvetica', 'bold');
  pdf.rect(marginLeft, y, c1, 6);
  pdf.rect(marginLeft + c1, y, c2, 6);
  pdf.rect(marginLeft + c1 + c2, y, c3, 6);
  pdf.rect(marginLeft + c1 + c2 + c3, y, c4, 6);
  pdf.text('JUMLAH', marginLeft + c1 + 2, y + 4.2);
  pdf.text('Rp', marginLeft + c1 + c2 + 2, y + 4.2);
  pdf.text(formatNominal(totalBiaya), marginLeft + c1 + c2 + c3 - 2, y + 4.2, { align: 'right' });
  y += 6;

  // Terbilang row
  pdf.setFont('helvetica', 'italic');
  pdf.rect(marginLeft, y, tableWidth, 6.2);
  pdf.text(`Terbilang : ${terbilangRupiah(totalBiaya)}`, marginLeft + 10, y + 4.3);
  y += 13;

  // Pembayaran 2 kolom
  pdf.setFont('helvetica', 'normal');
  pdf.text(`${settings.kota},`, 156, y);
  y += 6;

  pdf.text('Telah dibayar sejumlah', marginLeft, y);
  pdf.text('Telah menerima jumlah uang sebesar', 108, y);
  y += 4.8;
  pdf.text('Rp', marginLeft + 2, y);
  pdf.text(formatNominal(totalBiaya), marginLeft + 46, y, { align: 'right' });
  pdf.text('Rp', 124, y);
  pdf.text(formatNominal(totalBiaya), 166, y, { align: 'right' });
  y += 9;

  pdf.text('Pejabat Pelaksana Teknis Kegiatan', marginLeft, y);
  pdf.text('Yang Menerima', 124, y);
  y += 21;

  const pptkName = settings.namaPptk ?? 'RENNY RATNAWATI S.Hut.';
  pdf.setFont('helvetica', 'bold');
  if (pptkName) {
    pdf.text(pptkName, marginLeft + 30, y, { align: 'center' });
    const w1 = pdf.getTextWidth(pptkName);
    pdf.line(marginLeft + 30 - w1 / 2, y + 0.8, marginLeft + 30 + w1 / 2, y + 0.8);
  }

  const empName = emp.nama || '-';
  pdf.text(empName, 138, y, { align: 'center' });
  const w2 = pdf.getTextWidth(empName);
  pdf.line(138 - w2 / 2, y + 0.8, 138 + w2 / 2, y + 0.8);
  y += 4.8;

  pdf.setFont('helvetica', 'normal');
  pdf.text(settings.nipPptk ?? 'NIP. 198301052011012013', marginLeft + 30, y, { align: 'center' });
  pdf.text(`NIP. ${emp.nip || '-'}`, 138, y, { align: 'center' });
  y += 14;

  // PERHITUNGAN SPPD RAMPUNG
  pdf.text('PERHITUNGAN SPPD RAMPUNG', pageWidth / 2, y, { align: 'center' });
  y += 8;

  const leftCol = marginLeft + 10;
  pdf.text('Ditetapkan Sejumlah', leftCol, y);
  pdf.text('Rp', leftCol + 58, y);
  pdf.text(formatNominal(totalBiaya), leftCol + 88, y, { align: 'right' });
  y += 4.8;
  pdf.text('Yang telah dibayar semula', leftCol, y);
  pdf.text('Rp', leftCol + 58, y);
  pdf.text(formatNominal(dibayarSemula), leftCol + 88, y, { align: 'right' });
  y += 4.8;
  pdf.text('Sisa kurang/lebih', leftCol, y);
  pdf.text('Rp', leftCol + 58, y);
  pdf.text(formatNominal(sisa), leftCol + 88, y, { align: 'right' });
  y += 10;

  const kpaCenter = 140;
  pdf.text('Kuasa Pengguna Anggaran', kpaCenter, y, { align: 'center' });
  y += 23;
  const kpaName = settings.namaKpa ?? 'MISRAN, S,Sos';
  pdf.setFont('helvetica', 'bold');
  if (kpaName) {
    pdf.text(kpaName, kpaCenter, y, { align: 'center' });
    const wk = pdf.getTextWidth(kpaName);
    pdf.line(kpaCenter - wk / 2, y + 0.8, kpaCenter + wk / 2, y + 0.8);
  }
  y += 4.8;
  pdf.setFont('helvetica', 'normal');
  pdf.text(settings.nipKpa ?? 'NIP. 19690801 199803 1 005', kpaCenter, y, { align: 'center' });
}

function drawKuitansiPage(
  pdf: jsPDF,
  docData: SpdDocument,
  settings: KopSettings,
  logoDataUrl: string | null
) {
  const pageWidth = 210;
  const marginLeft = 19;
  const marginRight = 19;

  let y = drawKopSurat(pdf, settings, logoDataUrl, false) - 2;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(
    `Tahun Anggaran : ${docData.tahunAnggaran || docData.tanggalSurat?.slice(0, 4) || '2026'}`,
    pageWidth - marginRight,
    y,
    { align: 'right' }
  );
  y += 4.8;
  pdf.text('No. Kuitansi', marginLeft, y);
  pdf.text(':', marginLeft + 34, y);
  pdf.text(docData.noKuitansi || '', marginLeft + 38, y);
  y += 9;

  const title = 'KUITANSI';
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(title, pageWidth / 2, y, { align: 'center' });
  const tw = pdf.getTextWidth(title);
  pdf.setLineWidth(0.35);
  pdf.line(pageWidth / 2 - tw / 2, y + 0.8, pageWidth / 2 + tw / 2, y + 0.8);
  y += 8;

  const totalKeseluruhan = getDocumentTotalBiaya(docData);
  const colonX = marginLeft + 36;
  const valX = marginLeft + 40;
  const valW = pageWidth - marginRight - valX;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text('Kode Rekening', marginLeft, y);
  pdf.text(':', colonX, y);
  pdf.text(
    docData.kodeRekening || settings.kodeRekeningDefault || '2.17.01.2.06.09.5.1.02.04.01.0001',
    valX,
    y
  );
  y += 4.8;

  pdf.text('Sudah Terima Dari', marginLeft, y);
  pdf.text(':', colonX, y);
  pdf.text(docData.sudahTerimaDari || 'Pejabat Pelaksana Teknis Kegiatan', valX, y);
  y += 4.8;

  pdf.text('Sebesar', marginLeft, y);
  pdf.text(':', colonX, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Rp', valX, y);
  pdf.text(formatNominal(totalKeseluruhan), valX + 36, y, { align: 'right' });
  y += 4.8;

  pdf.setFont('helvetica', 'normal');
  pdf.text('Terbilang', marginLeft, y);
  pdf.text(':', colonX, y);
  pdf.setFont('helvetica', 'italic');
  const terbilangLines = pdf.splitTextToSize(terbilangRupiah(totalKeseluruhan), valW);
  pdf.text(terbilangLines, valX, y);
  y += terbilangLines.length * 4.8;

  pdf.setFont('helvetica', 'normal');
  pdf.text('Untuk Pengeluaran', marginLeft, y);
  pdf.text(':', colonX, y);

  const namaSemua = docData.pegawai.map((p) => p.nama).filter(Boolean).join(' , ');
  const subKeg =
    docData.subKegiatan ||
    settings.subKegiatanDefault ||
    'Penyelenggaraan Rapat Koordinasi dan Konsultasi SKPD';
  const keg =
    docData.kegiatan || settings.kegiatanDefault || 'Administrasi Umum Perangkat Daerah';
  const rentang =
    docData.tanggalMulai === docData.tanggalSelesai
      ? formatTanggalIndo(docData.tanggalMulai)
      : `${formatTanggalIndo(docData.tanggalMulai)} s.d ${formatTanggalIndo(docData.tanggalSelesai)}`;

  const pengeluaran = `${(docData.jenisPerjalanan || 'Perjalanan dinas luar daerah').trim()} dalam rangka ${docData.dalamRangka || '-'}${docData.tujuan ? ` di ${docData.tujuan}` : ''}, tanggal ${rentang} a.n ${namaSemua || '-'} pada sub kegiatan ${subKeg} kegiatan ${keg}.`;
  const pengLines = pdf.splitTextToSize(pengeluaran, valW);
  pdf.text(pengLines, valX, y);
  y += pengLines.length * 4.8 + 6;

  // dengan rincian
  const sumBy = (
    field:
      | 'uangHarian'
      | 'biayaTransportasi'
      | 'biayaPenginapan'
      | 'uangRepresentasi'
      | 'biayaTaksi'
      | 'lainLain'
  ) => docData.pegawai.reduce((acc, e) => acc + (Number(e.biaya?.[field]) || 0), 0);

  pdf.text('dengan rincian :', valX, y);
  y += 4.8;

  const rincianList = [
    ['1.', 'Uang harian', sumBy('uangHarian')],
    ['2.', 'Biaya transportasi', sumBy('biayaTransportasi')],
    ['3.', 'Biaya penginapan', sumBy('biayaPenginapan')],
    ['4.', 'Uang representasi perjalanan dinas', sumBy('uangRepresentasi')],
    ['5.', 'Biaya taksi', sumBy('biayaTaksi')],
  ] as [string, string, number][];
  const lain = sumBy('lainLain');
  if (lain > 0) rincianList.push(['6.', 'Lain-Lain', lain]);

  rincianList.forEach(([no, label, val]) => {
    pdf.text(no, valX, y);
    pdf.text(label, valX + 6, y);
    pdf.text(':', valX + 70, y);
    pdf.text('Rp', valX + 74, y);
    pdf.text(formatNominal(val), valX + 108, y, { align: 'right' });
    y += 4.8;
  });

  y += 7;
  const penerima =
    docData.pegawai[docData.penerimaKuitansiIndex ?? 0] ||
    docData.pegawai[0] || { nama: '-', nip: '-' };
  const rightCenter = 145;
  pdf.text(`${settings.kota},`, rightCenter, y, { align: 'center' });
  y += 6;
  pdf.text('Penerima', rightCenter, y, { align: 'center' });
  y += 18;
  pdf.setFont('helvetica', 'bold');
  pdf.text(penerima.nama || '-', rightCenter, y, { align: 'center' });
  const wp = pdf.getTextWidth(penerima.nama || '-');
  pdf.line(rightCenter - wp / 2, y + 0.8, rightCenter + wp / 2, y + 0.8);
  y += 4.8;
  pdf.setFont('helvetica', 'normal');
  pdf.text(`NIP. ${penerima.nip || '-'}`, rightCenter, y, { align: 'center' });
  y += 6;

  pdf.text('Mengetahui :', marginLeft, y);
  y += 4.8;
  const kpaCenter = 56;
  const pptkCenter = 145;
  pdf.text('Kuasa Pengguna Anggaran', kpaCenter, y, { align: 'center' });
  pdf.text('Pejabat Pelaksana Teknis Kegiatan', pptkCenter, y, { align: 'center' });

  const sigY = y + 23;
  const kpaName = settings.namaKpa ?? 'MISRAN, S,Sos';
  const pptkName = settings.namaPptk ?? 'RENNY RATNAWATI S.Hut.';
  pdf.setFont('helvetica', 'bold');
  if (kpaName) {
    pdf.text(kpaName, kpaCenter, sigY, { align: 'center' });
    const wk = pdf.getTextWidth(kpaName);
    pdf.line(kpaCenter - wk / 2, sigY + 0.8, kpaCenter + wk / 2, sigY + 0.8);
  }

  if (pptkName) {
    pdf.text(pptkName, pptkCenter, sigY, { align: 'center' });
    const wpt = pdf.getTextWidth(pptkName);
    pdf.line(pptkCenter - wpt / 2, sigY + 0.8, pptkCenter + wpt / 2, sigY + 0.8);
  }

  pdf.setFont('helvetica', 'normal');
  pdf.text(settings.nipKpa ?? 'NIP. 19690801 199803 1 005', kpaCenter, sigY + 4.8, {
    align: 'center',
  });
  pdf.text(settings.nipPptk ?? 'NIP. 198301052011012013', pptkCenter, sigY + 4.8, {
    align: 'center',
  });
}

export async function downloadSpdPdf(
  docData: SpdDocument,
  settings: KopSettings,
  docType: DocumentType = 'spt',
  pegawaiIndex = 0
): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logoDataUrl = await loadImageAsDataUrl(settings.logoUrl);
  const sptFooterDataUrl =
    docData.showSptFooterSignature && (docType === 'spt' || docType === 'semua')
      ? await loadImageAsDataUrl(SPT_FOOTER_IMAGE_PATH)
      : null;
  const empList = docData.pegawai.length > 0 ? docData.pegawai : [];
  const activeEmp = empList[pegawaiIndex] || empList[0] || {
    id: 'empty',
    nama: '-',
    nip: '-',
    pangkatGol: '-',
    jabatan: '-',
  };

  const primaryEmp = empList[0] || activeEmp;

  if (docType === 'spt') {
    drawSptPage(pdf, docData, settings, logoDataUrl, sptFooterDataUrl);
  } else if (docType === 'sppd') {
    drawSppdPage(pdf, docData, settings, logoDataUrl, primaryEmp);
  } else if (docType === 'rincian') {
    drawRincianPage(pdf, docData, settings, activeEmp);
  } else if (docType === 'kuitansi') {
    drawKuitansiPage(pdf, docData, settings, logoDataUrl);
  } else {
    // Paket Lengkap: SPT + SPPD utama (pelaksana #1 + pengikut #2..N) + Rincian Biaya per pegawai + Kuitansi
    drawSptPage(pdf, docData, settings, logoDataUrl, sptFooterDataUrl);
    pdf.addPage();
    drawSppdPage(pdf, docData, settings, logoDataUrl, primaryEmp);
    for (const emp of empList) {
      pdf.addPage();
      drawRincianPage(pdf, docData, settings, emp);
    }
    pdf.addPage();
    drawKuitansiPage(pdf, docData, settings, logoDataUrl);
  }

  const safeNum = (docData.nomorSurat || 'Dokumen')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefixMap: Record<DocumentType, string> = {
    spt: 'Surat_Tugas',
    sppd: 'SPPD',
    rincian: 'Rincian_Biaya',
    kuitansi: 'Kuitansi',
    semua: 'Paket_Lengkap_SPD',
  };
  pdf.save(`${prefixMap[docType]}_${safeNum || 'SPD'}.pdf`);
}
