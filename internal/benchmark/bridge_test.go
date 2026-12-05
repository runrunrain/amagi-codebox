package benchmark

import (
	"encoding/json"
	"os"
	"runtime"
	"strings"
	"testing"
)

func TestWSLBridge(t *testing.T) {
	if runtime.GOOS != "windows" || os.Getenv("CODEBOX_BENCHMARK_WSL_TEST") != "1" {
		t.Skip("opt-in WSL integration")
	}
	value, err := Call("overview", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	var info struct {
		Distro  string
		Version string
	}
	if json.Unmarshal([]byte(value), &info) != nil || info.Distro == "" || info.Version == "" {
		t.Fatalf("incomplete WSL overview: %s", value)
	}
	if _, err := Call("detail", "../escape", nil); err == nil || !strings.Contains(err.Error(), "标识") {
		t.Fatalf("invalid handle: %v", err)
	}
}
