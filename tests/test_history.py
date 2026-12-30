import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from history import recent


class HistoryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.db = sqlite3.connect(self.home / "thread_history_1.sqlite")
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE thread_turns(thread_id,turn_id,root_turn_id,started_at,completed_at,status,rollout_ordinal);
            CREATE TABLE thread_items(thread_id,turn_id,item_type,item_json,started_at_ms,completed_at_ms,rollout_ordinal);
            INSERT INTO thread_turns VALUES ('m','1','1',100,102,'completed',1),
             ('m','2','2',103,NULL,'inProgress',2), ('a','3','2',104,105,'interrupted',1);
        """)
        self.agents = [dict(id="m", state="sleep", waiting=True, wait_start=106.5),
                       dict(id="a", state="dead")]

    def test_graph(self):
        for i, ids in enumerate([[], ["a"], ["a","b"], ["b"]]):
            self.db.execute("INSERT INTO thread_items VALUES ('m','1','collabAgentToolCall',?,?,?,?)",
                            (json.dumps(dict(tool="wait", receiverThreadIds=ids, prompt="hidden")),
                             100000+100*i,100010+100*i,i))
        self.db.execute("INSERT INTO thread_items VALUES ('a','3','sleep','{}',104010,104080,1)")
        self.db.commit()
        runs = recent(self.agents, self.home)
        self.assertNotIn("hidden", str(runs))
        self.assertEqual([r["state"] for r in runs], ["done","work","dead"])
        self.assertEqual([r["root"] for r in runs], ["1","2","2"])
        self.assertEqual([w["target"] for w in runs[0]["waits"]], [None, "a", None, None])
        self.assertEqual(runs[1]["waits"], [dict(start=106.5, end=0, target=None, kind="agent")])
        self.assertEqual(runs[2]["waits"][0]["kind"], "timer")

    def test_stale(self):
        self.agents[0].update(state="unknown", waiting=False)
        runs = recent(self.agents, self.home)
        self.assertEqual(runs[1]["state"], "unknown")
        self.assertEqual(runs[1]["waits"], [])

    def test_bound(self):
        self.db.executemany("INSERT INTO thread_turns VALUES ('m',?,?,?,?,'completed',?)",
                            [(str(i),str(i),i,i+1,i) for i in range(120,320)])
        self.db.commit()
        runs = recent(self.agents, self.home)
        self.assertEqual(len(runs),64)
        self.assertEqual(runs[0]["agent"],"a")
        self.assertEqual(runs[-1]["id"],"319")


if __name__ == "__main__":
    unittest.main()
