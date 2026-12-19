export type QuestionType = 'pg';
export type PgOptionCount = 3 | 4 | 5;
export type WeightMode = 'auto' | 'custom';
export type ConfidenceLevel = 'tinggi' | 'sedang' | 'rendah';

export interface QuestionKey {
  number: number;
  type: QuestionType;
  correctAnswer: string;
  weight: number;
}

export interface ExamPackage {
  id: string;
  title: string;
  subject: string;
  choiceCount?: PgOptionCount;
  weightMode: WeightMode;
  questions: QuestionKey[];
  createdAt: string;
  updatedAt: string;
}

export interface GradedAnswerItem {
  questionNumber: number;
  type: QuestionType;
  studentAnswer: string;
  correctAnswer: string;
  weight: number;
  isCorrect: boolean;
  confidence: ConfidenceLevel;
  aiNote: string;
  manuallyEdited?: boolean;
}

export interface ScanResult {
  id: string;
  examId: string;
  examTitle: string;
  studentName: string;
  studentId: string;
  scannedAt: string;
  score: number;
  earnedPoints: number;
  totalPoints: number;
  correctCount: number;
  totalQuestions: number;
  overallNotes: string;
  answers: GradedAnswerItem[];
  thumbnailDataUrl?: string;
}

export interface ApiGradeResponse {
  detectedStudentName: string;
  detectedStudentId: string;
  overallNotes: string;
  answers: Array<{
    questionNumber: number;
    studentAnswer: string;
    isCorrect: boolean;
    confidence: ConfidenceLevel;
    aiNote: string;
  }>;
}
