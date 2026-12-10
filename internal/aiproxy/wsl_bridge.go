package aiproxy

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// CBXB v1 wire protocol over wsl.exe stdio pipes (Hyper-V VMBus).
// Startup handshake (Linux stdout -> Windows): "CBXB1:<port>\n".
// Subsequent bidirectional frames: [type:1][streamID:4][length:4] + payload[length].
const (
	bridgeMagicPrefix     = "CBXB1:"
	frameOpen             = byte(1)
	frameData             = byte(2)
	frameFin              = byte(3)
	frameRst              = byte(4)
	frameWindow           = byte(5)
	framePing             = byte(6)
	framePong             = byte(7)
	bridgeInitialWindow   = 512 * 1024
	bridgeWindowThreshold = 128 * 1024
	bridgeMaxChunk        = 32 * 1024
	bridgeMaxFrameLen     = 65536
	bridgeStartupTimeout  = 15 * time.Second
	bridgePingTimeout     = 1500 * time.Millisecond
)

var (
	wslBridgePythonB64 = base64.StdEncoding.EncodeToString([]byte(wslBridgePythonScript))
	wslBridgeNodeB64   = base64.StdEncoding.EncodeToString([]byte(wslBridgeNodeScript))
)

const wslBridgeBootstrapSH = `PY=$(command -v python3 || true); [ -z "$PY" ] && [ -x /usr/bin/python3 ] && PY=/usr/bin/python3; if [ -n "$PY" ]; then exec "$PY" -u -c 'import base64,sys;exec(base64.b64decode(sys.argv[1]))' "$1"; fi; NODE=$(command -v node || true); if [ -z "$NODE" ]; then for d in "$HOME"/.nvm/versions/node/*/bin "$HOME/.volta/bin" "$HOME/.fnm/current/bin" /usr/local/bin; do if [ -x "$d/node" ]; then NODE="$d/node"; break; fi; done; fi; if [ -n "$NODE" ]; then exec "$NODE" -e 'eval(Buffer.from(process.argv[1],"base64").toString("utf8"))' "$2"; fi; echo "missing python3 and node in WSL distro" >&2; exit 127`

