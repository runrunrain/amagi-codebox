package pty

// OutputWindow contains PTY bytes strictly after a browser's byte cursor.
// Reset asks the terminal emulator to replay the retained window from scratch.
type OutputWindow struct {
	V      int    `json:"v"`
	Cursor int64  `json:"cursor"`
	Reset  bool   `json:"reset"`
	Cols   int    `json:"cols"`
	Rows   int    `json:"rows"`
	Data   []byte `json:"data,omitempty"`
}

type OutputReader func(after int64) (OutputWindow, error)

func outputWindow(history []byte, end, after int64) OutputWindow {
	start := end - int64(len(history))
	reset := after < start || after > end
	if reset {
		after = start
	}
	return OutputWindow{V: 1, Cursor: end, Reset: reset, Data: append([]byte(nil), history[after-start:]...)}
}
