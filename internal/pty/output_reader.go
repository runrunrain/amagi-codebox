//go:build windows || darwin

package pty

import "fmt"

// BindOutputReader pins a reader to one PTY instance. A restart reusing the
// CodeBox session ID must never expose the new process to the old plane.
func (s *Service) BindOutputReader(id string) (OutputReader, error) {
	s.mu.Lock()
	ps := s.sessions[id]
	s.mu.Unlock()
	if ps == nil {
		return nil, fmt.Errorf("PTY not found: %s", id)
	}
	return func(after int64) (OutputWindow, error) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.sessions[id] != ps {
			return OutputWindow{}, fmt.Errorf("PTY ended: %s", id)
		}
		ps.historyMu.Lock()
		out := outputWindow(ps.outputHistory, ps.outputBytes, after)
		ps.historyMu.Unlock()
		out.Cols, out.Rows = ps.outputDimensions()
		return out, nil
	}, nil
}
