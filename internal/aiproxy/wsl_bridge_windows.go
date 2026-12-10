//go:build windows

package aiproxy

import (
	"context"
	"errors"
	"os/exec"
	"sync"
	"syscall"
	"unsafe"

	"amagi-codebox/internal/platform"
)

var (
	bridgeKernel32                     = syscall.NewLazyDLL("kernel32.dll")
	bridgeProcOpenProcess              = bridgeKernel32.NewProc("OpenProcess")
	bridgeProcCreateJobObjectW         = bridgeKernel32.NewProc("CreateJobObjectW")
	bridgeProcSetInformationJobObject  = bridgeKernel32.NewProc("SetInformationJobObject")
	bridgeProcAssignProcessToJobObject = bridgeKernel32.NewProc("AssignProcessToJobObject")
	bridgeProcCloseHandle              = bridgeKernel32.NewProc("CloseHandle")
)

const (
	bridgeProcessTerminate                = 0x0001
	bridgeProcessSetQuota                 = 0x0100
	bridgeJobObjectExtendedLimitInfoClass = 9
	bridgeJobObjectLimitKillOnJobClose    = 0x2000
)

type bridgeIOCounters struct {
	ReadOperationCount, WriteOperationCount, OtherOperationCount uint64
	ReadTransferCount, WriteTransferCount, OtherTransferCount    uint64
}

type bridgeJobObjectBasicLimitInformation struct {
	PerProcessUserTimeLimit int64
	PerJobUserTimeLimit     int64
	LimitFlags              uint32
	MinimumWorkingSetSize   uintptr
	MaximumWorkingSetSize   uintptr
	ActiveProcessLimit      uint32
	Affinity                uintptr
	PriorityClass           uint32
	SchedulingClass         uint32
}

type bridgeJobObjectExtendedLimitInformation struct {
	BasicLimitInformation bridgeJobObjectBasicLimitInformation
	IoInfo                bridgeIOCounters
	ProcessMemoryLimit    uintptr
	JobMemoryLimit        uintptr
	PeakProcessMemoryUsed uintptr
	PeakJobMemoryUsed     uintptr
}

func bridgeCloseHandle(h uintptr) {
	if h != 0 {
		_, _, _ = bridgeProcCloseHandle.Call(h)
	}
}

func tieBridgeProcessToJob(pid int) uintptr {
	if pid <= 0 {
		return 0
	}
	h, _, _ := bridgeProcOpenProcess.Call(bridgeProcessTerminate|bridgeProcessSetQuota, 0, uintptr(pid))
	if h == 0 {
		return 0
	}
	defer bridgeCloseHandle(h)

	job, _, _ := bridgeProcCreateJobObjectW.Call(0, 0)
	if job == 0 {
		return 0
	}
	var info bridgeJobObjectExtendedLimitInformation
	info.BasicLimitInformation.LimitFlags = bridgeJobObjectLimitKillOnJobClose
	_, _, _ = bridgeProcSetInformationJobObject.Call(
		job,
		bridgeJobObjectExtendedLimitInfoClass,
		uintptr(unsafe.Pointer(&info)),
		unsafe.Sizeof(info),
	)
	if r, _, _ := bridgeProcAssignProcessToJobObject.Call(job, h); r == 0 {
		bridgeCloseHandle(job)
		return 0
	}
	return job
}

func spawnWSLBridgeProcess(ctx context.Context, distro string) (*bridgeProcess, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	// Do NOT use exec.CommandContext(ctx, ...): ctx is the startup timeout
	// context and cancelling it after handshake would kill the long-lived daemon.
	cmd := exec.Command(
		"wsl.exe", "-d", distro, "--exec", "sh", "-c",
		wslBridgeBootstrapSH, "_", wslBridgePythonB64, wslBridgeNodeB64,
	)
	platform.SuppressConsoleWindow(cmd)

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
		return nil, errors.New("无法启动 wsl.exe 代理桥接：" + err.Error())
	}

	var jobMu sync.Mutex
	var job uintptr
	if cmd.Process != nil {
		job = tieBridgeProcessToJob(cmd.Process.Pid)
	}
	releaseJob := func() {
		jobMu.Lock()
		h := job
		job = 0
		jobMu.Unlock()
		bridgeCloseHandle(h)
	}

	return &bridgeProcess{
		stdin:  stdin,
		stdout: stdout,
		stderr: stderr,
		wait: func() error {
			err := cmd.Wait()
			releaseJob()
			return err
		},
		kill: func() {
			if cmd.Process != nil {
				_ = cmd.Process.Kill()
			}
			releaseJob()
		},
	}, nil
}
