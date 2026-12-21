"""Persistent web-terminal sessions: the shell keeps running when the browser disconnects and re-attaches with scrollback."""
import base64, fcntl, hashlib, os, pty, select, socket, struct, subprocess, tempfile, termios, threading, time
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"; BUF_MAX = 262144
SESS, SLOCK = {}, threading.Lock()

def ws_read(rf):
    h = rf.read(2)
    if len(h) < 2: return None
    op, ln, masked = h[0] & 0x0F, h[1] & 0x7F, h[1] & 0x80
    if ln == 126: ln = struct.unpack(">H", rf.read(2))[0]
    elif ln == 127: ln = struct.unpack(">Q", rf.read(8))[0]
    if ln > 1_000_000: return None
    mask = rf.read(4) if masked else None
    data = rf.read(ln)
    if len(data) < ln: return None
    if mask: data = bytes(x ^ mask[i % 4] for i, x in enumerate(data))
    return op, data
def ws_frame(op, data):
    n = len(data); head = bytes([0x80 | op])
    head += bytes([n]) if n < 126 else bytes([126]) + struct.pack(">H", n) if n < 65536 else bytes([127]) + struct.pack(">Q", n)
    return head + data

def base_env(): return {"PATH": os.environ.get("PATH", "/usr/bin:/bin:/snap/bin"), "TERM": "xterm-256color", "LANG": "C.UTF-8", "HOME": os.environ.get("HOME", "/tmp")}

def ssh_cmd(host, port, user, password):
    fd, ap = tempfile.mkstemp(prefix="bnask"); os.write(fd, b"#!/bin/sh\necho \"$BN_PW\"\n"); os.close(fd); os.chmod(ap, 0o700)
    env = base_env(); env.update(SSH_ASKPASS=ap, SSH_ASKPASS_REQUIRE="force", BN_PW=password, DISPLAY=":0")
    cmd = ["ssh", "-tt", "-p", str(port), "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null", "-o", "LogLevel=ERROR",
           "-o", "PreferredAuthentications=password,keyboard-interactive", "-o", "PubkeyAuthentication=no", "-o", "NumberOfPasswordPrompts=1",
           "-o", "ServerAliveInterval=30", "-o", "ServerAliveCountMax=10", "-o", "TCPKeepAlive=yes", f"{user}@{host}"]
    return cmd, env, [ap]

def winsize(fd, cols, rows):
    try: fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", max(5, min(200, rows)), max(20, min(400, cols)), 0, 0))
    except OSError: pass

class Client:
    def __init__(s, conn): s.conn, s.lock, s.alive = conn, threading.Lock(), True
    def send(s, op, data):
        if not s.alive: return False
        try:
            with s.lock: s.conn.sendall(ws_frame(op, data))
            return True
        except Exception: s.alive = False; return False
    def kill(s):
        s.alive = False
        try: s.conn.shutdown(socket.SHUT_RDWR)
        except Exception: pass

class Session:
    def __init__(s, key, cmd, env, files, cols, rows):
        s.key, s.files, s.buf, s.clients, s.lock, s.alive = key, files, bytearray(), [], threading.Lock(), True
        s.master, slave = pty.openpty(); winsize(s.master, cols, rows)
        def ctty():
            try: fcntl.ioctl(0, termios.TIOCSCTTY, 0)
            except OSError: pass
        s.proc = subprocess.Popen(cmd, stdin=slave, stdout=slave, stderr=slave, env=env, start_new_session=True, preexec_fn=ctty, close_fds=True); os.close(slave)
        threading.Thread(target=s.pump, daemon=True).start()
    def pump(s):
        try:
            while True:
                if select.select([s.master], [], [], 5)[0]:
                    data = os.read(s.master, 65536)
                    if not data: break
                    with s.lock:
                        s.buf += data
                        if len(s.buf) > BUF_MAX: del s.buf[:len(s.buf) - BUF_MAX]
                        cl = list(s.clients)
                    for c in cl: c.send(2, data)
                elif s.proc.poll() is not None: break
        except OSError: pass
        finally: s.close()
    def attach(s, c):
        with s.lock:
            if s.buf: c.send(2, bytes(s.buf))
            s.clients.append(c)
    def detach(s, c):
        with s.lock:
            if c in s.clients: s.clients.remove(c)
    def close(s):
        if not s.alive: return
        s.alive = False
        with SLOCK:
            if SESS.get(s.key) is s: del SESS[s.key]
        for c in list(s.clients): c.send(8, b"\x03\xe8"); c.kill()
        try: s.proc.terminate(); s.proc.wait(timeout=3)
        except Exception:
            try: s.proc.kill()
            except Exception: pass
        try: os.close(s.master)
        except OSError: pass
        for f in s.files:
            try: os.unlink(f)
            except OSError: pass

def serve(h, wskey, skey, make, cols, rows):
    """Handshake + attach to (or start) the persistent session `skey`. Blocks until the browser disconnects."""
    with SLOCK:
        s = SESS.get(skey)
        if s and not s.alive: s = None
        if not s:
            cmd, env, files = make(); s = Session(skey, cmd, env, files, cols, rows); SESS[skey] = s
        else: winsize(s.master, cols, rows)
    acc = base64.b64encode(hashlib.sha1((wskey + GUID).encode()).digest()).decode()
    conn = h.connection; conn.sendall(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {acc}\r\n\r\n".encode())
    try: conn.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
    except OSError: pass
    conn.settimeout(None); c = Client(conn); s.attach(c)
    def pinger():
        while c.alive:
            time.sleep(20)
            if not c.send(9, b""): break
        c.kill()
    threading.Thread(target=pinger, daemon=True).start()
    try:
        while c.alive:
            fr = ws_read(h.rfile)
            if fr is None: break
            op, data = fr
            if op == 8: break
            if op == 9: c.send(10, data); continue
            if op == 1:
                try: import json; m = json.loads(data)
                except Exception: continue
                if "i" in m:
                    try: os.write(s.master, str(m["i"]).encode()[:65536])
                    except OSError: break
                elif "r" in m: winsize(s.master, int(m["r"][0]), int(m["r"][1]))
    except (OSError, ValueError): pass
    finally:
        c.alive = False; s.detach(c)
        try: c.kill()
        except Exception: pass
