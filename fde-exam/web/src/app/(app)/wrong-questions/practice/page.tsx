import Link from "next/link";
import { getPageUser } from "@/lib/page-auth";
import { listWrongQuestions } from "@/lib/wrong-questions";
import { WrongQuestionPractice } from "@/components/WrongQuestionPractice";

export const dynamic = "force-dynamic";

export default async function WrongQuestionPracticePage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  const user = await getPageUser();
  const params = await searchParams;
  const questions = await listWrongQuestions(user.id);

  if (questions.length === 0) {
    return (
      <main className="page">
        <div className="card empty">
          <h3>还没有可练习的错题</h3>
          <p>完成一次模拟考试并交卷后，答错的题目会自动汇总到这里。</p>
          <Link className="btn btn-primary" href="/">
            去参加模拟考试
          </Link>
        </div>
      </main>
    );
  }

  const startIndex = Math.max(
    0,
    questions.findIndex((item) => item.questionId === params.start),
  );

  return (
    <WrongQuestionPractice questions={questions} startIndex={startIndex} />
  );
}
