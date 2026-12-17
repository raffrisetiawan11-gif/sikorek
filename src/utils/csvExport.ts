import type { ScanResult } from '../types';
import { formatScore } from './grading';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportResultsToCsv(results: ScanResult[], filenamePrefix = 'Rekap_ScanNilai'): void {
  if (results.length === 0) return;

  const maxQuestions = Math.max(...results.map((r) => r.totalQuestions), 0);

  const baseHeaders = [
    'Tanggal & Waktu',
    'Paket Ujian',
    'Nama Siswa',
    'NISN / Kelas',
    'Nilai Akhir (Skala 100)',
    'Jumlah Benar',
    'Jumlah Salah',
    'Total Soal',
    'Catatan Umum',
  ];

  const questionHeaders: string[] = [];
  for (let i = 1; i <= maxQuestions; i++) {
    questionHeaders.push(`No.${i} (Jawab / Status)`);
  }

  const rows: string[] = [];
  rows.push([...baseHeaders, ...questionHeaders].map(escapeCsvCell).join(','));

  for (const item of results) {
    const dateStr = new Date(item.scannedAt).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const wrongCount = Math.max(0, item.totalQuestions - item.correctCount);
    const baseCols = [
      dateStr,
      item.examTitle,
      item.studentName || 'Tanpa Nama',
      item.studentId || '-',
      formatScore(item.score),
      item.correctCount,
      wrongCount,
      item.totalQuestions,
      item.overallNotes || '',
    ];

    const answerCols: string[] = [];
    for (let i = 1; i <= maxQuestions; i++) {
      const ans = item.answers.find((a) => a.questionNumber === i);
      if (!ans) {
        answerCols.push('');
      } else {
        const statusText = ans.isCorrect ? 'Benar' : 'Salah';
        answerCols.push(`${ans.studentAnswer} (${statusText})`);
      }
    }

    rows.push([...baseCols, ...answerCols].map(escapeCsvCell).join(','));
  }

  // BOM UTF-8 agar Microsoft Excel Indonesia langsung membaca kolom dan karakter dengan rapi
  const csvContent = '\uFEFF' + rows.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const dateTag = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filenamePrefix}_${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
