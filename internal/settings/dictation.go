package settings

import (
	"errors"
	"slices"
	"strings"
)

type VoicePreset struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

type DictationSettings struct {
	Presets []VoicePreset `json:"presets"`
	Active  int           `json:"active"`
}

func cloneDictation(d *DictationSettings) *DictationSettings {
	if d == nil {
		return nil
	}
	return &DictationSettings{Presets: slices.Clone(d.Presets), Active: d.Active}
}

func (d DictationSettings) validate() error {
	if len(d.Presets) == 0 || d.Active < 0 || d.Active >= len(d.Presets) {
		return errors.New("请选择一个听写预设")
	}
	seen := map[VoicePreset]bool{}
	for _, p := range d.Presets {
		if strings.TrimSpace(p.Provider) == "" || strings.TrimSpace(p.Model) == "" {
			return errors.New("请为每个听写预设指定提供商和模型 ID")
		}
		if seen[p] {
			return errors.New("听写预设的提供商和模型重复")
		}
		seen[p] = true
	}
	return nil
}

func (s *Service) GetDictationSettings() DictationSettings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if d := cloneDictation(s.settings.Dictation); d != nil {
		return *d
	}
	return DictationSettings{Presets: []VoicePreset{{Provider: "openai", Model: "gpt-transcribe"}}}
}

func (s *Service) SetDictationSettings(d DictationSettings) error {
	next := cloneDictation(&d)
	for i := range next.Presets {
		next.Presets[i].Provider = strings.TrimSpace(next.Presets[i].Provider)
		next.Presets[i].Model = strings.TrimSpace(next.Presets[i].Model)
	}
	if err := next.validate(); err != nil {
		return err
	}
	s.saveMu.Lock()
	defer s.saveMu.Unlock()
	s.mu.Lock()
	previous := s.settings.Dictation
	s.settings.Dictation = next
	s.mu.Unlock()
	if err := s.saveLocked(); err != nil {
		s.mu.Lock()
		s.settings.Dictation = previous
		s.mu.Unlock()
		return err
	}
	return nil
}
