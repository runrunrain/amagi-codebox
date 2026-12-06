package main

import (
	"context"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"amagi-codebox/internal/config"
	"amagi-codebox/internal/settings"
)

func TestDictationUsesSelectedVoicePresetAndStoredKey(t *testing.T) {
	app, dir := newTestAppWithConfigDir(t)
	app.Settings = settings.NewService(dir)
	app.ctx = context.Background()
	if err := app.Settings.Load(); err != nil {
		t.Fatal(err)
	}
	d := app.Settings.GetDictationSettings()
	if len(d.Presets) != 1 || d.Presets[0].Model != "gpt-transcribe" {
		t.Fatalf("default: %+v", d)
	}
	d.Presets = append(d.Presets, settings.VoicePreset{Provider: "speech", Model: "custom/asr"})
	d.Active = 1
	if err := app.Settings.SetDictationSettings(d); err != nil {
		t.Fatal(err)
	}
	if err := app.Settings.Load(); err != nil {
		t.Fatal(err)
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/gateway/v1/audio/transcriptions" || r.Header.Get("Authorization") != "Bearer test-voice" || r.Method != "POST" {
			t.Errorf("unexpected speech request: %s %s", r.Method, r.URL.Path)
		}
		if r.FormValue("model") != "custom/asr" {
			t.Error("wrong model")
		}
		f, h, err := r.FormFile("file")
		if err != nil {
			t.Error(err)
			return
		}
		defer f.Close()
		b, _ := io.ReadAll(f)
		if h.Filename != "dictation.webm" || string(b) != "audio" {
			t.Error("wrong audio")
		}
		_, _ = io.WriteString(w, `{"text":"  检查这个函数  "}`)
	}))
	defer server.Close()
	p := config.Provider{OpenAI: &config.OpenAIFormat{Enabled: true, BaseURL: server.URL + "/gateway/v1/responses"}}
	if err := app.Config.SaveProvider("speech", p); err != nil {
		t.Fatal(err)
	}
	audio := base64.StdEncoding.EncodeToString([]byte("audio"))
	t.Setenv("OPENAI_API_KEY", "other-key")
	if _, err := app.TranscribeDictation(audio, "audio/webm"); err == nil || !strings.Contains(err.Error(), "API Key") {
		t.Fatalf("missing key: %v", err)
	}
	if err := app.Secrets.SetAPIKey("speech", "test-voice"); err != nil {
		t.Fatal(err)
	}
	got, err := app.TranscribeDictation(audio, "audio/webm;codecs=opus")
	if err != nil || got != "检查这个函数" {
		t.Fatalf("dictation = %q, %v", got, err)
	}

	d.Active = 2
	if err := app.Settings.SetDictationSettings(d); err == nil {
		t.Fatal("accepted missing preset")
	}
	if app.Settings.GetDictationSettings().Active != 1 {
		t.Fatal("invalid selection replaced working preset")
	}
}
