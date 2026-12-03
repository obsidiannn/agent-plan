from __future__ import annotations

import sqlite3
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from fde_exam_gen.repository import _psycopg_url

# Parent tables must be copied before their children so foreign keys hold.
TABLE_ORDER = (
    "users",
    "source_docs",
    "chapters",
    "source_chunks",
    "generation_runs",
    "questions",
    "question_candidates",
    "exam_attempts",
    "attempt_questions",
)

# Tables needed to keep the wrong-question collection in sync when the old
# SQLite app kept receiving new exam data after the initial migration.
SYNC_TABLE_ORDER = ("users", "exam_attempts", "attempt_questions")


def _destination_columns(conn: psycopg.Connection, table: str) -> dict[str, str]:
    rows = conn.execute(
        "SELECT column_name, data_type FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = %s",
        (table,),
    ).fetchall()
    return {row["column_name"]: row["data_type"] for row in rows}


def _valid_or_none(
    conn: psycopg.Connection, value: str | None, table: str
) -> str | None:
    if value is None:
        return None
    exists = conn.execute(
        f'SELECT 1 FROM "{table}" WHERE id = %s', (value,)
    ).fetchone()
    return value if exists else None


def _convert_row(row: dict, column_types: dict[str, str]) -> tuple:
    values = []
    for column, value in row.items():
        if column_types.get(column) == "boolean" and value is not None:
            value = bool(value)
        values.append(value)
    return tuple(values)


def migrate_sqlite(
    sqlite_path: Path,
    database_url: str,
    *,
    truncate: bool = False,
) -> dict:
    if not sqlite_path.exists():
        raise FileNotFoundError(f"SQLite 数据库不存在：{sqlite_path}")

    source = sqlite3.connect(str(sqlite_path))
    source.row_factory = sqlite3.Row
    target = psycopg.connect(_psycopg_url(database_url), row_factory=dict_row)

    copied: dict[str, int] = {}
    try:
        if truncate:
            joined = ", ".join(f'"{table}"' for table in reversed(TABLE_ORDER))
            target.execute(f"TRUNCATE {joined} RESTART IDENTITY CASCADE")
            target.commit()

        for table in TABLE_ORDER:
            source_columns = [
                row["name"]
                for row in source.execute(f"PRAGMA table_info({table})").fetchall()
            ]
            if not source_columns:
                raise RuntimeError(f"SQLite 中缺少表：{table}")

            column_types = _destination_columns(target, table)
            if not column_types:
                raise RuntimeError(
                    f"PostgreSQL 中缺少表：{table}，请先执行 prisma migrate deploy"
                )

            columns = [column for column in source_columns if column in column_types]
            if not columns:
                raise RuntimeError(f"表 {table} 没有任何同名字段可迁移")

            quoted = ", ".join(f'"{column}"' for column in columns)
            placeholders = ", ".join("%s" for _ in columns)
            rows = source.execute(f'SELECT {quoted} FROM "{table}"').fetchall()
            payload = []
            for row in rows:
                record = {column: row[column] for column in columns}
                if table == "question_candidates":
                    # SQLite did not enforce foreign keys; older cleanup runs
                    # may have left candidates pointing at deleted runs.
                    record["runId"] = _valid_or_none(
                        target, record.get("runId"), "generation_runs"
                    )
                    record["questionId"] = _valid_or_none(
                        target, record.get("questionId"), "questions"
                    )
                payload.append(_convert_row(record, column_types))
            if payload:
                with target.cursor() as cursor:
                    cursor.executemany(
                        f'INSERT INTO "{table}" ({quoted}) VALUES ({placeholders})',
                        payload,
                    )
            copied[table] = len(payload)

        target.commit()
    except Exception:
        target.rollback()
        raise
    finally:
        target.close()
        source.close()

    return copied


def sync_sqlite(
    sqlite_path: Path,
    database_url: str,
    *,
    tables: list[str] | None = None,
) -> dict:
    """Copy rows missing from PostgreSQL without overwriting newer data.

    This is intentionally merge-only: rows already present in PostgreSQL are
    left untouched, so exam data created after the migration is preserved.
    """
    if not sqlite_path.exists():
        raise FileNotFoundError(f"SQLite 数据库不存在：{sqlite_path}")

    requested = list(tables or SYNC_TABLE_ORDER)
    unknown = set(requested) - set(TABLE_ORDER)
    if unknown:
        raise ValueError(f"不支持同步的表：{', '.join(sorted(unknown))}")
    ordered = [table for table in TABLE_ORDER if table in requested]

    source = sqlite3.connect(str(sqlite_path))
    source.row_factory = sqlite3.Row
    target = psycopg.connect(_psycopg_url(database_url), row_factory=dict_row)

    inserted: dict[str, int] = {}
    try:
        for table in ordered:
            source_columns = [
                row["name"]
                for row in source.execute(f"PRAGMA table_info({table})").fetchall()
            ]
            if not source_columns:
                raise RuntimeError(f"SQLite 中缺少表：{table}")

            column_types = _destination_columns(target, table)
            if not column_types:
                raise RuntimeError(
                    f"PostgreSQL 中缺少表：{table}，请先执行 prisma migrate deploy"
                )

            columns = [column for column in source_columns if column in column_types]
            if not columns:
                raise RuntimeError(f"表 {table} 没有任何同名字段可同步")

            existing_ids = {
                row["id"] for row in target.execute(f'SELECT id FROM "{table}"')
            }
            existing_usernames = (
                {
                    row["username"]
                    for row in target.execute("SELECT username FROM users")
                }
                if table == "users"
                else set()
            )
            valid_user_ids = {
                row["id"]
                for row in target.execute('SELECT id FROM users')
            }
            valid_question_ids = {
                row["id"]
                for row in target.execute('SELECT id FROM questions')
            }
            valid_attempt_ids = {
                row["id"]
                for row in target.execute('SELECT id FROM exam_attempts')
            }

            quoted = ", ".join(f'"{column}"' for column in columns)
            placeholders = ", ".join("%s" for _ in columns)
            rows = source.execute(f'SELECT {quoted} FROM "{table}"').fetchall()
            payload: list[tuple] = []
            for row in rows:
                record = {column: row[column] for column in columns}
                if record.get("id") in existing_ids:
                    continue
                if table == "users":
                    if record.get("username") in existing_usernames:
                        continue
                elif table == "exam_attempts":
                    if record.get("userId") not in valid_user_ids:
                        continue
                elif table == "attempt_questions":
                    if record.get("attemptId") not in valid_attempt_ids:
                        continue
                    record["questionId"] = _valid_or_none(
                        target, record.get("questionId"), "questions"
                    )
                payload.append(_convert_row(record, column_types))

            if payload:
                with target.cursor() as cursor:
                    cursor.executemany(
                        f'INSERT INTO "{table}" ({quoted}) VALUES ({placeholders}) '
                        "ON CONFLICT DO NOTHING",
                        payload,
                    )
                    inserted[table] = max(cursor.rowcount, 0)
            else:
                inserted[table] = 0

        target.commit()
    except Exception:
        target.rollback()
        raise
    finally:
        target.close()
        source.close()

    return inserted
