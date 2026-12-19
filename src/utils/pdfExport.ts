import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ScanResult } from '../types';
import { formatScore } from './grading';

export interface PdfRecapSettings {
  schoolName: string;
  teacherName: string;
  kkm: number;
  includeSignature: boolean;
}

const PRINT_SETTINGS_KEY = 'scannilai_print_settings_v1';

export const DEFAULT_PRINT_SETTINGS: PdfRecapSettings = {
  schoolName: '',
  teacherName: '',
  kkm: 75,
  includeSignature: true,
};

export function loadPrintSettings(): PdfRecapSettings {
  try {
    const raw = localStorage.getItem(PRINT_SETTINGS_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PdfRecapSettings>;
    return {
      schoolName: typeof parsed.schoolName === 'string' ? parsed.schoolName : '',
      teacherName: typeof parsed.teacherName === 'string' ? parsed.teacherName : '',
      kkm:
        typeof parsed.kkm === 'number' && parsed.kkm >= 0 && parsed.kkm <= 100
          ? parsed.kkm
          : 75,
      includeSignature:
        typeof parsed.includeSignature === 'boolean' ? parsed.includeSignature : true,
    };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export function savePrintSettings(settings: PdfRecapSettings): void {
  try {
    localStorage.setItem(PRINT_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export interface RecapStats {
  count: number;
  average: number;
  highest: number;
  lowest: number;
  passedCount: number;
}

export function computeRecapStats(results: ScanResult[], kkm: number): RecapStats {
  if (results.length === 0) {
    return { count: 0, average: 0, highest: 0, lowest: 0, passedCount: 0 };
  }
  const scores = results.map((r) => r.score);
  const sum = scores.reduce((acc, s) => acc + s, 0);
  const highest = Math.max(...scores);
  const lowest = Math.min(...scores);
  const passedCount = scores.filter((s) => s >= kkm).length;

  return {
    count: results.length,
    average: Math.round((sum / results.length) * 10) / 10,
    highest: Math.round(highest * 10) / 10,
    lowest: Math.round(lowest * 10) / 10,
    passedCount,
  };
}

export function downloadRecapPdf(
  results: ScanResult[],
  examTitleLabel: string,
  settings: PdfRecapSettings
): void {
  if (results.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let cursorY = 16;

  // Header Sekolah & Judul Rekap
  if (settings.schoolName.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.schoolName.trim().toUpperCase(), pageWidth / 2, cursorY, {
      align: 'center',
    });
    cursorY += 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('REKAP HASIL PENILAIAN UJIAN PILIHAN GANDA', pageWidth / 2, cursorY, {
    align: 'center',
  });
  cursorY += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(examTitleLabel || 'Semua Paket Ujian', pageWidth / 2, cursorY, {
    align: 'center',
  });
  cursorY += 4;

  // Garis pemisah kop
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 6;

  const printDateStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const stats = computeRecapStats(results, settings.kkm);

  // Info Ringkasan
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`Tanggal Cetak: ${printDateStr}`, marginX, cursorY);
  doc.text(`KKM: ${settings.kkm}`, pageWidth - marginX, cursorY, { align: 'right' });
  cursorY += 5;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const passPct =
    stats.count > 0 ? Math.round((stats.passedCount / stats.count) * 100) : 0;
  doc.text(
    `Jumlah Siswa: ${stats.count}   |   Rata-rata: ${formatScore(stats.average)}   |   Tertinggi: ${formatScore(stats.highest)}   |   Terendah: ${formatScore(stats.lowest)}   |   Tuntas: ${stats.passedCount}/${stats.count} (${passPct}%)`,
    marginX,
    cursorY
  );
  cursorY += 4;

  const showExamColumn = examTitleLabel === 'Semua Paket Ujian';

  const head = showExamColumn
    ? [['No', 'Nama Siswa', 'NISN / Kelas', 'Paket Ujian', 'Benar', 'Salah', 'Nilai', 'Keterangan']]
    : [['No', 'Nama Siswa', 'NISN / Kelas', 'Benar', 'Salah', 'Nilai', 'Keterangan']];

  const body = results.map((item, idx) => {
    const wrong = Math.max(0, item.totalQuestions - item.correctCount);
    const status = item.score >= settings.kkm ? 'Tuntas' : 'Belum Tuntas';
    if (showExamColumn) {
      return [
        String(idx + 1),
        item.studentName || 'Tanpa Nama',
        item.studentId || '-',
        item.examTitle,
        String(item.correctCount),
        String(wrong),
        formatScore(item.score),
        status,
      ];
    }
    return [
      String(idx + 1),
      item.studentName || 'Tanpa Nama',
      item.studentId || '-',
      String(item.correctCount),
      String(wrong),
      formatScore(item.score),
      status,
    ];
  });

  autoTable(doc, {
    startY: cursorY + 2,
    head,
    body,
    margin: { left: marginX, right: marginX },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: showExamColumn
      ? {
          0: { halign: 'center', cellWidth: 10 },
          4: { halign: 'center', cellWidth: 13 },
          5: { halign: 'center', cellWidth: 13 },
          6: { halign: 'center', cellWidth: 15, fontStyle: 'bold' },
          7: { halign: 'center', cellWidth: 24 },
        }
      : {
          0: { halign: 'center', cellWidth: 11 },
          3: { halign: 'center', cellWidth: 15 },
          4: { halign: 'center', cellWidth: 15 },
          5: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
          6: { halign: 'center', cellWidth: 28 },
        },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didParseCell(data) {
      if (data.section === 'body') {
        const statusColIdx = showExamColumn ? 7 : 6;
        if (data.column.index === statusColIdx) {
          const val = String(data.cell.raw);
          data.cell.styles.textColor = val === 'Tuntas' ? [4, 120, 87] : [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  if (settings.includeSignature) {
    const tableEndY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ||
      cursorY + 20;
    const pageHeight = doc.internal.pageSize.getHeight();
    let signY = tableEndY + 12;

    if (signY + 34 > pageHeight - 14) {
      doc.addPage();
      signY = 24;
    }

    const signX = pageWidth - marginX - 58;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${printDateStr}`, signX, signY);
    doc.text('Guru Mata Pelajaran,', signX, signY + 5);

    doc.setFont('helvetica', 'bold');
    const teacherDisplay = settings.teacherName.trim() || '(.......................................)';
    doc.text(teacherDisplay, signX, signY + 25);
  }

  // Nomor Halaman di Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `ScanNilai AI  ·  Halaman ${i} dari ${totalPages}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 8,
      { align: 'center' }
    );
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const safeExam = (examTitleLabel || 'Semua')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  doc.save(`Rekap_PDF_${safeExam}_${dateTag}.pdf`);
}
