package aiproxy

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"amagi-codebox/internal/platform"
)

func hasUsableRuntime(bin string, args ...string) bool {
	p, err := exec.LookPath(bin)
	if err != nil || p == "" {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, p, args...)
	return cmd.Run() == nil
}

func localPeerSpawner(runtimeBin string, args []string) bridgeSpawner {
	return func(ctx context.Context, _ string) (*bridgeProcess, error) {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		cmd := exec.Command(runtimeBin, args...)
		stdin, err := cmd.StdinPipe()
		if err != nil {
			return nil, err
		}
		stdout, err := cmd.StdoutPipe()
		if err != nil {
			_ = stdin.Close()
			return nil, err
		}
		stderr := newCappedBuffer(512)
		cmd.Stderr = stderr
		if err := cmd.Start(); err != nil {
			_ = stdin.Close()
			_ = stdout.Close()
			return nil, err
		}
		return &bridgeProcess{
			stdin:  stdin,
			stdout: stdout,
			stderr: stderr,
			wait:   cmd.Wait,
			kill: func() {
				if cmd.Process != nil {
					_ = cmd.Process.Kill()
				}
			},
		}, nil
	}
}

func testBridgeRuntimes(t *testing.T) []struct {
	name    string
	spawner bridgeSpawner
} {
	t.Helper()
	var runtimes []struct {
		name    string
		spawner bridgeSpawner
	}
	if hasUsableRuntime("python3", "--version") {
		runtimes = append(runtimes, struct {
			name    string
			spawner bridgeSpawner
		}{
			name: "python3",
			spawner: localPeerSpawner("python3", []string{
				"-u", "-c", wslBridgePythonScript,
			}),
		})
	}
	if hasUsableRuntime("node", "--version") {
		runtimes = append(runtimes, struct {
			name    string
			spawner bridgeSpawner
		}{
			name: "node",
			spawner: localPeerSpawner("node", []string{
				"-e", wslBridgeNodeScript,
			}),
		})
	}
	if len(runtimes) == 0 {
		t.Skip("neither python3 nor node is available on PATH")
	}
	return runtimes
}

