import type { ExamPackage, GradedAnswerItem, PgOptionCount, QuestionKey } from '../types';

const ALL_PG_OPTIONS = ['A', 'B', 'C', 'D', 'E'];

export function getPgOptions(choiceCount?: PgOptionCount | number): string[] {
  const count = choiceCount === 3 || choiceCount === 4 || choiceCount === 5 ? choiceCount : 5;
  return ALL_PG_OPTIONS.slice(0, count);
}

export function formatPgRangeLabel(choiceCount?: PgOptionCount | number): string {
  const opts = getPgOptions(choiceCount);
  return `A–${opts[opts.length - 1]}`;
}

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
  _type?: QuestionKey['type']
): boolean {
  const s = studentAnswer.trim().toUpperCase();
  const c = correctAnswer.trim().toUpperCase();
  if (!s || s === '-') return false;
  return s === c;
}