const wslBridgePythonScript = `import collections
import os
import socket
import struct
import sys
import threading

OPEN, DATA, FIN, RST, WINDOW, PING, PONG = 1, 2, 3, 4, 5, 6, 7
INIT_WIN = 512 * 1024
WIN_THRESH = 128 * 1024
MAX_CHUNK = 32 * 1024
MAX_FRAME = 65536

write_lock = threading.Lock()
streams_lock = threading.Lock()
streams = {}


def write_all(data):
    mv = memoryview(data)
    sent = 0
    while sent < len(mv):
        n = os.write(1, mv[sent:])
        if n <= 0:
            raise OSError("short stdout write")
        sent += n


def send_frame(ftype, sid, payload=b""):
    hdr = struct.pack(">BII", ftype, sid, len(payload))
    with write_lock:
        try:
            write_all(hdr + payload if payload else hdr)
        except OSError:
            os._exit(0)


def read_exact(n):
    chunks = []
    rem = n
    while rem > 0:
        b = os.read(0, rem)
        if not b:
            return None
        chunks.append(b)
        rem -= len(b)
    return chunks[0] if len(chunks) == 1 else b"".join(chunks)


class Stream:
    def __init__(self, sid, sock):
        self.sid = sid
        self.sock = sock
        self.cond = threading.Condition()
        self.in_queue = collections.deque()
        self.in_fin = False
        self.send_win = INIT_WIN
        self.closed = False
        self.read_done = False
        self.write_done = False

    def abort(self, notify):
        with self.cond:
            if self.closed:
                return
            self.closed = True
            self.cond.notify_all()
        with streams_lock:
            streams.pop(self.sid, None)
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        try:
            self.sock.close()
        except OSError:
            pass
        if notify:
            send_frame(RST, self.sid)

    def finish_half(self, is_write):
        close_sock = False
        with self.cond:
            if is_write:
                self.write_done = True
            else:
                self.read_done = True
            if self.read_done and self.write_done and not self.closed:
                self.closed = True
                close_sock = True
                self.cond.notify_all()
        if close_sock:
            with streams_lock:
                streams.pop(self.sid, None)
            try:
                self.sock.close()
            except OSError:
                pass


def pipe_to_tcp(st):
    consumed = 0
    try:
        while True:
            with st.cond:
                while not st.in_queue and not st.in_fin and not st.closed:
                    st.cond.wait()
                if st.closed:
                    return
                batch = list(st.in_queue)
                st.in_queue.clear()
                fin = st.in_fin
            for chunk in batch:
                st.sock.sendall(chunk)
                consumed += len(chunk)
                if consumed >= WIN_THRESH:
                    send_frame(WINDOW, st.sid, struct.pack(">I", consumed))
                    consumed = 0
            if fin:
                if consumed > 0:
                    send_frame(WINDOW, st.sid, struct.pack(">I", consumed))
                    consumed = 0
                try:
                    st.sock.shutdown(socket.SHUT_WR)
                except OSError:
                    pass
                st.finish_half(True)
                return
    except OSError:
        st.abort(True)


def tcp_to_pipe(st):
    try:
        while True:
            data = st.sock.recv(MAX_CHUNK)
            if not data:
                send_frame(FIN, st.sid)
                st.finish_half(False)
                return
            mv = memoryview(data)
            off = 0
            while off < len(mv):
                with st.cond:
                    while st.send_win <= 0 and not st.closed:
                        st.cond.wait()
                    if st.closed:
                        return
                    take = min(len(mv) - off, st.send_win)
                    st.send_win -= take
                send_frame(DATA, st.sid, bytes(mv[off:off + take]))
                off += take
    except OSError:
        st.abort(True)


def accept_loop(srv):
    next_sid = 1
    while True:
        try:
            sock, _ = srv.accept()
        except OSError:
            os._exit(0)
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
        sid = next_sid
        next_sid = 1 if next_sid >= 0xFFFFFFFF else next_sid + 1
        st = Stream(sid, sock)
        with streams_lock:
            streams[sid] = st
        send_frame(OPEN, sid)
        threading.Thread(target=pipe_to_tcp, args=(st,), daemon=True).start()
        threading.Thread(target=tcp_to_pipe, args=(st,), daemon=True).start()


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.bind(("127.0.0.1", 0))
    srv.listen(128)
    port = srv.getsockname()[1]
    write_all(("CBXB1:" + str(port) + "\n").encode("ascii"))
    threading.Thread(target=accept_loop, args=(srv,), daemon=True).start()
    while True:
        hdr = read_exact(9)
        if hdr is None:
            os._exit(0)
        ftype, sid, length = struct.unpack(">BII", hdr)
        if length > MAX_FRAME:
            os._exit(1)
        payload = read_exact(length) if length > 0 else b""
        if payload is None:
            os._exit(0)
        if ftype == PING:
            send_frame(PONG, sid)
            continue
        with streams_lock:
            st = streams.get(sid)
        if st is None:
            continue
        if ftype == DATA:
            with st.cond:
                if not st.closed:
                    st.in_queue.append(payload)
                    st.cond.notify_all()
        elif ftype == FIN:
            with st.cond:
                st.in_fin = True
                st.cond.notify_all()
        elif ftype == RST:
            st.abort(False)
        elif ftype == WINDOW and len(payload) == 4:
            (credit,) = struct.unpack(">I", payload)
            with st.cond:
                st.send_win += credit
                st.cond.notify_all()


main()
`

