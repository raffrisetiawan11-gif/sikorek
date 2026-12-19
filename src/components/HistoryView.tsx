import React, { useState, useMemo } from 'react';
import {
  Download,
  Search,
  Trash2,
  ChevronRight,
  ClipboardList,
  ScanLine,
  Printer,
} from 'lucide-react';
import type { ExamPackage, ScanResult } from '../types';
import { formatScore } from '../utils/grading';
import { exportResultsToCsv } from '../utils/csvExport';
import { PrintPreviewModal } from './PrintPreviewModal';

interface HistoryViewProps {
  history: ScanResult[];
  exams: ExamPackage[];
  onOpenResult: (resultId: string) => void;
  onDeleteResult: (resultId: string) => void;
  onGoToScan: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  exams,
  onOpenResult,
  onDeleteResult,
  onGoToScan,
}) => {
  const [selectedExamFilter, setSelectedExamFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState<boolean>(false);

  const examTitleOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ex of exams) {
      map.set(ex.id, ex.title);
    }
    for (const item of history) {
      if (!map.has(item.examId)) {
        map.set(item.examId, item.examTitle);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [exams, history]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (selectedExamFilter !== 'all' && item.examId !== selectedExamFilter) {
        return false;
      }
      if (q) {
        const matchName = item.studentName.toLowerCase().includes(q);
        const matchId = item.studentId.toLowerCase().includes(q);
        const matchExam = item.examTitle.toLowerCase().includes(q);
        return matchName || matchId || matchExam;
      }
      return true;
    });
  }, [history, selectedExamFilter, searchQuery]);

  const stats = useMemo(() => {
    if (filteredHistory.length === 0) {
      return { count: 0, average: 0, highest: 0 };
    }
    const sum = filteredHistory.reduce((acc, r) => acc + r.score, 0);
    const highest = Math.max(...filteredHistory.map((r) => r.score));
    return {
      count: filteredHistory.length,
      average: Math.round((sum / filteredHistory.length) * 10) / 10,
      highest: Math.round(highest * 10) / 10,
    };
  }, [filteredHistory]);

  const selectedExamTitleLabel =
    selectedExamFilter === 'all'
      ? 'Semua Paket Ujian'
      : examTitleOptions.find((e) => e.id === selectedExamFilter)?.title || 'Paket Ujian';

  return (
    <>
    <div className={`space-y-6 ${showPrintPreview ? 'print:hidden' : ''}`}>
      {/* Header & Tombol Export */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Riwayat & Rekap Nilai
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Klik hasil pindaian untuk melihat rincian atau mengoreksi nilai secara manual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPrintPreview(true)}
            disabled={filteredHistory.length === 0}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Pratinjau & Cetak PDF
          </button>

          <button
            type="button"
            onClick={() => exportResultsToCsv(filteredHistory, 'Rekap_Nilai_ScanNilai')}
            disabled={filteredHistory.length === 0}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Ringkasan Statistik Ringkas (Angka Tabular) */}
      {history.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500">Siswa Dipindai</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {stats.count}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500">Rata-rata Kelas</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-blue-700 mt-1">
              {formatScore(stats.average)}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500">Nilai Tertinggi</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatScore(stats.highest)}
            </p>
          </div>
        </div>
      )}

      {/* Filter Paket & Pencarian */}
      {history.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama siswa atau NISN/kelas..."
              aria-label="Cari riwayat siswa"
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={selectedExamFilter}
            onChange={(e) => setSelectedExamFilter(e.target.value)}
            aria-label="Filter berdasarkan paket ujian"
            className="sm:w-64 min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">Semua Paket Ujian</option>
            {examTitleOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Daftar Riwayat */}
      {history.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center space-y-4">
          <ClipboardList className="w-10 h-10 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Belum Ada Riwayat Penilaian
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Hasil pemindaian lembar jawaban siswa akan otomatis tersimpan di sini dan siap diekspor ke CSV/Excel.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToScan}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 cursor-pointer"
          >
            <ScanLine className="w-4 h-4" />
            Mulai Pindai Lembar Jawaban
          </button>
        </div>
      ) : filteredHistory.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
          Tidak ditemukan riwayat yang sesuai dengan filter pencarian.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
          {filteredHistory.map((item) => {
            const dateLabel = new Date(item.scannedAt).toLocaleString('id-ID', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={item.id}
                className="p-4 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenResult(item.id)}
                  className="flex-1 min-w-0 text-left flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {item.studentName}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                      <span className="truncate max-w-[200px]">{item.examTitle}</span>
                      {item.studentId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.studentId}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        Benar {item.correctCount}/{item.totalQuestions}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{dateLabel}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right tabular-nums">
                      <span className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                        {formatScore(item.score)}
                      </span>
                      <span className="text-xs font-medium text-slate-400">/100</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 hidden sm:block" />
                  </div>
                </button>

                {/* Hapus Item */}
                <div className="shrink-0">
                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteResult(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[40px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label={`Hapus hasil ${item.studentName}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>

    {showPrintPreview && (
      <PrintPreviewModal
        results={filteredHistory}
        examTitleLabel={selectedExamTitleLabel}
        onClose={() => setShowPrintPreview(false)}
      />
    )}
    </>
  );
};
