-- 批量通过所有待审核题目（PostgreSQL）
-- 数据库：fde-exam
--
-- 用法：
--   psql "postgresql://postgres:postgres@localhost:6888/fde-exam" \
--        -f scripts/approve-pending-questions.sql
--
-- 只想通过某个批次时，把最后 UPDATE 的 WHERE 改成：
--   WHERE status = 'PENDING_REVIEW' AND "promptVersion" = 'v2';

BEGIN;

-- 保留一份变更前的快照，方便回滚。
CREATE TABLE IF NOT EXISTS questions_pending_review_backup AS
SELECT id,
       status,
       "reviewedBy",
       "reviewedAt",
       "reviewNote",
       "updatedAt"
FROM questions
WHERE status = 'PENDING_REVIEW';

UPDATE questions
SET status         = 'APPROVED',
    "reviewedBy"   = 'sql-bulk-approve',
    "reviewedAt"   = now(),
    "reviewNote"   = 'SQL 批量通过',
    "rejectReason" = NULL,
    "updatedAt"    = now()
WHERE status = 'PENDING_REVIEW';

COMMIT;

-- 执行结果
SELECT status, count(*) AS n
FROM questions
GROUP BY status
ORDER BY status;
