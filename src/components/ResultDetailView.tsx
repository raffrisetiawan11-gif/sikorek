import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Pencil,
  X,
  ScanLine,
  Download,
  Image as ImageIcon,
} from 'lucide-react';
import type { ExamPackage, GradedAnswerItem, ScanResult } from '../types';
import {
  calculateScoreSummary,
  checkAnswerLocally,
  formatScore,
  getPgOptions,
} from '../utils/grading';
import { exportResultsToCsv } from '../utils/csvExport';

interface ResultDetailViewProps {
  result: ScanResult;
  examPackage?: ExamPackage;
  onUpdateResult: (updated: ScanResult) => void;
  onBackToHistory: () => void;
  onScanNext: () => void;
}

type AnswerFilter = 'all' | 'wrong' | 'flagged';

export const ResultDetailView: React.FC<ResultDetailViewProps> = ({
  result,
  examPackage,
  onUpdateResult,
  onBackToHistory,
  onScanNext,
}) => {
  const [filter, setFilter] = useState<AnswerFilter>('all');
  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [studentNameDraft, setStudentNameDraft] = useState(result.studentName);
  const [studentIdDraft, setStudentIdDraft] = useState(result.studentId);
  const [showPhotoModal, setShowPhotoModal] = useState(false);

  const weightMode = examPackage?.weightMode || 'custom';
  const editableChoices = [...getPgOptions(examPackage?.choiceCount), '-'];

  const commitAnswersUpdate = (nextAnswers: GradedAnswerItem[]) => {
    const summary = calculateScoreSummary(nextAnswers, weightMode);
    onUpdateResult({
      ...result,
      answers: nextAnswers,
      score: summary.score,
      earnedPoints: summary.earnedPoints,
      totalPoints: summary.totalPoints,
      correctCount: summary.correctCount,
      totalQuestions: summary.totalQuestions,
    });
  };

  const handleToggleCorrect = (questionNumber: number) => {
    const nextAnswers = result.answers.map((ans) =>
      ans.questionNumber === questionNumber
        ? {
            ...ans,
            isCorrect: !ans.isCorrect,
            manuallyEdited: true,
          }
        : ans
    );
    commitAnswersUpdate(nextAnswers);
  };

  const startEditingAnswer = (ans: GradedAnswerItem) => {
    setEditingRowNumber(ans.questionNumber);
  };

  const selectEditedPgAnswer = (ans: GradedAnswerItem, choice: string) => {
    const cleanChoice = choice.trim().toUpperCase() || '-';
    const autoCorrect = checkAnswerLocally(cleanChoice, ans.correctAnswer, ans.type);
    const nextAnswers = result.answers.map((item) =>
      item.questionNumber === ans.questionNumber
        ? {
            ...item,
            studentAnswer: cleanChoice,
            isCorrect: autoCorrect,
            confidence: 'tinggi' as const,
            aiNote: 'Dikoreksi manual oleh guru',
            manuallyEdited: true,
          }
        : item
    );
    commitAnswersUpdate(nextAnswers);
    setEditingRowNumber(null);
  };

  const saveIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateResult({
      ...result,
      studentName: studentNameDraft.trim() || 'Siswa (Tanpa Nama)',
      studentId: studentIdDraft.trim(),
    });
    setEditingIdentity(false);
  };

  const wrongCount = Math.max(0, result.totalQuestions - result.correctCount);
  const flaggedCount = result.answers.filter(
    (a) => Boolean(a.aiNote) || a.confidence !== 'tinggi'
  ).length;

  const filteredAnswers = result.answers.filter((a) => {
    if (filter === 'wrong') return !a.isCorrect;
    if (filter === 'flagged') return Boolean(a.aiNote) || a.confidence !== 'tinggi';
    return true;
  });

  const formattedDate = new Date(result.scannedAt).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-6">
      {/* Navigasi Atas Halaman Hasil */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToHistory}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 -ml-3 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-200/60 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Riwayat
        </button>

        <div className="flex items-center gap-2">
          {result.thumbnailDataUrl && (
            <button
              type="button"
              onClick={() => setShowPhotoModal(true)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <ImageIcon className="w-4 h-4 text-slate-600" />
              Foto Kertas
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportResultsToCsv(
                [result],
                `Nilai_${(result.studentName || 'Siswa').replace(/\s+/g, '_')}`
              )
            }
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Kartu Ringkasan Nilai Akhir Besar & Identitas Siswa */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          {/* Kiri: Identitas Siswa & Paket */}
          <div className="space-y-2 min-w-0 flex-1">
            <p className="text-xs font-semibold text-blue-700">
              {result.examTitle}
            </p>

            {editingIdentity ? (
              <form onSubmit={saveIdentity} className="space-y-2.5 max-w-md pt-1">
                <input
                  type="text"
                  value={studentNameDraft}
                  onChange={(e) => setStudentNameDraft(e.target.value)}
                  placeholder="Nama Siswa"
                  aria-label="Nama Siswa"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  value={studentIdDraft}
                  onChange={(e) => setStudentIdDraft(e.target.value)}
                  placeholder="NISN / Kelas (Opsional)"
                  aria-label="NISN atau Kelas"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
                  >
                    Simpan Nama
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIdentity(false);
                      setStudentNameDraft(result.studentName);
                      setStudentIdDraft(result.studentId);
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
                    {result.studentName}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentNameDraft(result.studentName);
                      setStudentIdDraft(result.studentId);
                      setEditingIdentity(true);
                    }}
                    aria-label="Ubah nama atau NISN siswa"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
                  {result.studentId && (
                    <>
                      <span>{result.studentId}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{formattedDate}</span>
                </div>
              </div>
            )}

            {result.overallNotes && (
              <p className="text-xs sm:text-sm text-slate-600 pt-1">
                Catatan lembar: {result.overallNotes}
              </p>
            )}
          </div>

          {/* Kanan: Nilai Akhir Besar & Jelas */}
          <div className="flex items-center justify-between md:justify-end gap-6 pt-4 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
            <div className="space-y-1 text-left md:text-right tabular-nums">
              <div className="flex items-center gap-1.5 md:justify-end text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{result.correctCount} Benar</span>
              </div>
              <div className="flex items-center gap-1.5 md:justify-end text-sm font-semibold text-rose-700">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>{wrongCount} Salah</span>
              </div>
              <p className="text-xs text-slate-500">
                Dari {result.totalQuestions} soal
              </p>
            </div>

            <div className="bg-slate-900 text-white rounded-2xl px-6 py-4 text-center min-w-[140px]">
              <p className="text-xs font-medium text-slate-300">Nilai Akhir</p>
              <p className="text-4xl sm:text-5xl font-bold font-mono tabular-nums tracking-tight mt-0.5">
                {formatScore(result.score)}
                <span className="text-lg font-medium text-slate-400">/100</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Info Koreksi Manual */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'all'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            Semua ({result.totalQuestions})
          </button>
          <button
            type="button"
            onClick={() => setFilter('wrong')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'wrong'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            Salah ({wrongCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('flagged')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'flagged'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            Catatan AI ({flaggedCount})
          </button>
        </div>

        <p className="text-xs text-slate-600">
          Ketuk status Benar/Salah atau tombol ubah untuk koreksi manual. Nilai terhitung otomatis.
        </p>
      </div>

      {/* Rincian Per Nomor: Tampilan Tabel Desktop */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4 w-16">No</th>
                <th className="py-3.5 px-4">Jawaban Siswa</th>
                <th className="py-3.5 px-4">Kunci Jawaban</th>
                <th className="py-3.5 px-4 w-44">Status (Ketuk Koreksi)</th>
                <th className="py-3.5 px-4">Catatan AI</th>
                <th className="py-3.5 px-4 w-28 text-right">Ubah Teks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredAnswers.map((ans) => {
                const isEditing = editingRowNumber === ans.questionNumber;
                return (
                  <tr key={ans.questionNumber} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums">
                      {ans.questionNumber}
                    </td>

                    <td className="py-3 px-4">
                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {editableChoices.map((opt) => {
                            const active = ans.studentAnswer.toUpperCase() === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => selectEditedPgAnswer(ans, opt)}
                                className={`min-h-[38px] min-w-[38px] px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-blue-700 text-white border-blue-700'
                                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setEditingRowNumber(null)}
                            aria-label="Batal ubah"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="font-semibold text-slate-900 font-mono">
                          {ans.studentAnswer}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                      {ans.correctAnswer}
                    </td>

                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleCorrect(ans.questionNumber)}
                        className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                          ans.isCorrect
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                        }`}
                      >
                        {ans.isCorrect ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            Benar
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4 shrink-0" />
                            Salah
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-600">
                      {ans.aiNote ? (
                        <div className="flex items-start gap-1.5 text-amber-800">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                          <span>{ans.aiNote}</span>
                        </div>
                      ) : ans.confidence === 'rendah' ? (
                        <span className="text-amber-700">Tulisan kurang jelas</span>
                      ) : (
                        <span className="text-slate-400">Terbaca jelas</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => startEditingAnswer(ans)}
                          className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Ubah
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rincian Per Nomor: Tampilan Kartu Nyaman Satu Tangan di HP */}
      <div className="md:hidden space-y-3">
        {filteredAnswers.map((ans) => {
          const isEditing = editingRowNumber === ans.questionNumber;
          return (
            <div
              key={ans.questionNumber}
              className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-900 font-mono text-sm font-bold flex items-center justify-center tabular-nums">
                    {ans.questionNumber}
                  </span>
                  <div className="text-xs text-slate-500">
                    Kunci:{' '}
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {ans.correctAnswer}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleCorrect(ans.questionNumber)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    ans.isCorrect
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {ans.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Benar
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" />
                      Salah
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {isEditing ? (
                  <div className="w-full space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">
                        Pilih jawaban siswa yang benar:
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingRowNumber(null)}
                        className="min-h-[36px] px-2 text-xs font-semibold text-slate-500"
                      >
                        Batal
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {editableChoices.map((opt) => {
                        const active = ans.studentAnswer.toUpperCase() === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => selectEditedPgAnswer(ans, opt)}
                            className={`flex-1 min-w-[44px] min-h-[44px] rounded-xl text-sm font-bold border transition-colors ${
                              active
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-slate-100 text-slate-800 border-slate-200'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="text-sm text-slate-700 min-w-0">
                      <span className="text-xs text-slate-500">Jawaban Siswa: </span>
                      <span className="font-mono font-bold text-slate-900">
                        {ans.studentAnswer}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => startEditingAnswer(ans)}
                      className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl text-xs font-semibold text-blue-700 hover:bg-blue-50 shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Koreksi
                    </button>
                  </>
                )}
              </div>

              {(ans.aiNote || ans.confidence === 'rendah') && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>{ans.aiNote || 'Tulisan kurang jelas, mohon cek manual.'}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {filteredAnswers.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
          Tidak ada soal pada filter ini.
        </div>
      )}

      {/* Tombol Lanjut Pindai Siswa Berikutnya */}
      <div className="pt-2">
        <button
          type="button"
          onClick={onScanNext}
          className="w-full sm:w-auto min-h-[52px] px-6 rounded-xl bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-blue-800 active:scale-[0.99] transition-all cursor-pointer"
        >
          <ScanLine className="w-5 h-5" />
          Pindai Siswa Berikutnya
        </button>
      </div>

      {/* Modal Foto Asli Lembar Jawaban */}
      {showPhotoModal && result.thumbnailDataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Foto Lembar Jawaban Siswa"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col p-4"
        >
          <div className="flex items-center justify-between text-white pb-3">
            <span className="text-sm font-semibold truncate">
              {result.studentName} · {result.examTitle}
            </span>
            <button
              type="button"
              onClick={() => setShowPhotoModal(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 cursor-pointer"
              aria-label="Tutup foto"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-auto">
            <img
              src={result.thumbnailDataUrl}
              alt={`Foto lembar jawaban ${result.studentName}`}
              className="max-w-full max-h-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
