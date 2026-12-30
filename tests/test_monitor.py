import json, sqlite3, sys, tempfile, time, unittest
from pathlib import Path
from datetime import datetime, timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from monitor import Monitor

class MonitorTests(unittest.TestCase):
    def test_sessions_and_waits(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d).resolve()
            (base / "sessions").mkdir()
            s = sqlite3.connect(base / "state_5.sqlite")
            h = sqlite3.connect(base / "thread_history_1.sqlite")
            s.executescript("""
            CREATE TABLE threads(id TEXT PRIMARY KEY, archived INTEGER,agent_path,agent_nickname,updated_at,cwd,name,title,first_user_message,rollout_path,thread_source);
            CREATE TABLE thread_spawn_edges(child_thread_id,parent_thread_id,status);""")
            h.execute("CREATE TABLE thread_turns(thread_id, status, started_at, completed_at, rollout_ordinal, rollout_byte_offset, turn_id)")
            h.execute("CREATE TABLE thread_items(thread_id,turn_id,item_type,started_at_ms,completed_at_ms,rollout_ordinal)")
            now = int(time.time())
            def add(idx,status='completed',parent=None,archived=0,edge='open'):
                path=base/'sessions'/('rollout-'+str(idx)+'.jsonl')
                s.execute("INSERT INTO threads VALUES(?,?,?,?,?,?,?,?,?,?,?)", (str(idx),archived,'/root/a' if parent else None,None,now-idx,'test','private','private','private',str(path),'subagent' if parent else 'user'))
                if parent:
                    s.execute("INSERT INTO thread_spawn_edges VALUES(?,?,?)",(str(idx),str(parent),edge))
                h.execute("INSERT INTO thread_turns VALUES(?,?,?,?,?,?,?)",(str(idx),status,now-idx,None,1,0,idx))
                return path
            for i in range(1,28):add(i)
            path=add(30,"inProgress")
            add(31,parent=30)
            add(32,parent=31,edge='closed')
            add(33,"failed",parent=30)
            add(34,"inProgress",parent=30,archived=1)
            add(35,"interrupted",parent=30)
            s.commit(); h.commit();s.close();h.close()
            m=Monitor(base)
            def root():
                snap=m.snapshot()
                assert len(snap['sessions'])==20
                assert 'private' not in str(snap)
                assert snap['sessions'][0]['id']=='30'
                agents=snap['sessions'][0]['agents']
                assert len(agents)==6
                assert [a['state'] for a in agents[1:]]==['sleep']+['dead']*4
                assert agents[-1]['parent']=='31'
                return agents[0]
            assert root()['state']=='work'
            def emit(**kwargs):
                with path.open('a') as f:
                    f.write(json.dumps(dict(timestamp=datetime.now(timezone.utc).isoformat(),type='response_item',payload=kwargs))+'\n')
            emit(type='function_call',name='wait_agent',arguments='{}',call_id='w')
            assert root()['waiting'] and root()['wait_start']>=now and root()['state']=='sleep'
            emit(type='function_call_output',call_id='w')
            assert not root()['waiting'] and root()['state']=='work'
            emit(type='function_call',name='sleep',arguments='{"duration_ms":90000}',call_id='s')
            assert root()['wait_kind']=='timer' and root()['state']=='sleep'
            emit(type='function_call_output',call_id='s')
            assert root()['state']=='work'
            with sqlite3.connect(base/'thread_history_1.sqlite') as db:
                db.execute("INSERT INTO thread_items VALUES ('30',30,'sleep',?,NULL,1)",(now*1000,))
            db.close()
            assert root()['state']=='sleep' and root()['wait_kind']=='timer'
