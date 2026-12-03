"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { WrongQuestion } from "@/lib/wrong-questions";

type CheckResult = {
  isCorrect: boolean;
  answer: string[];
  explanation: string | null;
  evidenceQuote: string | null;
  sourcePage: number | null;
  chapterTitle: string | null;
  knowledgePoint: string | null;
};

function typeLabel(type: string) {
  return type === "MULTIPLE" ? "多选题" : "单选题";
}

export function WrongQuestionPractice({
  questions,
  startIndex,
}: {
  questions: WrongQuestion[];
  startIndex: number;
}) {
  const [index, setIndex] = useState(
    Math.min(Math.max(startIndex, 0), Math.max(0, questions.length - 1)),
  );
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);

  const item = questions[index];
  const selected = item ? selections[item.questionId] || [] : [];
  const result = item ? results[item.questionId] || null : null;

  const answeredCount = Object.keys(results).length;
  const correctCount = useMemo(
    () => Object.values(results).filter((entry) => entry.isCorrect).length,
    [results],
  );
  const percent = answeredCount
    ? Math.round((correctCount / answeredCount) * 100)
    : 0;

  if (!item) {
    return (
      <main className="page">
        <div className="card empty">
          <h3>没有可练习的错题</h3>
          <Link className="btn btn-primary" href="/wrong-questions">
            返回错题集合
          </Link>
        </div>
      </main>
    );
  }

  function choose(key: string) {
    if (result) return;
    setSelections((previous) => {
      const current = previous[item.questionId] || [];
      const next =
        item.type === "SINGLE"
          ? [key]
          : current.includes(key)
            ? current.filter((value) => value !== key)
            : [...current, key];
      return { ...previous, [item.questionId]: next };
    });
    setError("");
  }

  async function confirmAnswer() {
    if (selected.length === 0) {
      setError("请先选择答案");
      return;
    }
    setChecking(true);
    setError("");
    try {
      const response = await fetch(
        `/api/wrong-questions/${encodeURIComponent(item.questionId)}/check`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ selected }),
        },
      );
      const json = await response.json();
      if (!response.ok || !json.ok) {
        setError(json?.error?.message || "判定失败，请重试");
        return;
      }
      setResults((previous) => ({
        ...previous,
        [item.questionId]: json.data as CheckResult,
      }));
    } catch {
      setError("网络错误，判定失败，请重试");
    } finally {
      setChecking(false);
    }
  }

  function nextQuestion() {
    if (index >= questions.length - 1) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
    setError("");
  }

  function restart() {
    setIndex(0);
    setSelections({});
    setResults({});
    setChecking(false);
    setError("");
    setFinished(false);
  }

  if (finished) {
    return (
      <main className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">Review · Complete</div>
            <h1>练习完成</h1>
            <p>本次练习结果不会被记录为一次考试。</p>
          </div>
          <Link className="btn btn-outline" href="/wrong-questions">
            返回错题集合
          </Link>
        </div>

        <div className="card" style={{ padding: 36, textAlign: "center" }}>
          <div className="eyebrow">Wrong Questions Review</div>
          <h2 style={{ fontSize: 28, margin: "8px 0" }}>
            本次练习 {answeredCount} 题，答对 {correctCount} 题
          </h2>
          <p className="muted">
            正确率 {percent}% · 题库中共有 {questions.length} 道错题可练习
          </p>
          <div
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              marginTop: 20,
              flexWrap: "wrap",
            }}
          >
            <button className="btn btn-primary" onClick={restart}>
              再练一次
            </button>
            <Link className="btn btn-outline" href="/wrong-questions">
              返回错题集合
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Review · Wrong Questions</div>
          <h1>错题练习</h1>
          <p>
            第 {index + 1} / {questions.length} 题 · 本题累计错 {item.wrongCount} 次
          </p>
        </div>
        <Link className="btn btn-outline" href="/wrong-questions">
          返回错题集合
        </Link>
      </div>

      {error ? <div className="alert alert-error">{error}</div> : null}

      <div className="exam-layout">
        <section>
          <div className="question-card">
            <div className="question-meta">
              <span className="badge badge-blue">
                第 {index + 1} / {questions.length} 题
              </span>
              <span className="badge badge-gray">{typeLabel(item.type)}</span>
              <span className="badge badge-red">错 {item.wrongCount} 次</span>
              {item.chapterTitle ? (
                <span className="badge badge-gray">{item.chapterTitle}</span>
              ) : null}
              {item.sourcePage ? (
                <span className="badge badge-gray">PDF 第 {item.sourcePage} 页</span>
              ) : null}
            </div>

            <h2 className="question-stem">{item.stem}</h2>

            <div className="option-list">
              {item.options.map((option) => {
                const isChosen = selected.includes(option.key);
                const isAnswer = result?.answer.includes(option.key) ?? false;
                const classes = ["option"];
                if (!result && isChosen) classes.push("selected");
                if (result && isAnswer) classes.push("correct");
                if (result && isChosen && !isAnswer) classes.push("wrong");
                return (
                  <button
                    type="button"
                    key={option.key}
                    className={classes.join(" ")}
                    onClick={() => choose(option.key)}
                    aria-pressed={isChosen}
                    disabled={!!result}
                  >
                    <span className="option-key">{option.key}</span>
                    <span className="option-text">{option.content}</span>
                  </button>
                );
              })}
            </div>

            {item.type === "MULTIPLE" ? (
              <div className="tiny muted" style={{ marginTop: 10 }}>
                多选题：可选择多个选项，全部选对才算正确。
              </div>
            ) : null}

            {result ? (
              <div style={{ marginTop: 18 }}>
                <div
                  className="review-head"
                  style={{ marginBottom: 8, alignItems: "center" }}
                >
                  <span
                    className={`badge ${result.isCorrect ? "badge-green" : "badge-red"}`}
                  >
                    {result.isCorrect ? "回答正确" : "回答错误"}
                  </span>
                  <span className="small muted">
                    正确答案：<strong>{result.answer.join("、")}</strong>
                  </span>
                </div>
                <div className="explain" style={{ whiteSpace: "pre-wrap" }}>
                  <strong>解析：</strong>
                  {result.explanation || "暂无解析"}
                </div>
                {result.evidenceQuote ? (
                  <div className="explain" style={{ whiteSpace: "pre-wrap" }}>
                    <strong>原文依据：</strong>
                    {result.evidenceQuote}
                    {result.sourcePage ? `（PDF 第 ${result.sourcePage} 页）` : ""}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="exam-actions">
              <div className="tiny muted">
                {result
                  ? result.isCorrect
                    ? "这道题已答对，继续巩固下一道。"
                    : "对照解析理解后，再进入下一道错题。"
                  : "选择答案后点击“确认答案”，会立即显示结果和解析。"}
              </div>
              <div className="exam-actions-right">
                {result ? (
                  <button className="btn btn-primary" onClick={nextQuestion}>
                    {index >= questions.length - 1 ? "完成练习" : "下一题"}
                  </button>
                ) : (
                  <button
                    className="btn btn-primary"
                    onClick={confirmAnswer}
                    disabled={checking}
                  >
                    {checking ? "判定中..." : "确认答案"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="exam-side">
          <div className="card">
            <div className="stat-label">本次练习</div>
            <div style={{ display: "flex", gap: 22, marginTop: 8 }}>
              <div>
                <div
                  className="stat-value"
                  style={{ fontSize: 28, color: "var(--success)" }}
                >
                  {correctCount}
                </div>
                <div className="tiny muted">答对</div>
              </div>
              <div>
                <div
                  className="stat-value"
                  style={{ fontSize: 28, color: "var(--danger)" }}
                >
                  {answeredCount - correctCount}
                </div>
                <div className="tiny muted">答错</div>
              </div>
            </div>
            <div className="tiny muted" style={{ marginTop: 10 }}>
              已练习 {answeredCount} / {questions.length} 题
            </div>
          </div>

          <div className="card">
            <div className="card-head" style={{ marginBottom: 10 }}>
              <h3>错题列表</h3>
            </div>
            <div className="qnav-grid">
              {questions.map((entry, entryIndex) => {
                const outcome = results[entry.questionId];
                const classes = [
                  "qnav-item",
                  outcome ? (outcome.isCorrect ? "correct" : "wrong") : "",
                  !outcome && (selections[entry.questionId] || []).length > 0
                    ? "answered"
                    : "",
                  entryIndex === index ? "current" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button
                    key={entry.questionId}
                    className={classes}
                    onClick={() => {
                      setIndex(entryIndex);
                      setError("");
                    }}
                    title={`第 ${entryIndex + 1} 题`}
                  >
                    {entryIndex + 1}
                  </button>
                );
              })}
            </div>
            <div className="tiny muted" style={{ marginTop: 10 }}>
              绿色为答对，红色为答错，蓝色为当前题。
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
