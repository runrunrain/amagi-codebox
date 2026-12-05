//go:build windows || darwin

package pty

import "testing"

func TestWebOutputReaderIsIncrementalAndRunScoped(t *testing.T) {
	s := NewService(nil)
	ps := &PtySession{outputHistory: []byte("abcdef"), outputBytes: 10, currentCols: 90, currentRows: 30}
	s.sessions["s"] = ps
	read, err := s.BindOutputReader("s")
	if err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct {
		after int64
		reset bool
		data  string
	}{{-1, true, "abcdef"}, {2, true, "abcdef"}, {4, false, "abcdef"}, {8, false, "ef"}, {10, false, ""}, {11, true, "abcdef"}} {
		w, err := read(tt.after)
		if err != nil || w.Cursor != 10 || w.Cols != 90 || w.Rows != 30 || w.Reset != tt.reset || string(w.Data) != tt.data {
			t.Fatalf("after %d: window=%+v err=%v", tt.after, w, err)
		}
	}
	s.sessions["s"] = &PtySession{}
	if _, err := read(0); err == nil {
		t.Fatal("old reader followed a replacement PTY")
	}
}
