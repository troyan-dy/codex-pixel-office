"""Short, metadata-only task history for one local Codex session."""
from contextlib import closing
import json
from pathlib import Path
import sqlite3


_TURNS = """
    SELECT turn_id, root_turn_id, started_at, completed_at, status
    FROM thread_turns WHERE thread_id=? AND started_at IS NOT NULL
    ORDER BY rollout_ordinal DESC LIMIT 64
"""

_WAITS = """
    SELECT item_type, started_at_ms, completed_at_ms,
           CASE WHEN item_type='collabAgentToolCall'
                THEN json_extract(item_json, '$.receiverThreadIds') END
    FROM thread_items
    WHERE thread_id=? AND turn_id=? AND started_at_ms IS NOT NULL
      AND (item_type='sleep' OR
           (item_type='collabAgentToolCall' AND json_valid(item_json)
            AND json_extract(item_json, '$.tool')='wait'))
    ORDER BY rollout_ordinal DESC LIMIT 64
"""

_STATES = {"completed": "done", "interrupted": "dead", "failed": "dead",
           "cancelled": "dead", "aborted": "dead"}


def _waits(db, turn, agent, members):
    waits = []
    for kind, started, ended, receivers in db.execute(_WAITS, (agent["id"], turn["id"])):
        if ended is None and turn["state"] != "work":
            continue
        # A wait for any of several agents is not an edge to each of them.
        try:
            ids = json.loads(receivers) if isinstance(receivers, str) else []
        except ValueError:
            ids = []
        target = (ids[0] if isinstance(ids, list) and len(ids) == 1
                  and isinstance(ids[0], str) and ids[0] in members else None)
        ids = ids if isinstance(ids,list) else []
        waits.append(dict(start=started / 1000, end=(ended or 0) / 1000, target=target,
                          receivers=[i if isinstance(i,str) and i in members else None for i in ids[:128]],
                          kind="timer" if kind == "sleep" else "agent"))
    waits.reverse()
    # Current waits can precede projection into thread_items. The monitor already
    # checks the current rollout offset and timeout, so no second log scan here.
    start = agent.get("wait_start") or 0
    wait_kind = agent.get("wait_kind","agent")
    if (agent.get("waiting") and turn["state"] == "work" and start >= turn["start"]
            and not any(w["kind"] == wait_kind and (not w["end"] or abs(w["start"]-start) < .02)
                        for w in waits)):
        waits.append(dict(start=start, end=0, target=None, kind=wait_kind))
    return waits


def recent(agents, home=None):
    """Keep the latest turn per agent plus recent history, in execution order."""
    members = {a["id"]: a for a in agents[:256]}
    if not members:
        return []
    path = (Path(home) if home else Path.home() / ".codex") / "thread_history_1.sqlite"
    latest, older = [], []
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=.6)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        for uid, agent in members.items():
            for idx, (tid, root, start, end, status) in enumerate(db.execute(_TURNS, (uid,))):
                state = _STATES.get(status, "unknown")
                if status == "inProgress" and not idx:
                    if agent["state"] == "dead":
                        state = "dead"
                    elif agent["state"] == "work" or agent.get("waiting"):
                        state = "work"
                (latest if idx == 0 else older).append(dict(
                    id=tid, agent=uid, root=root, start=start, end=end or 0, state=state))
        order = lambda t: (t["start"], t["id"])
        older.sort(key=order, reverse=True)
        turns = sorted(latest + older[:max(0, 64 - len(latest))], key=order)
        for turn in turns:
            turn["waits"] = _waits(db, turn, members[turn["agent"]], members)
    return turns
