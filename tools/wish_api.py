"""Local back end for the Christmas wish tree (/play/christmas-zone/).

This is the local stand-in for the online service (Firebase is the plan for the live site).
The page talks to it through play/christmas-zone/js/wish-backend.js, so swapping the
service later only means writing a new adapter there.

Routes
  GET  /api/wish/recent?limit=30   newest visible wishes, plus "total" (all visible wishes)
  GET  /api/wish/random            one random visible wish
  GET  /api/wish/stream            live events (Server-Sent Events):
                                     hello {online, wishes}, wish {wish}, hide {id}, presence {online}
  POST /api/wish                   {text, name, art, paper, seal, region, lang, client}
  POST /api/wish/report            {id, reason, client}
  GET  /api/wish/admin/list        all wishes with report counts   (header X-Admin-Key)
  POST /api/wish/admin/set         {id, hidden}                     (header X-Admin-Key)

Data is saved in tools/.wish-data/wishes.json (not published).
"""
import json
import queue
import random
import re
import secrets
import threading
import time
from pathlib import Path

from wish_filter import check_wish

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "tools" / ".wish-data"
DATA_FILE = DATA_DIR / "wishes.json"
ADMIN_LOCK = ROOT / "js" / "admin-lock.js"

ARTS = 8              # card pictures   (play/christmas-zone/js/wish-art.js)
PAPERS = 6            # card backgrounds
SEALS = 6             # wax seals
REPORT_REASONS = {"offensive", "personal", "spam", "other"}
AUTO_HIDE_REPORTS = 3 # wishes hide themselves after this many different reporters
SEND_COOLDOWN = 10    # seconds between wishes from one address
KEEP_MAX = 5000       # oldest wishes beyond this are dropped from the file
PING_SECONDS = 5      # how often open streams are checked (also how fast the head count drops)

_lock = threading.Lock()
_wishes = []
_last_send = {}
_streams = set()


def _load():
    global _wishes
    try:
        _wishes = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        _wishes = []


def _save():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = DATA_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(_wishes, ensure_ascii=False), encoding="utf-8")
    tmp.replace(DATA_FILE)


def _public(wish):
    item = {key: wish.get(key, "") for key in ("id", "text", "name", "region", "lang", "created")}
    # Wishes made before v1.1 stored style/sticker; map them onto paper/art.
    item["art"] = wish.get("art", wish.get("sticker", 0))
    item["paper"] = wish.get("paper", wish.get("style", 0))
    item["seal"] = wish.get("seal", 0)
    return item


def _visible():
    return [w for w in _wishes if not w.get("hidden")]


def _broadcast(event, data):
    message = "event: %s\ndata: %s\n\n" % (event, json.dumps(data, ensure_ascii=False))
    for q in list(_streams):
        q.put(message)


def _admin_key():
    try:
        match = re.search(r'"([0-9a-f]{64})"', ADMIN_LOCK.read_text(encoding="utf-8"))
        return match.group(1) if match else None
    except OSError:
        return None


def _int(value, low, high, default=0):
    try:
        value = int(value)
    except (TypeError, ValueError):
        return default
    return value if low <= value <= high else default


def _short(value, pattern, default=""):
    value = value if isinstance(value, str) else ""
    return value if re.fullmatch(pattern, value) else default


_load()


# ---------- request handling (called from dev_server.py) ----------

def handles(path):
    return path == "/api/wish" or path.startswith("/api/wish/")


def handle_get(handler, path, query):
    if path == "/api/wish/recent":
        limit = _int((query.get("limit") or ["30"])[0], 1, 100, 30)
        with _lock:
            visible = _visible()
            items = [_public(w) for w in reversed(visible[-limit:])]
        return _json(handler, 200, {"wishes": items, "total": len(visible)})
    if path == "/api/wish/random":
        with _lock:
            pool = _visible()
            pick = _public(random.choice(pool)) if pool else None
        return _json(handler, 200, {"wish": pick})
    if path == "/api/wish/stream":
        return _stream(handler)
    if path == "/api/wish/admin/list":
        if not _is_admin(handler):
            return _json(handler, 403, {"error": "forbidden"})
        with _lock:
            items = []
            for w in reversed(_wishes):
                item = _public(w)
                item["hidden"] = bool(w.get("hidden"))
                item["reports"] = len(w.get("reports", {}))
                item["reasons"] = sorted(set(w.get("reports", {}).values()))
                items.append(item)
        return _json(handler, 200, {"wishes": items})
    return _json(handler, 404, {"error": "not_found"})


