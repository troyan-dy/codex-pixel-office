"""Pixel office. Local, read-only status service for Codex on Windows."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import socket
import sqlite3
import threading
import time
from monitor import Monitor
from history import recent

HERE = Path(__file__).resolve().parent
ADDRESS = ("127.0.0.1", 47863)
HOST = "%s:%s" % ADDRESS
STATIC = {"index.html":"text/html","graph.css":"text/css","graph.js":"text/javascript","art.js":"text/javascript","flow.js":"text/javascript"}


def key(value):
    return hashlib.blake2s(str(value).encode(), digest_size=10).hexdigest() if value else None


def schedules():
    path = Path.home()/".codex/sqlite/codex.db"
    if not path.exists():
        return []
    db = sqlite3.connect(path.as_uri()+"?mode=ro", uri=True, timeout=.4)
    try:
        rows = db.execute("""SELECT a.name,a.status,a.rrule,a.last_run_at,a.next_run_at,
            (SELECT count(*) FROM automation_runs r WHERE r.automation_id=a.id)
            FROM automations a WHERE a.status IN ('ACTIVE','PAUSED') ORDER BY a.next_run_at LIMIT 100""")
        return [dict(name=(n or "По расписанию")[:70], paused=s=="PAUSED", rule=rule,
                     last=(last or 0)/1000, next=(nxt or 0)/1000, count=count)
                for n,s,rule,last,nxt,count in rows]
    finally:
        db.close()


class Office:
    def __init__(self):
        self.data = self.error = None
        self.lock = threading.Lock()
        self.cache = {}

    def run(self):
        monitor = None
        while True:
            try:
                monitor = monitor or Monitor()
                data = monitor.snapshot()
                self.data = data
                self.error = None
            except Exception as exc:
                self.error = type(exc).__name__
                monitor = None
            time.sleep(3)

    def state(self):
        snapshot = self.data
        if not snapshot or self.error or time.time()-snapshot["now"] > 45:
            return None
        sessions = []
        for s in snapshot["sessions"]:
            people = []
            for a in s["agents"]:
                people.append(dict(id=key(a["id"]), parent=key(a["parent"]), name=a["name"][:64],
                                   task=a["path"].split("/")[-1][:60] if a["parent"] else "Координация",
                                   state=a["state"], activity=a["activity"][:100], start=a["start"],
                                   end=a["end"], waiting=bool(a.get("waiting"))))
            if people:
                sessions.append(dict(id=key(s["id"]),title=s["title"][:90],updated=s["updated"],agents=people))
        return dict(now=snapshot["now"],sessions=sessions)

    def flow(self, sid):
        with self.lock:
            now = time.monotonic()
            if sid in self.cache and now-self.cache[sid][0]<3:
                return self.cache[sid][1]
            snapshot = self.data
            s = next((s for s in snapshot["sessions"] if key(s["id"])==sid),None) if snapshot else None
            if not s:
                return None
            runs = []
            for r in recent(s["agents"]):
                waits = [dict(start=w["start"], end=w["end"], target=key(w.get("target")),kind=w.get("kind","agent"),
                              receivers=[key(i) for i in w.get("receivers",[])])
                         for w in r.get("waits",[])]
                runs.append(dict(id=key(r["id"]),agent=key(r["agent"]),root=key(r.get("root")),
                                 start=r["start"],end=r["end"],state=r["state"],waits=waits))
            try:
                cycles = schedules()
            except (sqlite3.Error,OSError,TypeError):
                cycles = None
            result = dict(runs=runs,cycles=cycles)
            self.cache = {k:v for k,v in self.cache.items() if now-v[0]<10}
            self.cache[sid] = now,result
            return result


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        if (self.headers.get("Host")!=HOST or self.headers.get("Origin","http://"+HOST)!="http://"+HOST
                or self.headers.get("Sec-Fetch-Site")=="cross-site" and self.path!="/"):
            self.send_error(403)
            return
        file = "index.html" if self.path=="/" else self.path[1:]
        if file in STATIC:
            mime = STATIC[file]
            data = (HERE/file).read_bytes()
        elif (self.path=="/state" or re.fullmatch(r"/flow/[a-f0-9]{20}", self.path)) and self.headers.get("X-Agent-Graph")=="1":
            try:
                result = self.server.office.state() if self.path=="/state" else self.server.office.flow(self.path[6:])
                if result is None:
                    self.send_error(503)
                    return
                data = json.dumps(result,ensure_ascii=False).encode()
                mime = "application/json"
            except Exception:
                self.send_error(503)
                return
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type",mime+"; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False
    def server_bind(self):
        if hasattr(socket,"SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        super().server_bind()


if __name__=="__main__":
    with LocalServer(ADDRESS,Handler) as server:
        server.office = Office()
        threading.Thread(target=server.office.run,daemon=True).start()
        server.serve_forever(poll_interval=2)