const wslBridgeNodeScript = `const net = require('net');
const OPEN = 1, DATA = 2, FIN = 3, RST = 4, WINDOW = 5, PING = 6, PONG = 7;
const INIT_WIN = 512 * 1024;
const WIN_THRESH = 128 * 1024;
const MAX_CHUNK = 32 * 1024;
const MAX_FRAME = 65536;
const streams = new Map();
let nextSid = 1;

function sendFrame(type, sid, payload) {
  const plen = payload ? payload.length : 0;
  const hdr = Buffer.allocUnsafe(9 + plen);
  hdr[0] = type;
  hdr.writeUInt32BE(sid >>> 0, 1);
  hdr.writeUInt32BE(plen >>> 0, 5);
  if (plen > 0) payload.copy(hdr, 9);
  try {
    process.stdout.write(hdr);
  } catch (_) {
    process.exit(0);
  }
}

function flushWindow(st) {
  if (st.closed || st.pendingCredit <= 0) return;
  const credit = st.pendingCredit;
  st.pendingCredit = 0;
  const buf = Buffer.allocUnsafe(4);
  buf.writeUInt32BE(credit >>> 0, 0);
  sendFrame(WINDOW, st.sid, buf);
}

function maybeCleanup(st) {
  if (st.readDone && st.writeDone && !st.closed) {
    st.closed = true;
    streams.delete(st.sid);
    st.sock.destroy();
  }
}

function abortStream(st, notify) {
  if (st.closed) return;
  st.closed = true;
  streams.delete(st.sid);
  st.sock.destroy();
  if (notify) sendFrame(RST, st.sid);
}

process.stdout.on('error', () => process.exit(0));
process.stdin.on('end', () => process.exit(0));
process.stdin.on('close', () => process.exit(0));
process.stdin.on('error', () => process.exit(0));

const server = net.createServer({ allowHalfOpen: true }, (sock) => {
  sock.setNoDelay(true);
  const sid = nextSid;
  nextSid = nextSid >= 0xffffffff ? 1 : nextSid + 1;
  const st = {
    sid,
    sock,
    sendWin: INIT_WIN,
    winPaused: false,
    pendingCredit: 0,
    closed: false,
    readDone: false,
    writeDone: false,
  };
  streams.set(sid, st);
  sendFrame(OPEN, sid);

  sock.on('data', (chunk) => {
    if (st.closed) return;
    let off = 0;
    while (off < chunk.length) {
      const take = Math.min(MAX_CHUNK, chunk.length - off);
      st.sendWin -= take;
      sendFrame(DATA, sid, chunk.subarray(off, off + take));
      off += take;
    }
    if (st.sendWin <= 0 && !st.winPaused) {
      st.winPaused = true;
      sock.pause();
    }
  });
  sock.on('drain', () => {
    if (!st.closed && st.pendingCredit >= WIN_THRESH) flushWindow(st);
  });
  sock.on('end', () => {
    if (st.closed) return;
    sendFrame(FIN, sid);
    st.readDone = true;
    maybeCleanup(st);
  });
  sock.on('error', () => abortStream(st, true));
  sock.on('close', () => {
    st.closed = true;
    streams.delete(sid);
  });
});

let rxBuf = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  rxBuf = rxBuf.length === 0 ? chunk : Buffer.concat([rxBuf, chunk]);
  while (rxBuf.length >= 9) {
    const type = rxBuf[0];
    const sid = rxBuf.readUInt32BE(1);
    const len = rxBuf.readUInt32BE(5);
    if (len > MAX_FRAME) process.exit(1);
    if (rxBuf.length < 9 + len) break;
    const payload = len > 0 ? rxBuf.subarray(9, 9 + len) : Buffer.alloc(0);
    rxBuf = rxBuf.subarray(9 + len);
    if (type === PING) {
      sendFrame(PONG, sid);
      continue;
    }
    const st = streams.get(sid);
    if (!st) continue;
    if (type === DATA) {
      if (!st.closed) {
        const ok = st.sock.write(payload);
        st.pendingCredit += payload.length;
        if (ok && st.pendingCredit >= WIN_THRESH) flushWindow(st);
      }
    } else if (type === FIN) {
      if (!st.closed) {
        flushWindow(st);
        st.sock.end();
        st.writeDone = true;
        maybeCleanup(st);
      }
    } else if (type === RST) {
      abortStream(st, false);
    } else if (type === WINDOW && payload.length === 4) {
      st.sendWin += payload.readUInt32BE(0);
      if (st.sendWin > 0 && st.winPaused && !st.closed) {
        st.winPaused = false;
        st.sock.resume();
      }
    }
  }
});
process.stdin.resume();

server.on('error', () => process.exit(1));
server.listen(0, '127.0.0.1', () => {
  const addr = server.address();
  process.stdout.write('CBXB1:' + addr.port + '\n');
});
`