func TestWSLBridgeTransferAndLifecycle(t *testing.T) {
	for _, rt := range testBridgeRuntimes(t) {
		t.Run(rt.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/hello":
					_, _ = w.Write([]byte("ok:" + r.URL.Query().Get("i")))
				case "/stream":
					body, err := io.ReadAll(r.Body)
					if err != nil {
						http.Error(w, err.Error(), http.StatusBadRequest)
						return
					}
					sum := sha256.Sum256(body)
					w.Header().Set("X-Sha256", fmt.Sprintf("%x", sum))
					_, _ = w.Write(body)
				default:
					http.NotFound(w, r)
				}
			}))
			defer srv.Close()

			targetAddr := strings.TrimPrefix(srv.URL, "http://")
			mgr := newWSLBridgeManager(rt.spawner)
			defer mgr.CloseAll()

			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()

			bridgeURL, err := mgr.Ensure(ctx, "Ubuntu", targetAddr)
			if err != nil {
				t.Fatalf("Ensure failed: %v", err)
			}

			// 1. Single HTTP request
			resp, err := http.Get(bridgeURL + "/hello?i=single")
			if err != nil {
				t.Fatalf("single GET failed: %v", err)
			}
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			if string(body) != "ok:single" {
				t.Fatalf("single GET body = %q, want ok:single", string(body))
			}

			// 2. 16 concurrent requests
			var wg sync.WaitGroup
			errCh := make(chan error, 16)
			for i := 0; i < 16; i++ {
				wg.Add(1)
				go func(idx int) {
					defer wg.Done()
					r, gerr := http.Get(fmt.Sprintf("%s/hello?i=%d", bridgeURL, idx))
					if gerr != nil {
						errCh <- gerr
						return
					}
					b, rerr := io.ReadAll(r.Body)
					r.Body.Close()
					if rerr != nil {
						errCh <- rerr
						return
					}
					if string(b) != fmt.Sprintf("ok:%d", idx) {
						errCh <- fmt.Errorf("got %q want ok:%d", string(b), idx)
					}
				}(i)
			}
			wg.Wait()
			close(errCh)
			for gerr := range errCh {
				t.Fatalf("concurrent GET failed: %v", gerr)
			}

			// 3. >1 MiB streaming transfer (exercises flow-control window updates)
			large := make([]byte, 1536*1024)
			if _, err := rand.Read(large); err != nil {
				t.Fatal(err)
			}
			wantSum := fmt.Sprintf("%x", sha256.Sum256(large))
			postResp, err := http.Post(bridgeURL+"/stream", "application/octet-stream", bytes.NewReader(large))
			if err != nil {
				t.Fatalf("large POST failed: %v", err)
			}
			gotLarge, err := io.ReadAll(postResp.Body)
			postResp.Body.Close()
			if err != nil {
				t.Fatalf("read large POST response failed: %v", err)
			}
			if postResp.Header.Get("X-Sha256") != wantSum || !bytes.Equal(gotLarge, large) {
				t.Fatalf("large stream mismatch: got len=%d header=%s want=%s", len(gotLarge), postResp.Header.Get("X-Sha256"), wantSum)
			}

			// 4. Ping succeeds while alive
			mgr.mu.Lock()
			b := mgr.bridges["Ubuntu"]
			mgr.mu.Unlock()
			if b == nil {
				t.Fatal("expected active bridge")
			}
			if err := b.Ping(ctx); err != nil {
				t.Fatalf("Ping failed: %v", err)
			}

			// 5. UpdateTarget keeps bridge when targetAddr unchanged
			mgr.UpdateTarget(targetAddr)
			reusedURL, err := mgr.Ensure(ctx, "Ubuntu", targetAddr)
			if err != nil || reusedURL != bridgeURL {
				t.Fatalf("expected bridge reuse when target unchanged: got %q (%v), want %q", reusedURL, err, bridgeURL)
			}

			// 6. Kill peer process -> Ensure detects death and respawns
			b.proc.kill()
			<-b.waitDone
			respawnedURL, err := mgr.Ensure(ctx, "Ubuntu", targetAddr)
			if err != nil {
				t.Fatalf("Ensure after peer death failed: %v", err)
			}
			resp2, err := http.Get(respawnedURL + "/hello?i=respawn")
			if err != nil {
				t.Fatalf("GET after respawn failed: %v", err)
			}
			b2, _ := io.ReadAll(resp2.Body)
			resp2.Body.Close()
			if string(b2) != "ok:respawn" {
				t.Fatalf("GET after respawn = %q, want ok:respawn", string(b2))
			}

			// 7. UpdateTarget replaces bridge when port changes
			srv2 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte("srv2"))
			}))
			defer srv2.Close()
			target2 := strings.TrimPrefix(srv2.URL, "http://")
			mgr.UpdateTarget(target2)
			newURL, err := mgr.Ensure(ctx, "Ubuntu", target2)
			if err != nil {
				t.Fatalf("Ensure after target change failed: %v", err)
			}
			resp3, err := http.Get(newURL)
			if err != nil {
				t.Fatalf("GET on new target failed: %v", err)
			}
			b3, _ := io.ReadAll(resp3.Body)
			resp3.Body.Close()
			if string(b3) != "srv2" {
				t.Fatalf("new target body = %q, want srv2", string(b3))
			}
		})
	}
}

func TestWSLBridgeHalfCloseAndUnreachableTarget(t *testing.T) {
	for _, rt := range testBridgeRuntimes(t) {
		t.Run(rt.name, func(t *testing.T) {
			// Half-close echo server: reads until client EOF, then writes response.
			ln, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer ln.Close()
			go func() {
				for {
					c, aerr := ln.Accept()
					if aerr != nil {
						return
					}
					go func(conn net.Conn) {
						defer conn.Close()
						req, _ := io.ReadAll(conn)
						_, _ = conn.Write([]byte("ECHO:" + string(req)))
					}(c)
				}
			}()

			mgr := newWSLBridgeManager(rt.spawner)
			defer mgr.CloseAll()

			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()

			bridgeURL, err := mgr.Ensure(ctx, "Ubuntu", ln.Addr().String())
			if err != nil {
				t.Fatal(err)
			}
			bridgeAddr := strings.TrimPrefix(bridgeURL, "http://")

			conn, err := net.Dial("tcp", bridgeAddr)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := conn.Write([]byte("half-close-payload")); err != nil {
				t.Fatal(err)
			}
			if cw, ok := conn.(interface{ CloseWrite() error }); ok {
				if err := cw.CloseWrite(); err != nil {
					t.Fatal(err)
				}
			}
			resp, err := io.ReadAll(conn)
			_ = conn.Close()
			if err != nil {
				t.Fatalf("half-close read failed: %v", err)
			}
			if string(resp) != "ECHO:half-close-payload" {
				t.Fatalf("half-close response = %q, want ECHO:half-close-payload", string(resp))
			}

			// Unreachable target: pick an immediately closed port, verify client gets clean EOF/RST
			deadLn, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			deadAddr := deadLn.Addr().String()
			_ = deadLn.Close()

			mgr.UpdateTarget(deadAddr)
			deadURL, err := mgr.Ensure(ctx, "Ubuntu", deadAddr)
			if err != nil {
				t.Fatal(err)
			}
			deadConn, err := net.Dial("tcp", strings.TrimPrefix(deadURL, "http://"))
			if err != nil {
				t.Fatal(err)
			}
			_ = deadConn.SetReadDeadline(time.Now().Add(3 * time.Second))
			var tmp [1]byte
			_, readErr := deadConn.Read(tmp[:])
			_ = deadConn.Close()
			if readErr == nil {
				t.Fatal("expected error/EOF from unreachable target")
			}
		})
	}
}