def handle_post(handler, path):
    data = _read_json(handler)
    if data is None:
        return _json(handler, 400, {"error": "bad_request"})
    if path == "/api/wish":
        return _create(handler, data)
    if path == "/api/wish/report":
        return _report(handler, data)
    if path == "/api/wish/admin/set":
        if not _is_admin(handler):
            return _json(handler, 403, {"error": "forbidden"})
        with _lock:
            wish = next((w for w in _wishes if w["id"] == data.get("id")), None)
            if not wish:
                return _json(handler, 404, {"error": "not_found"})
            wish["hidden"] = bool(data.get("hidden"))
            if not wish["hidden"]:
                wish["reports"] = {}
            _save()
            public = _public(wish)
        if wish["hidden"]:
            _broadcast("hide", {"id": public["id"]})
        else:
            _broadcast("wish", {"wish": public, "restored": True})
        return _json(handler, 200, {"ok": True})
    return _json(handler, 404, {"error": "not_found"})


def _create(handler, data):
    text, name, error = check_wish(data.get("text"), data.get("name", ""))
    if error:
        return _json(handler, 400, {"error": error})
    address = handler.client_address[0]
    now = time.time()
    with _lock:
        wait = SEND_COOLDOWN - (now - _last_send.get(address, 0))
        if wait > 0:
            return _json(handler, 429, {"error": "rate", "wait": int(wait) + 1})
        _last_send[address] = now
        wish = {
            "id": secrets.token_urlsafe(8),
            "text": text,
            "name": name,
            "art": _int(data.get("art"), 0, ARTS - 1),
            "paper": _int(data.get("paper"), 0, PAPERS - 1),
            "seal": _int(data.get("seal"), 0, SEALS - 1),
            "region": _short(data.get("region"), r"[A-Z]{2}"),
            "lang": _short(data.get("lang"), r"[a-z]{2}"),
            "created": int(now * 1000),
            "reports": {},
            "hidden": False,
        }
        _wishes.append(wish)
        del _wishes[:-KEEP_MAX]
        _save()
        public = _public(wish)
    _broadcast("wish", {"wish": public})
    return _json(handler, 201, {"wish": public})


def _report(handler, data):
    reason = data.get("reason")
    client = _short(data.get("client"), r"[A-Za-z0-9_-]{8,40}")
    if reason not in REPORT_REASONS or not client:
        return _json(handler, 400, {"error": "bad_request"})
    reporter = client + "@" + handler.client_address[0]
    hide = False
    with _lock:
        wish = next((w for w in _wishes if w["id"] == data.get("id")), None)
        if not wish:
            return _json(handler, 404, {"error": "not_found"})
        reports = wish.setdefault("reports", {})
        reports[reporter] = reason
        if not wish.get("hidden") and len(reports) >= AUTO_HIDE_REPORTS:
            wish["hidden"] = True
            hide = True
        _save()
    if hide:
        _broadcast("hide", {"id": wish["id"]})
    return _json(handler, 200, {"ok": True})


def _stream(handler):
    q = queue.Queue()
    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
    handler.send_header("X-Accel-Buffering", "no")
    handler.end_headers()
    with _lock:
        _streams.add(q)
        online = len(_streams)
    hello = "event: hello\ndata: %s\n\n" % json.dumps({"online": online})
    _broadcast("presence", {"online": online})
    try:
        handler.wfile.write(hello.encode("utf-8"))
        handler.wfile.flush()
        while True:
            try:
                message = q.get(timeout=PING_SECONDS)
            except queue.Empty:
                message = ": ping\n\n"
            handler.wfile.write(message.encode("utf-8"))
            handler.wfile.flush()
    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
        pass
    finally:
        with _lock:
            _streams.discard(q)
            online = len(_streams)
        _broadcast("presence", {"online": online})
        handler.close_connection = True


# ---------- helpers ----------

def _is_admin(handler):
    key = _admin_key()
    return bool(key) and secrets.compare_digest(handler.headers.get("X-Admin-Key", ""), key)


def _read_json(handler):
    length = int(handler.headers.get("Content-Length", "0") or 0)
    if length <= 0 or length > 4000:
        return None
    try:
        data = json.loads(handler.rfile.read(length).decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _json(handler, status, payload):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)