type cappedBuffer struct {
	mu  sync.Mutex
	max int
	buf []byte
}

func newCappedBuffer(max int) *cappedBuffer {
	return &cappedBuffer{max: max}
}

func (b *cappedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.max > 0 && len(b.buf) < b.max {
		rem := b.max - len(b.buf)
		if len(p) > rem {
			b.buf = append(b.buf, p[:rem]...)
		} else {
			b.buf = append(b.buf, p...)
		}
	}
	return len(p), nil
}

func (b *cappedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return strings.TrimSpace(string(b.buf))
}

type bridgeProcess struct {
	stdin  io.WriteCloser
	stdout io.ReadCloser
	stderr *cappedBuffer
	wait   func() error
	kill   func()
}

type bridgeSpawner func(ctx context.Context, distro string) (*bridgeProcess, error)

type bridgeStream struct {
	id             uint32
	bridge         *wslBridge
	mu             sync.Mutex
	cond           *sync.Cond
	inQueue        [][]byte
	inFin          bool
	sendWindow     int
	conn           net.Conn
	closed         bool
	localReadDone  bool
	localWriteDone bool
}

func newBridgeStream(id uint32, bridge *wslBridge) *bridgeStream {
	st := &bridgeStream{
		id:         id,
		bridge:     bridge,
		sendWindow: bridgeInitialWindow,
	}
	st.cond = sync.NewCond(&st.mu)
	return st
}

func (st *bridgeStream) abort(notifyPeer bool) {
	st.mu.Lock()
	if st.closed {
		st.mu.Unlock()
		return
	}
	st.closed = true
	conn := st.conn
	st.cond.Broadcast()
	st.mu.Unlock()

	st.bridge.removeStream(st.id)
	if conn != nil {
		_ = conn.Close()
	}
	if notifyPeer {
		_ = st.bridge.sendFrame(frameRst, st.id, nil)
	}
}

func (st *bridgeStream) finishHalf(writeSide bool) {
	st.mu.Lock()
	if writeSide {
		st.localWriteDone = true
	} else {
		st.localReadDone = true
	}
	bothDone := st.localReadDone && st.localWriteDone && !st.closed
	var conn net.Conn
	if bothDone {
		st.closed = true
		conn = st.conn
		st.cond.Broadcast()
	}
	st.mu.Unlock()

	if bothDone {
		st.bridge.removeStream(st.id)
		if conn != nil {
			_ = conn.Close()
		}
	}
}

type wslBridge struct {
	distro     string
	targetAddr string
	wslPort    int
	proc       *bridgeProcess
	reader     *bufio.Reader

	writeMu   sync.Mutex
	mu        sync.Mutex
	streams   map[uint32]*bridgeStream
	pings     map[uint32]chan struct{}
	nextPing  atomic.Uint32
	closed    bool
	done      chan struct{}
	waitDone  chan struct{}
	closeOnce sync.Once
}

