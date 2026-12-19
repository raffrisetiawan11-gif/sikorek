import React, { useState } from 'react';
import { X, Printer, FileDown, SlidersHorizontal } from 'lucide-react';
import type { ScanResult } from '../types';
import { formatScore } from '../utils/grading';
import {
  computeRecapStats,
  downloadRecapPdf,
  loadPrintSettings,
  savePrintSettings,
  type PdfRecapSettings,
} from '../utils/pdfExport';

interface PrintPreviewModalProps {
  results: ScanResult[];
  examTitleLabel: string;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  results,
  examTitleLabel,
  onClose,
}) => {
  const [settings, setSettings] = useState<PdfRecapSettings>(() => loadPrintSettings());
  const [showOptions, setShowOptions] = useState(false);

  const updateSettings = (patch: Partial<PdfRecapSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    savePrintSettings(next);
  };

  const stats = computeRecapStats(results, settings.kkm);
  const passPct =
    stats.count > 0 ? Math.round((stats.passedCount / stats.count) * 100) : 0;

  const printDateStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const showExamColumn = examTitleLabel === 'Semua Paket Ujian';

  const handlePrintNow = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    downloadRecapPdf(results, examTitleLabel, settings);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Cetak dan PDF Rekap Nilai"
      className="fixed inset-0 z-50 bg-slate-200 flex flex-col print:static print:inset-auto print:bg-white print:block"
    >
      {/* Header Toolbar Pratinjau (Disembunyikan saat cetak) */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0 print:hidden">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 truncate">
            Pratinjau Cetak & PDF
          </h2>
          <p className="text-xs text-slate-500 truncate tabular-nums">
            {examTitleLabel} · {results.length} Siswa · Format A4
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              showOptions
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">Atur Kop & KKM</span>
            <span className="sm:hidden">Atur</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Panel Pengaturan Kop, Guru, dan KKM (Disembunyikan saat cetak) */}
      {showOptions && (
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 shrink-0 print:hidden">
          <div className="max-w-4xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label
                htmlFor="print-school-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nama Sekolah (Opsional)
              </label>
              <input
                id="print-school-name"
                type="text"
                value={settings.schoolName}
                onChange={(e) => updateSettings({ schoolName: e.target.value })}
                placeholder="Contoh: SMP Negeri 1 Nusantara"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="print-teacher-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nama Guru (Tanda Tangan)
              </label>
              <input
                id="print-teacher-name"
                type="text"
                value={settings.teacherName}
                onChange={(e) => updateSettings({ teacherName: e.target.value })}
                placeholder="Contoh: Budi Santoso, S.Pd."
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="print-kkm"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Batas KKM (0–100)
              </label>
              <input
                id="print-kkm"
                type="number"
                min={0}
                max={100}
                value={settings.kkm}
                onChange={(e) =>
                  updateSettings({
                    kkm: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <label className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.includeSignature}
                onChange={(e) => updateSettings({ includeSignature: e.target.checked })}
                className="w-4 h-4 accent-blue-700"
              />
              <span className="text-xs font-semibold text-slate-800">
                Kolom Tanda Tangan
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Area Pratinjau Lembar Kertas A4 */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-6 print:p-0 print:overflow-visible">
        <div
          id="print-recap-sheet"
          className="max-w-[210mm] mx-auto bg-white border border-slate-300 shadow-sm rounded-xl p-5 sm:p-10 text-slate-900 print:max-w-none print:border-none print:shadow-none print:rounded-none print:p-0"
        >
          {/* Kop & Judul Dokumen */}
          <div className="text-center pb-4 border-b-2 border-slate-900 space-y-1">
            {settings.schoolName.trim() && (
              <p className="text-sm sm:text-base font-bold uppercase tracking-wide text-slate-900">
                {settings.schoolName.trim()}
              </p>
            )}
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
              REKAP HASIL PENILAIAN UJIAN PILIHAN GANDA
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-600">
              {examTitleLabel}
            </p>
          </div>

          {/* Metadata Cetak & Ringkasan Kelas */}
          <div className="py-3.5 space-y-2 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Tanggal Cetak: {printDateStr}</span>
              <span className="tabular-nums font-semibold">
                Kriteria Ketuntasan (KKM): {settings.kkm}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 tabular-nums">
              <div className="border border-slate-200 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Jumlah Siswa</p>
                <p className="text-sm font-bold font-mono text-slate-900">{stats.count}</p>
              </div>
              <div className="border border-slate-200 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Rata-rata</p>
                <p className="text-sm font-bold font-mono text-slate-900">
                  {formatScore(stats.average)}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Tertinggi</p>
                <p className="text-sm font-bold font-mono text-slate-900">
                  {formatScore(stats.highest)}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Terendah</p>
                <p className="text-sm font-bold font-mono text-slate-900">
                  {formatScore(stats.lowest)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1 border border-slate-200 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Tuntas</p>
                <p className="text-sm font-bold font-mono text-slate-900">
                  {stats.passedCount}/{stats.count} ({passPct}%)
                </p>
              </div>
            </div>
          </div>

          {/* Tabel Rekap Hasil Ujian */}
          <div className="overflow-x-auto mt-2">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="border border-slate-900 py-2 px-2 text-center w-10">No</th>
                  <th className="border border-slate-900 py-2 px-3 text-left">Nama Siswa</th>
                  <th className="border border-slate-900 py-2 px-2.5 text-left">NISN / Kelas</th>
                  {showExamColumn && (
                    <th className="border border-slate-900 py-2 px-2.5 text-left">Paket Ujian</th>
                  )}
                  <th className="border border-slate-900 py-2 px-2 text-center w-14">Benar</th>
                  <th className="border border-slate-900 py-2 px-2 text-center w-14">Salah</th>
                  <th className="border border-slate-900 py-2 px-2 text-center w-16">Nilai</th>
                  <th className="border border-slate-900 py-2 px-2.5 text-center w-28">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.map((item, idx) => {
                  const wrong = Math.max(0, item.totalQuestions - item.correctCount);
                  const passed = item.score >= settings.kkm;
                  return (
                    <tr
                      key={item.id}
                      className={idx % 2 === 1 ? 'bg-slate-50 break-inside-avoid' : 'break-inside-avoid'}
                    >
                      <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 py-2 px-3 font-medium text-slate-900">
                        {item.studentName || 'Tanpa Nama'}
                      </td>
                      <td className="border border-slate-300 py-2 px-2.5 text-slate-700">
                        {item.studentId || '-'}
                      </td>
                      {showExamColumn && (
                        <td className="border border-slate-300 py-2 px-2.5 text-slate-700">
                          {item.examTitle}
                        </td>
                      )}
                      <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums">
                        {item.correctCount}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums">
                        {wrong}
                      </td>
                      <td className="border border-slate-300 py-2 px-2 text-center font-mono font-bold tabular-nums text-slate-900">
                        {formatScore(item.score)}
                      </td>
                      <td
                        className={`border border-slate-300 py-2 px-2.5 text-center font-semibold text-xs ${
                          passed ? 'text-emerald-800' : 'text-rose-800'
                        }`}
                      >
                        {passed ? 'Tuntas' : 'Belum Tuntas'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Blok Tanda Tangan Guru */}
          {settings.includeSignature && (
            <div className="mt-10 flex justify-end break-inside-avoid">
              <div className="w-60 text-xs sm:text-sm text-slate-900">
                <p>{printDateStr}</p>
                <p className="mt-0.5">Guru Mata Pelajaran,</p>
                <div className="h-16" />
                <p className="font-bold border-b border-slate-400 pb-0.5 inline-block min-w-[180px]">
                  {settings.teacherName.trim() || '.........................................'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer Tombol Cetak & Unduh PDF (Disembunyikan saat cetak) */}
      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 shrink-0 pb-safe print:hidden">
        <div className="max-w-4xl mx-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handlePrintNow}
            className="min-h-[48px] px-5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-bold flex items-center justify-center gap-2 hover:bg-slate-50 active:scale-[0.99] transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak Langsung
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="min-h-[48px] px-5 rounded-xl bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-blue-800 active:scale-[0.99] transition-all cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Simpan sebagai PDF
          </button>
        </div>
      </div>
    </div>
  );
};
