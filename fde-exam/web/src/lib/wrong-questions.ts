import { prisma } from "@/lib/db";
import { parseOptions, type Option } from "@/lib/json";

export type WrongQuestion = {
  questionId: string;
  type: string;
  stem: string;
  options: Option[];
  chapterTitle: string | null;
  knowledgePoint: string | null;
  sourcePage: number | null;
  wrongCount: number;
  lastWrongAt: string;
  lastAttemptId: string;
};

type WrongItem = {
  questionId: string | null;
  attempt: {
    id: string;
    submittedAt: Date | null;
  };
  question: {
    type: string;
    stem: string;
    optionsJson: string;
    knowledgePoint: string | null;
    sourcePage: number | null;
    chapter: { title: string } | null;
  } | null;
};

/**
 * Collect distinct questions the user got wrong in submitted exams.
 * The collection is derived from AttemptQuestion so it always reflects
 * the latest graded papers without keeping a second copy of the data.
 */
export async function listWrongQuestions(userId: string): Promise<WrongQuestion[]> {
  const items = (await prisma.attemptQuestion.findMany({
    where: {
      isCorrect: false,
      questionId: { not: null },
      attempt: { userId, status: "SUBMITTED" },
    },
    select: {
      questionId: true,
      attempt: { select: { id: true, submittedAt: true } },
      // Use the current question content, not the shuffled snapshot from the
      // exam paper: the practice check endpoint grades against this same row,
      // so option letters must stay consistent with what is displayed.
      question: {
        select: {
          type: true,
          stem: true,
          optionsJson: true,
          knowledgePoint: true,
          sourcePage: true,
          chapter: { select: { title: true } },
        },
      },
    },
  })) as WrongItem[];

  items.sort((left, right) => {
    const a = left.attempt.submittedAt?.getTime() ?? 0;
    const b = right.attempt.submittedAt?.getTime() ?? 0;
    return b - a;
  });

  const byQuestion = new Map<string, WrongQuestion>();
  for (const item of items) {
    const questionId = item.questionId;
    const question = item.question;
    if (!questionId || !question) continue;
    const existing = byQuestion.get(questionId);
    if (existing) {
      existing.wrongCount += 1;
      continue;
    }
    byQuestion.set(questionId, {
      questionId,
      type: question.type,
      stem: question.stem,
      options: parseOptions(question.optionsJson),
      chapterTitle: question.chapter?.title ?? null,
      knowledgePoint: question.knowledgePoint,
      sourcePage: question.sourcePage,
      wrongCount: 1,
      lastWrongAt: (item.attempt.submittedAt ?? new Date()).toISOString(),
      lastAttemptId: item.attempt.id,
    });
  }

  return [...byQuestion.values()];
}