func startWSLBridge(ctx context.Context, spawner bridgeSpawner, distro, targetAddr string) (*wslBridge, error) {
	if spawner == nil {
		return nil, errors.New("bridge spawner is nil")
	}
	proc, err := spawner(ctx, distro)
	if err != nil {
		return nil, err
	}

	waitDone := make(chan struct{})
	var waitErr error
	go func() {
		if proc.wait != nil {
			waitErr = proc.wait()
		}
		close(waitDone)
	}()

	reader := bufio.NewReaderSize(proc.stdout, 64*1024)
	type handshakeRes struct {
		port int
		err  error
	}
	hsCh := make(chan handshakeRes, 1)
	go func() {
		line, readErr := reader.ReadString('\n')
		if readErr != nil {
			hsCh <- handshakeRes{err: readErr}
			return
		}
		line = strings.TrimRight(line, "\r\n")
		if !strings.HasPrefix(line, bridgeMagicPrefix) {
			hsCh <- handshakeRes{err: fmt.Errorf("unexpected handshake %q", line)}
			return
		}
		p, perr := strconv.Atoi(strings.TrimPrefix(line, bridgeMagicPrefix))
		if perr != nil || p < 1 || p > 65535 {
			hsCh <- handshakeRes{err: fmt.Errorf("invalid bridge port in %q", line)}
			return
		}
		hsCh <- handshakeRes{port: p}
	}()

	var port int
	select {
	case res := <-hsCh:
		if res.err != nil {
			terminateBridgeProc(proc, waitDone)
			detail := res.err.Error()
			if proc.stderr != nil {
				if se := proc.stderr.String(); se != "" {
					detail = se
				}
			}
			if waitErr != nil && detail == io.EOF.Error() {
				detail = waitErr.Error()
			}
			return nil, fmt.Errorf("WSL 桥接握手失败：%s", detail)
		}
		port = res.port
	case <-ctx.Done():
		terminateBridgeProc(proc, waitDone)
		return nil, fmt.Errorf("WSL 桥接启动超时或已取消：%w", ctx.Err())
	}

	b := &wslBridge{
		distro:     distro,
		targetAddr: targetAddr,
		wslPort:    port,
		proc:       proc,
		reader:     reader,
		streams:    make(map[uint32]*bridgeStream),
		pings:      make(map[uint32]chan struct{}),
		done:       make(chan struct{}),
		waitDone:   waitDone,
	}
	go b.readLoop()
	return b, nil
}

func terminateBridgeProc(proc *bridgeProcess, waitDone <-chan struct{}) {
	if proc.stdin != nil {
		_ = proc.stdin.Close()
	}
	if proc.stdout != nil {
		_ = proc.stdout.Close()
	}
	select {
	case <-waitDone:
		return
	case <-time.After(300 * time.Millisecond):
	}
	if proc.kill != nil {
		proc.kill()
	}
	select {
	case <-waitDone:
	case <-time.After(500 * time.Millisecond):
	}
}

func (b *wslBridge) Alive() bool {
	select {
	case <-b.done:
		return false
	case <-b.waitDone:
		return false
	default:
		return true
	}
}

func (b *wslBridge) Close() error {
	b.closeOnce.Do(func() {
		close(b.done)
		b.mu.Lock()
		b.closed = true
		streams := make([]*bridgeStream, 0, len(b.streams))
		for _, st := range b.streams {
			streams = append(streams, st)
		}
		b.streams = make(map[uint32]*bridgeStream)
		for id, ch := range b.pings {
			close(ch)
			delete(b.pings, id)
		}
		b.mu.Unlock()

		for _, st := range streams {
			st.abort(false)
		}
		if b.proc.stdin != nil {
			_ = b.proc.stdin.Close()
		}
		select {
		case <-b.waitDone:
		case <-time.After(500 * time.Millisecond):
			if b.proc.kill != nil {
				b.proc.kill()
			}
			select {
			case <-b.waitDone:
			case <-time.After(500 * time.Millisecond):
			}
		}
		if b.proc.stdout != nil {
			_ = b.proc.stdout.Close()
		}
	})
	return nil
}

