import type { ExamPackage, GradedAnswerItem, QuestionKey } from '../types';

export interface ScoreSummary {
  score: number;
  earnedPoints: number;
  totalPoints: number;
  correctCount: number;
  totalQuestions: number;
}

export function getEffectiveWeight(
  question: Pick<QuestionKey, 'weight'>,
  totalQuestions: number,
  weightMode: ExamPackage['weightMode']
): number {
  if (weightMode === 'auto') {
    return totalQuestions > 0 ? Math.round((100 / totalQuestions) * 100) / 100 : 0;
  }
  return Math.max(0, Number(question.weight) || 0);
}

export function calculateScoreSummary(
  answers: Pick<GradedAnswerItem, 'isCorrect' | 'weight'>[],
  weightMode: ExamPackage['weightMode'] = 'custom'
): ScoreSummary {
  const totalQuestions = answers.length;
  if (totalQuestions === 0) {
    return {
      score: 0,
      earnedPoints: 0,
      totalPoints: 0,
      correctCount: 0,
      totalQuestions: 0,
    };
  }

  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;

  for (const ans of answers) {
    const w = weightMode === 'auto' ? 100 / totalQuestions : Math.max(0, Number(ans.weight) || 0);
    totalPoints += w;
    if (ans.isCorrect) {
      correctCount += 1;
      earnedPoints += w;
    }
  }

  const normalizedScore =
    weightMode === 'auto'
      ? (correctCount / totalQuestions) * 100
      : totalPoints > 0
        ? (earnedPoints / totalPoints) * 100
        : 0;

  return {
    score: Math.round(normalizedScore * 10) / 10,
    earnedPoints: Math.round(earnedPoints * 10) / 10,
    totalPoints: Math.round(totalPoints * 10) / 10,
    correctCount,
    totalQuestions,
  };
}

export function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function checkAnswerLocally(
  studentAnswer: string,
  correctAnswer: string,
  type: QuestionKey['type']
): boolean {
  const s = studentAnswer.trim().toLowerCase();
  const c = correctAnswer.trim().toLowerCase();
  if (!s || s === '-') return false;
  if (type === 'pg') {
    return s === c;
  }
  if (type === 'bs') {
    const normalizeBs = (val: string) => {
      if (val === 'b' || val === 'benar' || val === 't' || val === 'true') return 'benar';
      if (val === 's' || val === 'salah' || val === 'f' || val === 'false') return 'salah';
      return val;
    };
    return normalizeBs(s) === normalizeBs(c);
  }
  return s.replace(/\s+/g, ' ') === c.replace(/\s+/g, ' ');
}
