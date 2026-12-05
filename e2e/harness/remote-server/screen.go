package main

import (
	"context"
	"os"
	"sync"

	"amagi-codebox/internal/claudewebui"
	"amagi-codebox/internal/logging"
	"amagi-codebox/internal/pty"
	"amagi-codebox/internal/remote"
	"amagi-codebox/internal/remote/contract"
	"amagi-codebox/internal/settings"
	"amagi-codebox/internal/webui"
)

// The v1 test server runs the shipped Web page and proxy against a fake CLI.
// Each launch gets a separate screen, so a previous reader cannot see new output.
type screenFixture struct {
	remote.AppInterface // legacy desktop API is outside the v1 harness
	mu                  sync.Mutex
	runs                map[string]*fixtureRun
	planes              *claudewebui.Manager
	control             *remote.ControlRuntime
}

type fixtureRun struct {
	info  remote.SessionWebUIInfo
	bytes []byte
	end   int64
}

func newScreenFixture(log *logging.Service, control *remote.ControlRuntime) *screenFixture {
	return &screenFixture{runs: make(map[string]*fixtureRun), planes: claudewebui.NewManager(log), control: control}
}

func (f *screenFixture) GetSettingsService() *settings.Service { return nil }

func (f *screenFixture) GetSessionWebUI(id string) (remote.SessionWebUIInfo, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r := f.runs[id]; r != nil {
		return r.info, true
	}
	return remote.SessionWebUIInfo{State: "unknown"}, true
}

func (f *screenFixture) ProbeSessionWebUI(id string) (remote.SessionWebUIInfo, bool) {
	return f.GetSessionWebUI(id)
}

func (f *screenFixture) start(id string) error {
	token, err := webui.GenerateToken()
	if err != nil {
		return err
	}
	r := &fixtureRun{}
	read := func(after int64) (pty.OutputWindow, error) {
		f.mu.Lock()
		defer f.mu.Unlock()
		start := r.end - int64(len(r.bytes))
		reset := after < start || after > r.end
		if reset {
			after = start
		}
		return pty.OutputWindow{V: 1, Reset: reset, Cursor: r.end, Cols: 80, Rows: 24, Data: append([]byte(nil), r.bytes[after-start:]...)}, nil
	}
	port, err := f.planes.Start(claudewebui.PlaneConfig{SessionID: id, AppType: "codex", PID: os.Getpid(), Token: token, ReadOutput: read}, f)
	if err != nil {
		return err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	r.info = remote.SessionWebUIInfo{State: "available", Port: port, Token: token}
	f.runs[id] = r
	return nil
}

func (f *screenFixture) end(id string) {
	f.planes.Stop(id)
	f.mu.Lock()
	defer f.mu.Unlock()
	if r := f.runs[id]; r != nil {
		r.info = remote.SessionWebUIInfo{State: "ended"}
		r.bytes = nil
	}
}

func (f *screenFixture) appendOutput(id string, data []byte) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r := f.runs[id]; r != nil && r.info.State == "available" {
		r.bytes = append(r.bytes, data...)
		r.end += int64(len(data))
		if len(r.bytes) > 1<<20 {
			r.bytes = r.bytes[len(r.bytes)-(1<<20):]
		}
	}
}

func (f *screenFixture) WriteInput(ctx context.Context, id string, data []byte) error {
	return f.control.DesktopInput(ctx, contract.SessionID(id), data)
}
func (f *screenFixture) PasteChunk(ctx context.Context, id string, data []byte) error {
	return f.control.DesktopPasteChunk(ctx, contract.SessionID(id), data)
}
func (f *screenFixture) DeviceWrite(ctx context.Context, id, device string, data []byte) error {
	return f.control.DevicePlaneInput(ctx, contract.SessionID(id), contract.DeviceID(device), data)
}
func (f *screenFixture) DevicePasteChunk(ctx context.Context, id, device string, data []byte) error {
	return f.control.DevicePlanePasteChunk(ctx, contract.SessionID(id), contract.DeviceID(device), data)
}