func (b *wslBridge) Ping(ctx context.Context) error {
	if !b.Alive() {
		return errors.New("bridge closed")
	}
	nonce := b.nextPing.Add(1)
	ch := make(chan struct{})
	b.mu.Lock()
	if b.closed {
		b.mu.Unlock()
		return errors.New("bridge closed")
	}
	b.pings[nonce] = ch
	b.mu.Unlock()

	cleanup := func() {
		b.mu.Lock()
		if cur, ok := b.pings[nonce]; ok && cur == ch {
			delete(b.pings, nonce)
		}
		b.mu.Unlock()
	}

	if err := b.sendFrame(framePing, nonce, nil); err != nil {
		cleanup()
		return err
	}
	select {
	case <-ch:
		return nil
	case <-b.done:
		cleanup()
		return errors.New("bridge closed")
	case <-b.waitDone:
		cleanup()
		return errors.New("bridge exited")
	case <-ctx.Done():
		cleanup()
		return ctx.Err()
	}
}

func (b *wslBridge) sendFrame(ftype byte, streamID uint32, payload []byte) error {
	if len(payload) > bridgeMaxFrameLen {
		return fmt.Errorf("frame payload too large: %d", len(payload))
	}
	var hdr [9]byte
	hdr[0] = ftype
	binary.BigEndian.PutUint32(hdr[1:5], streamID)
	binary.BigEndian.PutUint32(hdr[5:9], uint32(len(payload)))

	b.writeMu.Lock()
	defer b.writeMu.Unlock()
	select {
	case <-b.done:
		return errors.New("bridge closed")
	default:
	}
	if _, err := b.proc.stdin.Write(hdr[:]); err != nil {
		return err
	}
	if len(payload) > 0 {
		if _, err := b.proc.stdin.Write(payload); err != nil {
			return err
		}
	}
	return nil
}

func (b *wslBridge) removeStream(id uint32) {
	b.mu.Lock()
	delete(b.streams, id)
	b.mu.Unlock()
}

func (b *wslBridge) readLoop() {
	defer func() { _ = b.Close() }()
	var hdr [9]byte
	for {
		if _, err := io.ReadFull(b.reader, hdr[:]); err != nil {
			return
		}
		ftype := hdr[0]
		streamID := binary.BigEndian.Uint32(hdr[1:5])
		length := binary.BigEndian.Uint32(hdr[5:9])
		if length > bridgeMaxFrameLen {
			return
		}
		var payload []byte
		if length > 0 {
			payload = make([]byte, length)
			if _, err := io.ReadFull(b.reader, payload); err != nil {
				return
			}
		}

		switch ftype {
		case framePong:
			b.mu.Lock()
			if ch, ok := b.pings[streamID]; ok {
				delete(b.pings, streamID)
				close(ch)
			}
			b.mu.Unlock()
		case frameOpen:
			st := newBridgeStream(streamID, b)
			b.mu.Lock()
			if b.closed {
				b.mu.Unlock()
				return
			}
			b.streams[streamID] = st
			b.mu.Unlock()
			go b.runStream(st)
		case frameData:
			b.mu.Lock()
			st := b.streams[streamID]
			b.mu.Unlock()
			if st == nil {
				continue
			}
			st.mu.Lock()
			if !st.closed {
				st.inQueue = append(st.inQueue, payload)
				st.cond.Broadcast()
			}
			st.mu.Unlock()
		case frameFin:
			b.mu.Lock()
			st := b.streams[streamID]
			b.mu.Unlock()
			if st == nil {
				continue
			}
			st.mu.Lock()
			st.inFin = true
			st.cond.Broadcast()
			st.mu.Unlock()
		case frameRst:
			b.mu.Lock()
			st := b.streams[streamID]
			b.mu.Unlock()
			if st != nil {
				st.abort(false)
			}
		case frameWindow:
			if len(payload) != 4 {
				continue
			}
			credit := int(binary.BigEndian.Uint32(payload))
			if credit <= 0 {
				continue
			}
			b.mu.Lock()
			st := b.streams[streamID]
			b.mu.Unlock()
			if st == nil {
				continue
			}
			st.mu.Lock()
			st.sendWindow += credit
			st.cond.Broadcast()
			st.mu.Unlock()
		}
	}
}

