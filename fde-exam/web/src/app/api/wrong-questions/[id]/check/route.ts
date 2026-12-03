import { z } from "zod";
import { requireSessionUser } from "@/lib/auth";
import { errorResponse, ok, readJson } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { gradeItem, normalizeAnswer } from "@/lib/grading";
import { parseAnswer, parseOptions } from "@/lib/json";

const schema = z.object({
  selected: z.array(z.string()).max(6),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireSessionUser();
    const { id } = await context.params;
    const body = schema.parse(await readJson(request));

    const wrong = await prisma.attemptQuestion.findFirst({
      where: {
        questionId: id,
        isCorrect: false,
        attempt: { userId: user.id, status: "SUBMITTED" },
      },
      select: { id: true },
    });
    if (!wrong) {
      throw new ApiError("NOT_FOUND", "错题不存在", 404);
    }

    const question = await prisma.question.findUnique({
      where: { id },
      select: {
        type: true,
        optionsJson: true,
        answerJson: true,
        explanation: true,
        evidenceQuote: true,
        sourcePage: true,
        knowledgePoint: true,
        chapter: { select: { title: true } },
      },
    });
    if (!question) {
      throw new ApiError("NOT_FOUND", "题目不存在或已被删除", 404);
    }

    const validKeys = new Set(
      parseOptions(question.optionsJson).map((option) => option.key),
    );
    const selected = normalizeAnswer(
      body.selected.filter((key) => validKeys.has(key)),
    );
    if (selected.length !== body.selected.length) {
      throw new ApiError("VALIDATION_ERROR", "选项非法", 400);
    }
    if (question.type === "SINGLE" && selected.length > 1) {
      throw new ApiError("VALIDATION_ERROR", "单选题只能选择一个选项", 400);
    }

    const answer = normalizeAnswer(parseAnswer(question.answerJson));
    const result = gradeItem({
      type: question.type,
      selected,
      correct: answer,
      maxScore: 1,
    });

    return ok({
      isCorrect: result.isCorrect,
      answer,
      explanation: question.explanation,
      evidenceQuote: question.evidenceQuote,
      sourcePage: question.sourcePage,
      knowledgePoint: question.knowledgePoint,
      chapterTitle: question.chapter?.title ?? null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
