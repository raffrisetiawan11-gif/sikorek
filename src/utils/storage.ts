import type { ExamPackage, ScanResult } from '../types';

const EXAMS_STORAGE_KEY = 'scannilai_exams_v1';
const HISTORY_STORAGE_KEY = 'scannilai_history_v1';

const DEFAULT_EXAMS: ExamPackage[] = [
  {
    id: 'demo-mtk-7-uh1',
    title: 'Matematika Kelas 7 - UH 1',
    subject: 'Bilangan Bulat & Pecahan',
    weightMode: 'auto',
    createdAt: '2026-03-01T08:00:00.000Z',
    updatedAt: '2026-03-01T08:00:00.000Z',
    questions: [
      { number: 1, type: 'pg', correctAnswer: 'A', weight: 10 },
      { number: 2, type: 'pg', correctAnswer: 'C', weight: 10 },
      { number: 3, type: 'pg', correctAnswer: 'B', weight: 10 },
      { number: 4, type: 'pg', correctAnswer: 'D', weight: 10 },
      { number: 5, type: 'pg', correctAnswer: 'A', weight: 10 },
      { number: 6, type: 'bs', correctAnswer: 'Benar', weight: 10 },
      { number: 7, type: 'bs', correctAnswer: 'Salah', weight: 10 },
      { number: 8, type: 'isian', correctAnswer: '24', weight: 10 },
      { number: 9, type: 'isian', correctAnswer: '-15', weight: 10 },
      { number: 10, type: 'isian', correctAnswer: '3/4', weight: 10 },
    ],
  },
  {
    id: 'demo-ipa-8-gaya',
    title: 'IPA Kelas 8 - Bab Gaya & Gerak',
    subject: 'Ilmu Pengetahuan Alam',
    weightMode: 'custom',
    createdAt: '2026-03-02T09:00:00.000Z',
    updatedAt: '2026-03-02T09:00:00.000Z',
    questions: [
      { number: 1, type: 'pg', correctAnswer: 'B', weight: 15 },
      { number: 2, type: 'pg', correctAnswer: 'D', weight: 15 },
      { number: 3, type: 'pg', correctAnswer: 'A', weight: 15 },
      { number: 4, type: 'pg', correctAnswer: 'C', weight: 15 },
      { number: 5, type: 'isian', correctAnswer: 'Newton', weight: 20 },
      { number: 6, type: 'isian', correctAnswer: '20 m/s', weight: 20 },
    ],
  },
];

export function loadExams(): ExamPackage[] {
  try {
    const raw = localStorage.getItem(EXAMS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(EXAMS_STORAGE_KEY, JSON.stringify(DEFAULT_EXAMS));
      return DEFAULT_EXAMS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_EXAMS;
  } catch {
    return DEFAULT_EXAMS;
  }
}

export function saveExams(exams: ExamPackage[]): boolean {
  try {
    localStorage.setItem(EXAMS_STORAGE_KEY, JSON.stringify(exams));
    return true;
  } catch {
    return false;
  }
}

export function loadHistory(): ScanResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(history: ScanResult[]): { ok: boolean; trimmed?: boolean } {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    return { ok: true };
  } catch {
    // Jika kuota localStorage penuh oleh thumbnail foto, hapus thumbnail dari entri lama
    try {
      const stripped = history.map((item, idx) =>
        idx >= 5 ? { ...item, thumbnailDataUrl: undefined } : item
      );
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(stripped));
      return { ok: true, trimmed: true };
    } catch {
      try {
        const noImages = history.map((item) => ({ ...item, thumbnailDataUrl: undefined }));
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(noImages));
        return { ok: true, trimmed: true };
      } catch {
        return { ok: false };
      }
    }
  }
}