func (b *wslBridge) runStream(st *bridgeStream) {
	dialCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	dialDone := make(chan struct{})
	go func() {
		select {
		case <-b.done:
			cancel()
		case <-dialDone:
		}
	}()
	conn, err := (&net.Dialer{}).DialContext(dialCtx, "tcp", b.targetAddr)
	close(dialDone)
	cancel()
	if err != nil {
		st.abort(true)
		return
	}
	if tc, ok := conn.(*net.TCPConn); ok {
		_ = tc.SetNoDelay(true)
	}

	st.mu.Lock()
	if st.closed {
		st.mu.Unlock()
		_ = conn.Close()
		return
	}
	st.conn = conn
	st.mu.Unlock()

	go b.tcpToPipe(st, conn)
	b.pipeToTCP(st, conn)
}

func (b *wslBridge) pipeToTCP(st *bridgeStream, conn net.Conn) {
	consumed := 0
	for {
		st.mu.Lock()
		for len(st.inQueue) == 0 && !st.inFin && !st.closed {
			st.cond.Wait()
		}
		if st.closed {
			st.mu.Unlock()
			return
		}
		batch := st.inQueue
		st.inQueue = nil
		fin := st.inFin
		st.mu.Unlock()

		for _, chunk := range batch {
			if len(chunk) == 0 {
				continue
			}
			if err := writeAllConn(conn, chunk); err != nil {
				st.abort(true)
				return
			}
			consumed += len(chunk)
			if consumed >= bridgeWindowThreshold {
				var winBuf [4]byte
				binary.BigEndian.PutUint32(winBuf[:], uint32(consumed))
				if err := b.sendFrame(frameWindow, st.id, winBuf[:]); err != nil {
					st.abort(false)
					return
				}
				consumed = 0
			}
		}
		if fin {
			if consumed > 0 {
				var winBuf [4]byte
				binary.BigEndian.PutUint32(winBuf[:], uint32(consumed))
				if err := b.sendFrame(frameWindow, st.id, winBuf[:]); err != nil {
					st.abort(false)
					return
				}
				consumed = 0
			}
			if cw, ok := conn.(interface{ CloseWrite() error }); ok {
				_ = cw.CloseWrite()
			}
			st.finishHalf(true)
			return
		}
	}
}

func writeAllConn(conn net.Conn, data []byte) error {
	for len(data) > 0 {
		n, err := conn.Write(data)
		if err != nil {
			return err
		}
		if n <= 0 {
			return io.ErrShortWrite
		}
		data = data[n:]
	}
	return nil
}

func (b *wslBridge) tcpToPipe(st *bridgeStream, conn net.Conn) {
	buf := make([]byte, bridgeMaxChunk)
	for {
		n, err := conn.Read(buf)
		if n > 0 {
			off := 0
			for off < n {
				st.mu.Lock()
				for st.sendWindow <= 0 && !st.closed {
					st.cond.Wait()
				}
				if st.closed {
					st.mu.Unlock()
					return
				}
				take := n - off
				if take > st.sendWindow {
					take = st.sendWindow
				}
				st.sendWindow -= take
				st.mu.Unlock()

				if sendErr := b.sendFrame(frameData, st.id, buf[off:off+take]); sendErr != nil {
					st.abort(false)
					return
				}
				off += take
			}
		}
		if err != nil {
			if errors.Is(err, io.EOF) {
				_ = b.sendFrame(frameFin, st.id, nil)
				st.finishHalf(false)
				return
			}
			st.abort(true)
			return
		}
	}
}