func TestWSLBridgeHandshakeErrorsAndCloseRace(t *testing.T) {
	// 1. Bad handshake line
	badSpawner := func(context.Context, string) (*bridgeProcess, error) {
		stdinR, stdinW := io.Pipe()
		stdoutR, stdoutW := io.Pipe()
		go func() {
			_, _ = stdoutW.Write([]byte("INVALID_BANNER\n"))
			_ = stdoutW.Close()
		}()
		return &bridgeProcess{
			stdin:  stdinW,
			stdout: stdoutR,
			stderr: newCappedBuffer(512),
			wait:   func() error { _ = stdinR.Close(); return nil },
			kill:   func() { _ = stdinR.Close(); _ = stdoutW.Close() },
		}, nil
	}
	if _, err := startWSLBridge(context.Background(), badSpawner, "Ubuntu", "127.0.0.1:18890"); err == nil || !strings.Contains(err.Error(), "握手失败") {
		t.Fatalf("expected handshake error, got %v", err)
	}

	// 2. Missing runtime stderr surfaced on EOF
	eofSpawner := func(context.Context, string) (*bridgeProcess, error) {
		stdinR, stdinW := io.Pipe()
		stdoutR, stdoutW := io.Pipe()
		stderr := newCappedBuffer(512)
		_, _ = stderr.Write([]byte("missing python3 and node in WSL distro\n"))
		_ = stdoutW.Close()
		return &bridgeProcess{
			stdin:  stdinW,
			stdout: stdoutR,
			stderr: stderr,
			wait:   func() error { _ = stdinR.Close(); return errors.New("exit status 127") },
			kill:   func() { _ = stdinR.Close() },
		}, nil
	}
	_, err := startWSLBridge(context.Background(), eofSpawner, "Ubuntu", "127.0.0.1:18890")
	if err == nil || !strings.Contains(err.Error(), "missing python3 and node") {
		t.Fatalf("expected stderr detail in error, got %v", err)
	}

	// 3. Handshake timeout kills process
	killed := make(chan struct{})
	hangSpawner := func(context.Context, string) (*bridgeProcess, error) {
		stdinR, stdinW := io.Pipe()
		stdoutR, stdoutW := io.Pipe()
		return &bridgeProcess{
			stdin:  stdinW,
			stdout: stdoutR,
			stderr: newCappedBuffer(512),
			wait:   func() error { <-killed; _ = stdinR.Close(); _ = stdoutW.Close(); return nil },
			kill:   func() { select { case <-killed: default: close(killed) } },
		}, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := startWSLBridge(ctx, hangSpawner, "Ubuntu", "127.0.0.1:18890"); err == nil || !strings.Contains(err.Error(), "超时") {
		t.Fatalf("expected timeout error, got %v", err)
	}

	// 4. CloseAll concurrent with Ensure never leaks a running bridge
	started := make(chan struct{})
	releaseHS := make(chan struct{})
	closedProc := make(chan struct{}, 1)
	raceSpawner := func(context.Context, string) (*bridgeProcess, error) {
		stdinR, stdinW := io.Pipe()
		stdoutR, stdoutW := io.Pipe()
		close(started)
		go func() {
			<-releaseHS
			_, _ = stdoutW.Write([]byte("CBXB1:45678\n"))
			// Keep stdout open until stdin closes
			_, _ = io.Copy(io.Discard, stdinR)
			_ = stdoutW.Close()
			select {
			case closedProc <- struct{}{}:
			default:
			}
		}()
		return &bridgeProcess{
			stdin:  stdinW,
			stdout: stdoutR,
			stderr: newCappedBuffer(512),
			wait:   func() error { <-closedProc; return nil },
			kill:   func() { _ = stdinR.Close(); _ = stdoutW.Close() },
		}, nil
	}
	mgr := newWSLBridgeManager(raceSpawner)
	ensureErrCh := make(chan error, 1)
	go func() {
		_, e := mgr.Ensure(context.Background(), "Ubuntu", "127.0.0.1:18890")
		ensureErrCh <- e
	}()
	<-started
	mgr.CloseAll()
	close(releaseHS)
	if e := <-ensureErrCh; e == nil {
		t.Fatal("expected Ensure to fail after concurrent CloseAll")
	}
	mgr.mu.Lock()
	remaining := len(mgr.bridges)
	mgr.mu.Unlock()
	if remaining != 0 {
		t.Fatalf("expected 0 bridges after CloseAll race, got %d", remaining)
	}
}

func TestWSLNATBridgeRealMachine(t *testing.T) {
	if runtime.GOOS != "windows" || os.Getenv("AMAGI_WSL_E2E") == "" {
		t.Skip("set AMAGI_WSL_E2E=1 on Windows to run real-machine WSL NAT bridge probe")
	}
	distro := platform.DefaultWSLDistro(nil)
	if distro == "" {
		t.Skip("no usable WSL distro installed")
	}
	if mode := platform.WSLNetworkingMode(nil); mode == "mirrored" {
		t.Logf("host .wslconfig networkingMode=%q; still verifying NAT bridge mechanics", mode)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("wsl-nat-bridge-ok:" + r.URL.Path))
	}))
	defer srv.Close()
	targetAddr := strings.TrimPrefix(srv.URL, "http://")

	mgr := newWSLBridgeManager(nil)
	defer mgr.CloseAll()

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	bridgeURL, err := mgr.Ensure(ctx, distro, targetAddr)
	if err != nil {
		t.Fatalf("real WSL bridge Ensure failed: %v", err)
	}
	portStr := strings.TrimPrefix(bridgeURL, "http://127.0.0.1:")
	port, err := strconv.Atoi(portStr)
	if err != nil || port <= 0 {
		t.Fatalf("unexpected bridgeURL %q", bridgeURL)
	}

	// Probe from inside WSL using python3 urllib or curl/node via sh.
	probeCmd := fmt.Sprintf(
		`if command -v python3 >/dev/null 2>&1; then python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:%d/ping', timeout=5).read().decode(), end='')"; elif command -v curl >/dev/null 2>&1; then curl -fsS http://127.0.0.1:%d/ping; else node -e "fetch('http://127.0.0.1:%d/ping').then(r=>r.text()).then(t=>process.stdout.write(t))"; fi`,
		port, port, port,
	)
	out, err := exec.CommandContext(ctx, "wsl.exe", "-d", distro, "--exec", "sh", "-c", probeCmd).Output()
	if err != nil {
		var exitErr *exec.ExitError
		stderr := ""
		if errors.As(err, &exitErr) {
			stderr = string(exitErr.Stderr)
		}
		t.Fatalf("WSL probe failed: %v (output=%q stderr=%q)", err, string(out), stderr)
	}
	if got := string(bytes.TrimSpace(out)); got != "wsl-nat-bridge-ok:/ping" {
		t.Fatalf("WSL probe got %q, want wsl-nat-bridge-ok:/ping", got)
	}

	// Sanity check buffered reader doesn't lose frames if multiple requests run in WSL
	r := bufio.NewReader(strings.NewReader(gotBodyCheck(t, ctx, distro, port)))
	line, _ := r.ReadString('\n')
	if !strings.Contains(line, "wsl-nat-bridge-ok:/second") {
		t.Fatalf("second WSL probe = %q", line)
	}
}

func gotBodyCheck(t *testing.T, ctx context.Context, distro string, port int) string {
	t.Helper()
	probeCmd := fmt.Sprintf(
		`if command -v python3 >/dev/null 2>&1; then python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:%d/second', timeout=5).read().decode())"; else curl -fsS http://127.0.0.1:%d/second; fi`,
		port, port,
	)
	out, err := exec.CommandContext(ctx, "wsl.exe", "-d", distro, "--exec", "sh", "-c", probeCmd).Output()
	if err != nil {
		t.Fatalf("second WSL probe failed: %v (%q)", err, string(out))
	}
	return string(out)
}
