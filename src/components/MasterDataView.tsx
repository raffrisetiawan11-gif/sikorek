import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  BookOpen,
  Scale,
  ScanLine,
} from 'lucide-react';
import type { ExamPackage, QuestionKey, QuestionType, WeightMode } from '../types';
import { getEffectiveWeight } from '../utils/grading';

interface MasterDataViewProps {
  exams: ExamPackage[];
  selectedExamId: string;
  onSaveExam: (exam: ExamPackage) => void;
  onDeleteExam: (examId: string) => void;
  onSelectForScan: (examId: string) => void;
}

const PG_OPTIONS = ['A', 'B', 'C', 'D', 'E'];

function createDefaultQuestions(count: number): QuestionKey[] {
  return Array.from({ length: count }, (_, idx) => ({
    number: idx + 1,
    type: 'pg',
    correctAnswer: 'A',
    weight: Math.round((100 / count) * 10) / 10,
  }));
}

export const MasterDataView: React.FC<MasterDataViewProps> = ({
  exams,
  selectedExamId,
  onSaveExam,
  onDeleteExam,
  onSelectForScan,
}) => {
  const [editingExam, setEditingExam] = useState<ExamPackage | null>(null);
  const [mobileMode, setMobileMode] = useState<'list' | 'edit'>('list');
  const [questionCountInput, setQuestionCountInput] = useState<string>('10');
  const [saveNotice, setSaveNotice] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string>('');

  // Pada layar desktop, otomatis pilih paket pertama/terpilih saat awal
  useEffect(() => {
    if (!editingExam && exams.length > 0) {
      const initial = exams.find((e) => e.id === selectedExamId) || exams[0];
      setEditingExam(structuredClone(initial));
      setQuestionCountInput(String(initial.questions.length));
    }
  }, [exams, selectedExamId, editingExam]);

  const openEditor = (exam: ExamPackage) => {
    setEditingExam(structuredClone(exam));
    setQuestionCountInput(String(exam.questions.length));
    setValidationError('');
    setSaveNotice('');
    setConfirmDeleteId(null);
    setMobileMode('edit');
  };

  const handleCreateNew = () => {
    const now = new Date().toISOString();
    const newExam: ExamPackage = {
      id: `exam-${Date.now()}`,
      title: '',
      subject: '',
      weightMode: 'auto',
      questions: createDefaultQuestions(10),
      createdAt: now,
      updatedAt: now,
    };
    setEditingExam(newExam);
    setQuestionCountInput('10');
    setValidationError('');
    setSaveNotice('');
    setMobileMode('edit');
  };

  const handleDuplicate = (exam: ExamPackage, e: React.MouseEvent) => {
    e.stopPropagation();
    const now = new Date().toISOString();
    const copy: ExamPackage = {
      ...structuredClone(exam),
      id: `exam-${Date.now()}`,
      title: `${exam.title} (Salinan)`,
      createdAt: now,
      updatedAt: now,
    };
    onSaveExam(copy);
    openEditor(copy);
  };

  const updateQuestionCount = (newCount: number) => {
    if (!editingExam) return;
    const clamped = Math.max(1, Math.min(100, Math.floor(newCount)));
    setQuestionCountInput(String(clamped));

    const current = editingExam.questions;
    let nextQuestions: QuestionKey[];

    if (clamped > current.length) {
      const lastType = current[current.length - 1]?.type || 'pg';
      const defaultAns = lastType === 'pg' ? 'A' : lastType === 'bs' ? 'Benar' : '';
      const defaultWeight = current[current.length - 1]?.weight || 10;
      const added = Array.from({ length: clamped - current.length }, (_, idx) => ({
        number: current.length + idx + 1,
        type: lastType,
        correctAnswer: defaultAns,
        weight: defaultWeight,
      }));
      nextQuestions = [...current, ...added];
    } else {
      nextQuestions = current.slice(0, clamped).map((q, idx) => ({
        ...q,
        number: idx + 1,
      }));
    }

    setEditingExam({
      ...editingExam,
      questions: nextQuestions,
    });
  };

  const applyTypeToAll = (type: QuestionType) => {
    if (!editingExam) return;
    const nextQuestions = editingExam.questions.map((q) => {
      if (q.type === type) return q;
      const defaultAns =
        type === 'pg'
          ? PG_OPTIONS.includes(q.correctAnswer.toUpperCase())
            ? q.correctAnswer.toUpperCase()
            : 'A'
          : type === 'bs'
            ? q.correctAnswer === 'Salah'
              ? 'Salah'
              : 'Benar'
            : q.correctAnswer;
      return { ...q, type, correctAnswer: defaultAns };
    });
    setEditingExam({ ...editingExam, questions: nextQuestions });
  };

  const updateQuestion = (index: number, patch: Partial<QuestionKey>) => {
    if (!editingExam) return;
    const next = [...editingExam.questions];
    const current = next[index];
    const updated = { ...current, ...patch };

    if (patch.type && patch.type !== current.type) {
      if (patch.type === 'pg') {
        updated.correctAnswer = PG_OPTIONS.includes(current.correctAnswer.toUpperCase())
          ? current.correctAnswer.toUpperCase()
          : 'A';
      } else if (patch.type === 'bs') {
        updated.correctAnswer = current.correctAnswer === 'Salah' ? 'Salah' : 'Benar';
      } else if (patch.type === 'isian' && PG_OPTIONS.includes(current.correctAnswer)) {
        updated.correctAnswer = '';
      }
    }

    next[index] = updated;
    setEditingExam({ ...editingExam, questions: next });
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingExam) return;

    const trimmedTitle = editingExam.title.trim();
    if (!trimmedTitle) {
      setValidationError('Nama paket ujian wajib diisi (contoh: Matematika Kelas 7 - UH 1).');
      return;
    }

    const emptyIsian = editingExam.questions.find((q) => !q.correctAnswer.trim());
    if (emptyIsian) {
      setValidationError(`Kunci jawaban No. ${emptyIsian.number} belum diisi.`);
      return;
    }

    if (editingExam.weightMode === 'custom') {
      const totalW = editingExam.questions.reduce((sum, q) => sum + (Number(q.weight) || 0), 0);
      if (totalW <= 0) {
        setValidationError('Total bobot nilai harus lebih besar dari 0.');
        return;
      }
    }

    setValidationError('');
    const saved: ExamPackage = {
      ...editingExam,
      title: trimmedTitle,
      subject: editingExam.subject.trim(),
      updatedAt: new Date().toISOString(),
    };
    onSaveExam(saved);
    setEditingExam(saved);
    setSaveNotice('Kunci jawaban berhasil disimpan.');
    setTimeout(() => setSaveNotice(''), 3000);
  };

  const handleDelete = (examId: string) => {
    onDeleteExam(examId);
    setConfirmDeleteId(null);
    if (editingExam?.id === examId) {
      const remaining = exams.filter((ex) => ex.id !== examId);
      if (remaining.length > 0) {
        setEditingExam(structuredClone(remaining[0]));
        setQuestionCountInput(String(remaining[0].questions.length));
      } else {
        setEditingExam(null);
      }
      setMobileMode('list');
    }
  };

  const totalCustomWeight = editingExam
    ? Math.round(
        editingExam.questions.reduce((sum, q) => sum + (Number(q.weight) || 0), 0) * 10
      ) / 10
    : 0;

  return (
    <div className="space-y-6">
      {/* Header Bagian */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Master Kunci Jawaban
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Kelola paket ujian, tipe soal, dan bobot nilai. Semua data tersimpan otomatis di perangkat Anda.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateNew}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Buat Paket Ujian
        </button>
      </div>

      {/* Layout 2 Kolom di Desktop, Toggle List/Editor di Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daftar Paket Ujian */}
        <div
          className={`lg:col-span-4 space-y-3 ${
            mobileMode === 'edit' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Daftar Paket Ujian ({exams.length})
              </h2>
            </div>

            {exams.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm text-slate-600">
                  Belum ada paket ujian. Buat paket pertama Anda untuk mulai memindai.
                </p>
                <button
                  type="button"
                  onClick={handleCreateNew}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
                >
                  <Plus className="w-4 h-4" />
                  Buat Paket Baru
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {exams.map((exam) => {
                  const isActive = editingExam?.id === exam.id;
                  return (
                    <div
                      key={exam.id}
                      onClick={() => openEditor(exam)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEditor(exam);
                        }
                      }}
                      className={`p-4 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                        isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isActive ? 'text-blue-900' : 'text-slate-900'
                          }`}
                        >
                          {exam.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1 tabular-nums">
                          <span>{exam.questions.length} Soal</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {exam.weightMode === 'auto' ? 'Bagi Rata (100)' : 'Bobot Custom'}
                          </span>
                          {exam.subject && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px]">{exam.subject}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleDuplicate(exam, e)}
                          title="Duplikat Paket"
                          aria-label={`Duplikat ${exam.title}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <ChevronRight className="w-4 h-4 text-slate-400 lg:hidden" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Editor Paket Ujian */}
        <div
          className={`lg:col-span-8 ${
            mobileMode === 'list' ? 'hidden lg:block' : 'block'
          }`}
        >
          {editingExam ? (
            <form
              onSubmit={handleSave}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
            >
              {/* Header Editor Mobile Back + Judul */}
              <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileMode('list')}
                    className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
                    aria-label="Kembali ke daftar paket"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">
                      {editingExam.title || 'Paket Ujian Baru'}
                    </h2>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {editingExam.questions.length} Soal ·{' '}
                      {editingExam.weightMode === 'auto'
                        ? 'Skala 100 Bagi Rata'
                        : `Total Bobot ${totalCustomWeight}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {exams.some((ex) => ex.id === editingExam.id) && (
                    <button
                      type="button"
                      onClick={() => onSelectForScan(editingExam.id)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-800 text-sm font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ScanLine className="w-4 h-4 text-blue-700" />
                      <span className="hidden sm:inline">Pindai Paket Ini</span>
                      <span className="sm:hidden">Pindai</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 sm:p-6 space-y-6">
                {/* Identitas Paket */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="exam-title"
                      className="block text-sm font-semibold text-slate-800 mb-1.5"
                    >
                      Nama Paket Ujian
                    </label>
                    <input
                      id="exam-title"
                      type="text"
                      value={editingExam.title}
                      onChange={(e) =>
                        setEditingExam({ ...editingExam, title: e.target.value })
                      }
                      placeholder="Contoh: Matematika Kelas 7 - UH 1"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="exam-subject"
                      className="block text-sm font-semibold text-slate-800 mb-1.5"
                    >
                      Mata Pelajaran / Topik (Opsional)
                    </label>
                    <input
                      id="exam-subject"
                      type="text"
                      value={editingExam.subject}
                      onChange={(e) =>
                        setEditingExam({ ...editingExam, subject: e.target.value })
                      }
                      placeholder="Contoh: Aljabar Linear"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                {/* Pengaturan Jumlah Soal & Sistem Bobot */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Jumlah Soal
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateQuestionCount(editingExam.questions.length - 1)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 font-bold hover:bg-slate-50 cursor-pointer"
                        aria-label="Kurangi jumlah soal"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={questionCountInput}
                        onChange={(e) => {
                          setQuestionCountInput(e.target.value);
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val) && val >= 1 && val <= 100) {
                            updateQuestionCount(val);
                          }
                        }}
                        onBlur={() =>
                          setQuestionCountInput(String(editingExam.questions.length))
                        }
                        className="w-20 min-h-[44px] px-3 text-center rounded-xl border border-slate-300 text-sm font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        aria-label="Jumlah soal"
                      />
                      <button
                        type="button"
                        onClick={() => updateQuestionCount(editingExam.questions.length + 1)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 font-bold hover:bg-slate-50 cursor-pointer"
                        aria-label="Tambah jumlah soal"
                      >
                        +
                      </button>
                      <div className="flex items-center gap-1 ml-1">
                        {[10, 20, 40].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => updateQuestionCount(preset)}
                            className={`min-h-[44px] px-2.5 rounded-xl text-xs font-semibold tabular-nums border cursor-pointer transition-colors ${
                              editingExam.questions.length === preset
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Sistem Bobot Nilai
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingExam({
                            ...editingExam,
                            weightMode: 'auto' as WeightMode,
                          })
                        }
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          editingExam.weightMode === 'auto'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Bagi Rata (Skala 100)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingExam({
                            ...editingExam,
                            weightMode: 'custom' as WeightMode,
                          })
                        }
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          editingExam.weightMode === 'custom'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Bobot Custom / Soal
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5 tabular-nums">
                      <Scale className="w-3.5 h-3.5 shrink-0" />
                      {editingExam.weightMode === 'auto'
                        ? `Setiap soal otomatis bernilai ${getEffectiveWeight(
                            editingExam.questions[0] || { weight: 0 },
                            editingExam.questions.length,
                            'auto'
                          )} poin (Total 100)`
                        : `Total poin saat ini: ${totalCustomWeight} (dikonversi otomatis ke skala 100)`}
                    </p>
                  </div>
                </div>

                {/* Atur Tipe Semua Soal Cepat */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <span className="text-xs font-semibold text-slate-700">
                    Ubah tipe semua soal sekaligus:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyTypeToAll('pg')}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      Semua Pilihan Ganda
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTypeToAll('bs')}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      Semua B/S
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTypeToAll('isian')}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      Semua Isian
                    </button>
                  </div>
                </div>

                {/* Daftar Kunci Jawaban Per Nomor */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Kunci Jawaban per Nomor
                    </h3>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {editingExam.questions.map((q, idx) => (
                      <div
                        key={q.number}
                        className="p-3 sm:p-3.5 bg-white flex flex-col sm:flex-row sm:items-center gap-3"
                      >
                        {/* Baris Atas Mobile: Nomor + Selector Tipe + Bobot */}
                        <div className="flex items-center justify-between sm:justify-start gap-3 shrink-0">
                          <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-900 font-mono text-sm font-bold flex items-center justify-center tabular-nums shrink-0">
                            {q.number}
                          </span>

                          <select
                            value={q.type}
                            onChange={(e) =>
                              updateQuestion(idx, { type: e.target.value as QuestionType })
                            }
                            aria-label={`Tipe soal nomor ${q.number}`}
                            className="min-h-[44px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            <option value="pg">Pilihan Ganda</option>
                            <option value="bs">Benar / Salah</option>
                            <option value="isian">Isian Singkat</option>
                          </select>

                          {editingExam.weightMode === 'custom' && (
                            <div className="flex items-center gap-1 sm:hidden">
                              <span className="text-xs text-slate-500">Bobot</span>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={q.weight}
                                onChange={(e) =>
                                  updateQuestion(idx, {
                                    weight: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label={`Bobot soal nomor ${q.number}`}
                                className="w-16 min-h-[44px] px-2 text-center rounded-xl border border-slate-300 text-xs font-semibold tabular-nums"
                              />
                            </div>
                          )}
                        </div>

                        {/* Input Jawaban Kunci */}
                        <div className="flex-1 min-w-0">
                          {q.type === 'pg' && (
                            <div className="grid grid-cols-5 gap-1.5 max-w-xs">
                              {PG_OPTIONS.map((opt) => {
                                const selected = q.correctAnswer.toUpperCase() === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => updateQuestion(idx, { correctAnswer: opt })}
                                    className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                                      selected
                                        ? 'bg-blue-700 text-white'
                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {q.type === 'bs' && (
                            <div className="grid grid-cols-2 gap-2 max-w-xs">
                              {['Benar', 'Salah'].map((opt) => {
                                const selected = q.correctAnswer === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => updateQuestion(idx, { correctAnswer: opt })}
                                    className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                                      selected
                                        ? opt === 'Benar'
                                          ? 'bg-emerald-700 text-white'
                                          : 'bg-rose-700 text-white'
                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {q.type === 'isian' && (
                            <input
                              type="text"
                              value={q.correctAnswer}
                              onChange={(e) =>
                                updateQuestion(idx, { correctAnswer: e.target.value })
                              }
                              placeholder="Tulis kunci jawaban singkat..."
                              aria-label={`Kunci isian nomor ${q.number}`}
                              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          )}
                        </div>

                        {/* Bobot Desktop */}
                        {editingExam.weightMode === 'custom' && (
                          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-slate-500">Bobot</span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={q.weight}
                              onChange={(e) =>
                                updateQuestion(idx, {
                                  weight: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              aria-label={`Bobot soal nomor ${q.number}`}
                              className="w-16 min-h-[44px] px-2 text-center rounded-xl border border-slate-300 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {validationError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800"
                  >
                    {validationError}
                  </div>
                )}

                {saveNotice && (
                  <div
                    role="status"
                    className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800 flex items-center gap-2"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{saveNotice}</span>
                  </div>
                )}
              </div>

              {/* Footer Aksi Editor */}
              <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  {exams.some((ex) => ex.id === editingExam.id) && (
                    confirmDeleteId === editingExam.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-rose-700">
                          Hapus paket ini?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDelete(editingExam.id)}
                          className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(editingExam.id)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-rose-700 hover:bg-rose-50 text-sm font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Hapus Paket
                      </button>
                    )
                  )}
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Simpan Kunci Jawaban
                </button>
              </div>
            </form>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
              <BookOpen className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-base font-semibold text-slate-900">
                Pilih atau buat paket ujian
              </p>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Tambahkan kunci jawaban pilihan ganda, benar/salah, atau isian singkat untuk mulai menilai lembar jawaban siswa.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