// wslBridgeManager manages one on-demand WSL loopback bridge per distro.
// Its lock must never be acquired while holding Service.mu.
type wslBridgeManager struct {
	mu      sync.Mutex
	spawner bridgeSpawner
	bridges map[string]*wslBridge
	inFlight map[string]*sync.Mutex
	gen     uint64
}

func newWSLBridgeManager(spawner bridgeSpawner) *wslBridgeManager {
	if spawner == nil {
		spawner = spawnWSLBridgeProcess
	}
	return &wslBridgeManager{
		spawner:  spawner,
		bridges:  make(map[string]*wslBridge),
		inFlight: make(map[string]*sync.Mutex),
	}
}

func (m *wslBridgeManager) distroLock(distro string) *sync.Mutex {
	m.mu.Lock()
	defer m.mu.Unlock()
	lk := m.inFlight[distro]
	if lk == nil {
		lk = &sync.Mutex{}
		m.inFlight[distro] = lk
	}
	return lk
}

func (m *wslBridgeManager) Ensure(ctx context.Context, distro, targetAddr string) (string, error) {
	distro = strings.TrimSpace(distro)
	if distro == "" {
		return "", errors.New("未检测到可用的 WSL 发行版")
	}
	if strings.TrimSpace(targetAddr) == "" {
		return "", errors.New("AI 代理入口地址为空")
	}

	dlk := m.distroLock(distro)
	dlk.Lock()
	defer dlk.Unlock()

	m.mu.Lock()
	existing := m.bridges[distro]
	gen := m.gen
	spawner := m.spawner
	m.mu.Unlock()

	if existing != nil && existing.targetAddr == targetAddr && existing.Alive() {
		pingCtx, cancel := context.WithTimeout(ctx, bridgePingTimeout)
		pingErr := existing.Ping(pingCtx)
		cancel()
		if pingErr == nil {
			return fmt.Sprintf("http://127.0.0.1:%d", existing.wslPort), nil
		}
		_ = existing.Close()
		m.mu.Lock()
		if m.bridges[distro] == existing {
			delete(m.bridges, distro)
		}
		m.mu.Unlock()
	} else if existing != nil {
		_ = existing.Close()
		m.mu.Lock()
		if m.bridges[distro] == existing {
			delete(m.bridges, distro)
		}
		m.mu.Unlock()
	}

	b, err := startWSLBridge(ctx, spawner, distro, targetAddr)
	if err != nil {
		return "", err
	}

	m.mu.Lock()
	if m.gen != gen {
		m.mu.Unlock()
		_ = b.Close()
		return "", errors.New("AI 代理分流状态已变更，请重试")
	}
	old := m.bridges[distro]
	m.bridges[distro] = b
	m.mu.Unlock()

	if old != nil {
		_ = old.Close()
	}
	return fmt.Sprintf("http://127.0.0.1:%d", b.wslPort), nil
}

// UpdateTarget closes bridges whose target port no longer matches targetAddr.
func (m *wslBridgeManager) UpdateTarget(targetAddr string) {
	m.mu.Lock()
	var toClose []*wslBridge
	for distro, b := range m.bridges {
		if b.targetAddr != targetAddr {
			toClose = append(toClose, b)
			delete(m.bridges, distro)
		}
	}
	if len(toClose) > 0 {
		m.gen++
	}
	m.mu.Unlock()

	for _, b := range toClose {
		_ = b.Close()
	}
}

func (m *wslBridgeManager) CloseAll() {
	m.mu.Lock()
	m.gen++
	toClose := make([]*wslBridge, 0, len(m.bridges))
	for distro, b := range m.bridges {
		toClose = append(toClose, b)
		delete(m.bridges, distro)
	}
	m.mu.Unlock()

	for _, b := range toClose {
		_ = b.Close()
	}
}
