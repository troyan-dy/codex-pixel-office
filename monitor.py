"""Metadata-only snapshots of local Codex sessions, read-only on disk."""
from collections import defaultdict, deque
from contextlib import closing
from datetime import datetime
from functools import lru_cache
import json
from pathlib import Path
import re
import sqlite3
import time


_SQL = """
SELECT t.id, e.parent_thread_id AS parent, e.status AS edge,
       t.archived, t.agent_path, t.agent_nickname, t.updated_at,
       CASE WHEN e.parent_thread_id IS NULL THEN t.cwd END AS cwd,
       CASE WHEN h.status='inProgress' THEN (
           SELECT i.started_at_ms FROM hist.thread_items i
           WHERE i.thread_id=t.id AND i.turn_id=h.turn_id AND i.item_type='sleep'
             AND i.completed_at_ms IS NULL ORDER BY i.rollout_ordinal DESC LIMIT 1
       ) END AS timer,
       h.status, h.started_at, h.completed_at, h.rollout_byte_offset,
       CASE WHEN h.status='inProgress' THEN t.rollout_path END AS file
FROM threads t
LEFT JOIN thread_spawn_edges e ON t.id=e.child_thread_id
LEFT JOIN hist.thread_turns h ON h.rowid=(
    SELECT rowid FROM hist.thread_turns WHERE thread_id=t.id
    ORDER BY rollout_ordinal DESC LIMIT 1
)
WHERE (t.archived=0 AND COALESCE(t.thread_source,'user') NOT IN ('guardian_review','subagent'))
   OR e.parent_thread_id IS NOT NULL
"""

_ACTIONS = {
    "CommandExecution": "Работает в терминале",
    "FileChange": "Редактирует файлы",
    "ImageView": "Смотрит изображение",
    "McpToolCall": "Использует инструмент",
    "SubAgentActivity": "Координирует агентов",
    "AgentMessage": "Готовит ответ",
}


@lru_cache(maxsize=128)
def _activity(file, size, modified, offset):
    """Look at the current turn only. Never return message, tool or command contents."""
    activity, pending = "Выполняет задачу", {}
    with file.open("rb") as stream:
        start = max(0, offset, size - 196608)
        stream.seek(start)
        chunk = stream.read(196608)
    for line in chunk.split(b"\n")[:-1]:
        if not (b'"event_msg"' in line or b'"response_item"' in line):
            continue
        try:
            row = json.loads(line)
            p = row["payload"]
            kind = p["type"]
            if row["type"] == "event_msg":
                if kind == "task_started":
                    pending.clear()
                    activity = "Выполняет задачу"
                elif kind == "item_completed":
                    activity = _ACTIONS.get(p["item"]["type"], activity)
            elif row["type"] == "response_item":
                if kind == "function_call" and p.get("name") in ("wait_agent","sleep"):
                    ts = datetime.fromisoformat(row["timestamp"]).timestamp()
                    timer = p["name"] == "sleep"
                    args = json.loads(p.get("arguments") or "{}")
                    timeout = float(args.get("duration_ms" if timer else "timeout_ms") or 30000)
                    pending[p["call_id"]] = (ts + min(43200 if timer else 3600, max(10, timeout / 1000)) + 30, ts, timer)
                elif kind == "function_call_output":
                    pending.pop(p.get("call_id"), None)
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError, RecursionError):
            continue
    return activity, max(pending.values(), default=(0, 0, False))


def _state(row, sessions_dir, now):
    if row["archived"] or row["edge"] in ("closed", "disconnected", "terminated"):
        return "dead", "Отключён", False
    status = row["status"]
    if status == "completed":
        return "sleep", "Ждёт новую задачу", False
    if status in ("interrupted", "failed", "cancelled", "aborted"):
        return "dead", "Ошибка" if status == "failed" else "Работа прервана", False
    if status != "inProgress":
        return "unknown", "Нет данных", False
    last = max(row["updated_at"] or 0, row["started_at"] or 0)
    action, deadline, wait_start = "Выполняет задачу", 0, 0
    if row["timer"] and now - row["timer"]/1000 < 43230:
        return "sleep", "Ждёт таймер", row["timer"]/1000
    if row["file"] and now - last < 43230:
        try:
            file = Path(row["file"].removeprefix("\\\\?\\"))
            if (not file.anchor.startswith("\\\\") and file.suffix == ".jsonl"
                    and file.stem.endswith(row["id"]) and file.resolve().is_relative_to(sessions_dir)):
                stat = file.stat()
                last = max(last, stat.st_mtime)
                action, (deadline, wait_start, timer) = _activity(
                    file, stat.st_size, stat.st_mtime_ns, row["rollout_byte_offset"] or 0)
        except (OSError, ValueError, RuntimeError):
            pass
    if deadline > now:
        return "sleep", "Ждёт таймер" if timer else "Ждёт ответа агента", wait_start
    if now - last > 900:
        return "unknown", "Давно нет событий", False
    return "work", action, False


def _label(row):
    cwd = Path(row["cwd"] or "")
    project = cwd.name
    if (not project or re.fullmatch(r"new-chat(?:-\d+)?", project)
            or re.fullmatch(r"\d{4}-\d\d-\d\d", cwd.parent.name)):
        return "Чат · " + row["id"][-5:]
    return project[:45] + " · " + row["id"][-5:]


class Monitor:
    def __init__(self, home=None):
        self.home = Path(home) if home else Path.home() / ".codex"
        self.sessions_dir = (self.home / "sessions").resolve()

    def _rows(self):
        state = (self.home / "state_5.sqlite").as_uri() + "?mode=ro"
        history = (self.home / "thread_history_1.sqlite").as_uri() + "?mode=ro"
        with closing(sqlite3.connect(state, uri=True, timeout=1)) as db:
            db.row_factory = sqlite3.Row
            db.execute("ATTACH ? AS hist", (history,))
            db.execute("PRAGMA query_only=ON")
            return db.execute(_SQL).fetchall()

    def snapshot(self):
        now = time.time()
        children = defaultdict(list)
        for row in self._rows():
            children[row["parent"]].append(row)
        sessions = []
        for root in children[None]:
            queue, seen, agents = deque([root]), set(), []
            updated, active = 0, False
            while queue:
                row = queue.popleft()
                uid = row["id"]
                if uid in seen:
                    continue
                seen.add(uid)
                queue.extend(sorted(children.get(uid, ()), key=lambda r: r["id"]))
                state, action, wait_start = _state(row, self.sessions_dir, now)
                waiting = bool(wait_start)
                path = row["agent_path"] if row["parent"] else "/root"
                if not path or not re.fullmatch(r"/root(?:/[\w.-]+)*", path):
                    path = "/root/agent-" + uid[-5:]
                name = (row["agent_nickname"] or path.split("/")[-1])[:40]
                agents.append(dict(id=uid, parent=row["parent"], path=path,
                                   name=name if row["parent"] else "Координатор",
                                   state=state, waiting=waiting, wait_start=wait_start or 0, activity=action,
                                   wait_kind="timer" if action=="Ждёт таймер" else "agent",
                                   start=row["started_at"] or 0, end=row["completed_at"] or 0))
                updated = max(updated, row["updated_at"] or 0)
                active |= state == "work" or waiting
            sessions.append((active, dict(id=root["id"], title=_label(root),
                                          updated=updated, agents=agents)))
        sessions.sort(key=lambda pair: (pair[0], pair[1]["updated"]), reverse=True)
        return dict(now=now, sessions=[s for i, (active, s) in enumerate(sessions)
                                       if i < 20 or active])
