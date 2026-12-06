package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"strings"
	"time"

	"amagi-codebox/internal/config"
)

const maxDictationBytes = 25 * 1024 * 1024

// TranscribeDictation resolves the active voice preset independently of the terminal session.
func (a *App) TranscribeDictation(encoded, mediaType string) (string, error) {
	d := a.Settings.GetDictationSettings()
	if d.Active < 0 || d.Active >= len(d.Presets) {
		return "", errors.New("请在设置 → 终端中选择听写预设")
	}
	preset := d.Presets[d.Active]
	provider, err := a.Config.GetProvider(preset.Provider)
	if err != nil || !provider.IsOpenAICompatible() {
		return "", fmt.Errorf("请在设置 → 终端中为听写选择支持 OpenAI 转录接口的提供商（当前为 %s）", preset.Provider)
	}
	key := a.readStoredProviderAPIKey(preset.Provider, *provider)
	if key == "" {
		return "", fmt.Errorf("请在服务提供商 %s 中配置 API Key", preset.Provider)
	}
	ctx, cancel := context.WithTimeout(a.ctx, 2*time.Minute)
	defer cancel()
	client := a.aiProxyHTTPClient()
	defer client.CloseIdleConnections()
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return transcribeRecording(ctx, client, provider.EffectiveBaseURL("openai"), key, preset.Model, encoded, mediaType)
}

func transcribeRecording(ctx context.Context, client *http.Client, baseURL, key, model, encoded, mediaType string) (string, error) {
	u, err := url.Parse(baseURL)
	if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
		return "", errors.New("请检查听写提供商的 Base URL")
	}
	mediaType, _, err = mime.ParseMediaType(mediaType)
	extensions := map[string]string{"audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav"}
	ext := extensions[mediaType]
	if err != nil || ext == "" {
		return "", errors.New("不支持的录音格式")
	}
	if len(encoded) > base64.StdEncoding.EncodedLen(maxDictationBytes) {
		return "", errors.New("录音超过 25 MiB")
	}
	audio, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(audio) == 0 || len(audio) > maxDictationBytes {
		return "", errors.New("录音数据无效")
	}

	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	if err := form.WriteField("model", model); err != nil {
		return "", err
	}
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", mime.FormatMediaType("form-data", map[string]string{"name": "file", "filename": "dictation." + ext}))
	header.Set("Content-Type", mediaType)
	part, err := form.CreatePart(header)
	if err != nil {
		return "", err
	}
	if _, err := part.Write(audio); err != nil {
		return "", err
	}
	if err := form.Close(); err != nil {
		return "", err
	}
	if strings.Trim(u.Path, "/") == "" && config.IsOfficialOpenAIBaseURL(baseURL) {
		u = u.JoinPath("v1")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.JoinPath("audio", "transcriptions").String(), &body)
	if err != nil {
		return "", errors.New("听写提供商地址无效")
	}
	req.Header.Set("Content-Type", form.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+key)
	res, err := client.Do(req)
	if err != nil {
		return "", errors.New("无法连接听写服务，请检查网络、代理和提供商地址")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("听写服务返回 HTTP %d，请检查提供商的转录接口、模型权限和额度", res.StatusCode)
	}
	var result struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&result); err != nil {
		return "", errors.New("听写服务返回了无效的转录结果")
	}
	result.Text = strings.TrimSpace(result.Text)
	if result.Text == "" {
		return "", errors.New("没有识别到语音，请再试一次")
	}
	if len(result.Text) > 128*1024 {
		return "", errors.New("转录结果超过输入框的 128 KiB 上限")
	}
	return result.Text, nil
}
