/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ScanLine, BookOpen, ClipboardList } from 'lucide-react';
import type { ExamPackage, ScanResult } from './types';
import { loadExams, loadHistory, saveExams, saveHistory } from './utils/storage';
import { MasterDataView } from './components/MasterDataView';
import { ScanView } from './components/ScanView';
import { HistoryView } from './components/HistoryView';
import { ResultDetailView } from './components/ResultDetailView';

type ActiveTab = 'scan' | 'master' | 'history';

export default function App() {
  const [exams, setExams] = useState<ExamPackage[]>(() => loadExams());
  const [history, setHistory] = useState<ScanResult[]>(() => loadHistory());
  const [activeTab, setActiveTab] = useState<ActiveTab>('scan');
  const [selectedExamId, setSelectedExamId] = useState<string>(() => {
    const initial = loadExams();
    return initial[0]?.id || '';
  });
  const [activeResultId, setActiveResultId] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string>('');

  useEffect(() => {
    if (exams.length > 0 && !exams.some((e) => e.id === selectedExamId)) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  const handleSaveExam = (exam: ExamPackage) => {
    setExams((prev) => {
      const exists = prev.some((e) => e.id === exam.id);
      const next = exists
        ? prev.map((e) => (e.id === exam.id ? exam : e))
        : [exam, ...prev];
      saveExams(next);
      return next;
    });
    setSelectedExamId(exam.id);
  };

  const handleDeleteExam = (examId: string) => {
    setExams((prev) => {
      const next = prev.filter((e) => e.id !== examId);
      saveExams(next);
      return next;
    });
  };

  const handleScanComplete = (result: ScanResult) => {
    setHistory((prev) => {
      const next = [result, ...prev];
      const status = saveHistory(next);
      if (!status.ok) {
        setStorageWarning(
          'Penyimpanan lokal penuh. Hapus sebagian riwayat lama agar hasil baru tetap tersimpan.'
        );
      } else {
        setStorageWarning('');
      }
      return next;
    });
    setActiveResultId(result.id);
    setActiveTab('history');
  };

  const handleUpdateResult = (updated: ScanResult) => {
    setHistory((prev) => {
      const next = prev.map((item) => (item.id === updated.id ? updated : item));
      saveHistory(next);
      return next;
    });
  };

  const handleDeleteResult = (resultId: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== resultId);
      saveHistory(next);
      return next;
    });
    if (activeResultId === resultId) {
      setActiveResultId(null);
    }
  };

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab !== 'history') {
      setActiveResultId(null);
    }
  };

  const activeResult = activeResultId
    ? history.find((item) => item.id === activeResultId) || null
    : null;

  const activeResultExam = activeResult
    ? exams.find((e) => e.id === activeResult.examId)
    : undefined;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col print:bg-white print:min-h-0">
      {/* Header Top Bar (Clean 3-Zone Contract on Desktop, Compact Static Bar on Mobile) */}
      <header className="bg-white border-b border-slate-200 md:sticky md:top-0 md:z-30 print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          <a
            href="#scan"
            onClick={(e) => {
              e.preventDefault();
              switchTab('scan');
            }}
            className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ScanNilai AI
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => switchTab('scan')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeTab === 'scan'
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Pindai Kamera
            </button>
            <button
              type="button"
              onClick={() => switchTab('master')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeTab === 'master'
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Kunci Jawaban
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveResultId(null);
                setActiveTab('history');
              }}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 tabular-nums ${
                activeTab === 'history'
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Riwayat ({history.length})
            </button>
          </nav>

          <div className="hidden md:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => switchTab('scan')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Mulai Pindai
            </button>
          </div>
        </div>
      </header>

      {/* Konten Utama */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-24 md:pb-12 print:max-w-none print:p-0">
        {storageWarning && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900"
          >
            {storageWarning}
          </div>
        )}

        {activeTab === 'scan' && (
          <ScanView
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExamId={setSelectedExamId}
            onGoToMasterData={() => switchTab('master')}
            onScanComplete={handleScanComplete}
          />
        )}

        {activeTab === 'master' && (
          <MasterDataView
            exams={exams}
            selectedExamId={selectedExamId}
            onSaveExam={handleSaveExam}
            onDeleteExam={handleDeleteExam}
            onSelectForScan={(examId) => {
              setSelectedExamId(examId);
              switchTab('scan');
            }}
          />
        )}

        {activeTab === 'history' && activeResult && (
          <ResultDetailView
            result={activeResult}
            examPackage={activeResultExam}
            onUpdateResult={handleUpdateResult}
            onBackToHistory={() => setActiveResultId(null)}
            onScanNext={() => {
              setSelectedExamId(activeResult.examId);
              switchTab('scan');
            }}
          />
        )}

        {activeTab === 'history' && !activeResult && (
          <HistoryView
            history={history}
            exams={exams}
            onOpenResult={(id) => setActiveResultId(id)}
            onDeleteResult={handleDeleteResult}
            onGoToScan={() => switchTab('scan')}
          />
        )}
      </main>

      {/* Bottom Tab Bar Mobile (Thumb Zone Ergonomis Satu Tangan) */}
      <nav
        aria-label="Navigasi seluler"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe print:hidden"
      >
        <div className="grid grid-cols-3 h-16 items-center">
          <button
            type="button"
            onClick={() => switchTab('scan')}
            className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'scan' ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <ScanLine className="w-5 h-5" strokeWidth={activeTab === 'scan' ? 2.4 : 1.9} />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Pindai
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('master')}
            className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'master' ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-5 h-5" strokeWidth={activeTab === 'master' ? 2.4 : 1.9} />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Kunci Jawaban
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveResultId(null);
              setActiveTab('history');
            }}
            className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'history' ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="w-5 h-5" strokeWidth={activeTab === 'history' ? 2.4 : 1.9} />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
              Riwayat ({history.length})
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}
