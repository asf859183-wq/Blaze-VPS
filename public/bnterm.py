#!/usr/bin/env python3
"""bnterm - open your BlazeNodes server in your OWN terminal (Linux / macOS / WSL). No dependencies.
Usage:  python3 bnterm.py https://YOUR-PANEL BN-XXXXXX      (Ctrl+\\ detaches; the server session keeps running)"""
import base64, getpass, json, os, select, signal, socket, ssl, struct, sys, time, urllib.request
from urllib.parse import urlparse
try: import termios, tty
except ImportError: sys.exit("This tool needs Linux, macOS or WSL (Windows: run it inside WSL).")
UA = "bnterm/1.0"
def auth(panel, sid, pw):
    req = urllib.request.Request(panel + "/api/terminal/auth", data=json.dumps({"id": sid, "password": pw}).encode(), headers={"Content-Type": "application/json", "User-Agent": UA}, method="POST")
    try: return json.loads(urllib.request.urlopen(req, timeout=20).read())
    except urllib.error.HTTPError as e:
        try: msg = json.loads(e.read()).get("error")
        except Exception: msg = None
        sys.exit(msg or f"HTTP {e.code}")
class WS:
    def __init__(s, url):
        u = urlparse(url); tls = u.scheme in ("wss", "https"); port = u.port or (443 if tls else 80)
        raw = socket.create_connection((u.hostname, port), timeout=20)
        s.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=u.hostname) if tls else raw
        key = base64.b64encode(os.urandom(16)).decode(); path = u.path + ("?" + u.query if u.query else "")
        s.sock.sendall(f"GET {path} HTTP/1.1\r\nHost: {u.netloc}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\nUser-Agent: {UA}\r\n\r\n".encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            d = s.sock.recv(4096)
            if not d: raise ConnectionError("closed")
            buf += d
        head, s.buf = buf.split(b"\r\n\r\n", 1)
        if b" 101 " not in head.split(b"\r\n")[0]: raise ConnectionError(head.split(b"\r\n")[0].decode(errors="replace"))
        s.sock.settimeout(None)
    def send(s, op, data):
        m = os.urandom(4); n = len(data); h = bytes([0x80 | op])
        h += bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n) if n < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", n)
        s.sock.sendall(h + m + bytes(b ^ m[i % 4] for i, b in enumerate(data)))
    def frames(s):
        out = []
        while len(s.buf) >= 2:
            b = s.buf; op, ln, o = b[0] & 15, b[1] & 127, 2
            if ln == 126:
                if len(b) < 4: break
                ln, o = struct.unpack(">H", b[2:4])[0], 4
            elif ln == 127:
                if len(b) < 10: break
                ln, o = struct.unpack(">Q", b[2:10])[0], 10
            if len(b) < o + ln: break
            out.append((op, bytes(b[o:o + ln]))); s.buf = b[o + ln:]
        return out
    def pump(s):
        d = s.sock.recv(65536)
        if not d: raise ConnectionError("closed")
        s.buf += d; return s.frames()
def size():
    try: r, c = struct.unpack("hh", __import__("fcntl").ioctl(1, termios.TIOCGWINSZ, b"\0" * 4)); return c, r
    except Exception: return 80, 24
def session(panel, sid, pw):
    info = auth(panel, sid, pw); c, r = size()
    url = info["ws"] if info.get("direct") else panel.replace("http", "ws", 1) + info["ws"]
    ws = WS(url + ("&" if "?" in url else "?") + f"cols={c}&rows={r}")
    resized = []; signal.signal(signal.SIGWINCH, lambda *a: resized.append(1))
    fd = sys.stdin.fileno(); old = termios.tcgetattr(fd); tty.setraw(fd)
    try:
        ws.send(1, json.dumps({"r": list(size())}).encode()); ws.buf and None
        pend = ws.frames()
        while True:
            for op, data in pend:
                if op == 2: os.write(1, data)
                elif op == 9: ws.send(10, data)
                elif op == 8: return "closed"
            pend = []
            if resized: resized.clear(); ws.send(1, json.dumps({"r": list(size())}).encode())
            try: rl = select.select([0, ws.sock], [], [], 1)[0]
            except InterruptedError: continue
            if 0 in rl:
                d = os.read(0, 4096)
                if not d: return "eof"
                if b"\x1c" in d: return "detach"
                ws.send(1, json.dumps({"i": d.decode("utf-8", "replace")}).encode())
            if ws.sock in rl: pend = ws.pump()
    finally: termios.tcsetattr(fd, termios.TCSADRAIN, old)
def main():
    if len(sys.argv) < 3: sys.exit(__doc__)
    panel, sid = sys.argv[1].rstrip("/"), sys.argv[2].upper()
    if not panel.startswith("http"): panel = "https://" + panel
    pw = os.environ.get("BN_PASS") or getpass.getpass(f"Password for {sid}: ")
    fails = 0
    while True:
        try:
            r = session(panel, sid, pw); fails = 0
            if r in ("detach", "eof"): print("\r\n[detached - your server session is still running]"); return
            print("\r\n[session ended]"); return
        except (ConnectionError, OSError) as e:
            fails += 1
            if fails > 30: sys.exit(f"Could not reconnect: {e}")
            print(f"\r\n[connection lost - reconnecting ({fails})...]", end="\r\n"); time.sleep(min(2 * fails, 10))
if __name__ == "__main__": main()
