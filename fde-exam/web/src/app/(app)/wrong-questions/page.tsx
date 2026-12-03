import Link from "next/link";
import { getPageUser } from "@/lib/page-auth";
import { listWrongQuestions } from "@/lib/wrong-questions";

export const dynamic = "force-dynamic";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function typeLabel(type: string) {
  return type === "MULTIPLE" ? "多选题" : "单选题";
}

export default async function WrongQuestionsPage() {
  const user = await getPageUser();
  const questions = await listWrongQuestions(user.id);

  const totalWrong = questions.reduce((sum, item) => sum + item.wrongCount, 0);
  const chapterCount = new Set(
    questions.map((item) => item.chapterTitle).filter(Boolean),
  ).size;

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Review · Wrong Questions</div>
          <h1>错题集合</h1>
          <p>
            汇总历次已交卷考试中的错题。练习时每题点“确认答案”会立即显示对错、正确答案和解析。
          </p>
        </div>
        {questions.length > 0 ? (
          <Link className="btn btn-primary" href="/wrong-questions/practice">
            开始练习
          </Link>
        ) : null}
      </div>

      <div className="grid grid-4" style={{ marginBottom: 22 }}>
        <div className="stat">
          <div className="stat-label">错题数量</div>
          <div className="stat-value">{questions.length}</div>
          <div className="stat-hint">去重后的题目数</div>
        </div>
        <div className="stat">
          <div className="stat-label">累计错次</div>
          <div className="stat-value">{totalWrong}</div>
          <div className="stat-hint">历次考试中的错误作答次数</div>
        </div>
        <div className="stat">
          <div className="stat-label">涉及章节</div>
          <div className="stat-value">{chapterCount}</div>
          <div className="stat-hint">有错题的章节数</div>
        </div>
        <div className="stat">
          <div className="stat-label">练习方式</div>
          <div className="stat-value" style={{ fontSize: 22 }}>
            即时反馈
          </div>
          <div className="stat-hint">确认后立即看答案与解析</div>
        </div>
      </div>

      {questions.length === 0 ? (
        <div className="card empty">
          <h3>还没有错题</h3>
          <p>完成一次模拟考试并交卷后，答错的题目会自动汇总到这里。</p>
          <Link className="btn btn-primary" href="/">
            去参加模拟考试
          </Link>
        </div>
      ) : (
        <div>
          {questions.map((item, index) => (
            <article className="review-item wrong" key={item.questionId}>
              <div className="review-head">
                <div className="question-meta" style={{ marginBottom: 0 }}>
                  <span className="badge badge-blue">第 {index + 1} 题</span>
                  <span className="badge badge-gray">{typeLabel(item.type)}</span>
                  {item.chapterTitle ? (
                    <span className="badge badge-gray">{item.chapterTitle}</span>
                  ) : null}
                  {item.sourcePage ? (
                    <span className="badge badge-gray">PDF 第 {item.sourcePage} 页</span>
                  ) : null}
                </div>
                <span className="badge badge-red">错 {item.wrongCount} 次</span>
              </div>

              <div style={{ fontWeight: 650, fontSize: 16, whiteSpace: "pre-wrap" }}>
                {item.stem}
              </div>

              <div className="tiny muted" style={{ marginTop: 8 }}>
                最近错误：{formatDate(item.lastWrongAt)}
              </div>

              <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                <Link
                  className="btn btn-primary btn-sm"
                  href={`/wrong-questions/practice?start=${item.questionId}`}
                >
                  练这道
                </Link>
                <Link
                  className="btn btn-outline btn-sm"
                  href={`/records/${item.lastAttemptId}`}
                >
                  查看原卷
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
