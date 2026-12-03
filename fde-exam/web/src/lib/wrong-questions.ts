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
  type: string;
  stem: string;
  optionsJson: string;
  chapterTitle: string | null;
  knowledgePoint: string | null;
  sourcePage: number | null;
  attempt: {
    id: string;
    submittedAt: Date | null;
  };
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
      type: true,
      stem: true,
      optionsJson: true,
      chapterTitle: true,
      knowledgePoint: true,
      sourcePage: true,
      attempt: { select: { id: true, submittedAt: true } },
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
    if (!questionId) continue;
    const existing = byQuestion.get(questionId);
    if (existing) {
      existing.wrongCount += 1;
      continue;
    }
    byQuestion.set(questionId, {
      questionId,
      type: item.type,
      stem: item.stem,
      options: parseOptions(item.optionsJson),
      chapterTitle: item.chapterTitle,
      knowledgePoint: item.knowledgePoint,
      sourcePage: item.sourcePage,
      wrongCount: 1,
      lastWrongAt: (item.attempt.submittedAt ?? new Date()).toISOString(),
      lastAttemptId: item.attempt.id,
    });
  }

  return [...byQuestion.values()];
}
