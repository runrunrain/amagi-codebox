package piconfig

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// npm on Windows puts the shim beside node_modules. On Unix the pi executable
// generally links into pi-coding-agent; pi-ai can be nested or hoisted.
func piCatalogDataDir() string {
	bin, err := exec.LookPath("pi")
	if err != nil {
		return ""
	}
	if real, err := filepath.EvalSymlinks(bin); err == nil {
		bin = real
	}
	for dir := filepath.Dir(bin); dir != filepath.Dir(dir); dir = filepath.Dir(dir) {
		for _, scope := range []string{"@earendil-works", "@mariozechner"} {
			modules := filepath.Join(dir, "node_modules", scope)
			for _, pkg := range []string{filepath.Join(modules, "pi-coding-agent", "node_modules", scope, "pi-ai"), filepath.Join(modules, "pi-ai")} {
				data := filepath.Join(pkg, "dist", "providers", "data")
				if _, err := os.Stat(filepath.Join(data, ".manifest.json")); err == nil {
					return data
				}
			}
		}
	}
	return ""
}

// Pi uses the package's chat catalog as a baseline. A newer remote shard
// overlays matching IDs; OpenRouter's personalized store replaces its baseline.
func loadBuiltinProviders(storePath, dataDir string) map[string]any {
	store := map[string]any{}
	if data, err := os.ReadFile(storePath); err == nil {
		_ = json.Unmarshal(data, &store)
	}
	if store == nil {
		store = map[string]any{}
	}
	if dataDir == "" {
		return store
	}
	var manifest struct {
		GeneratedAt time.Time         `json:"generatedAt"`
		Files       map[string]string `json:"files"`
	}
	raw, err := os.ReadFile(filepath.Join(dataDir, ".manifest.json"))
	if err != nil || json.Unmarshal(raw, &manifest) != nil {
		return store
	}
	for file := range manifest.Files {
		if filepath.Base(file) != file || filepath.Ext(file) != ".json" {
			continue
		}
		provider := strings.TrimSuffix(file, ".json")
		groups := map[string]map[string]map[string]any{}
		raw, err := os.ReadFile(filepath.Join(dataDir, file))
		if err != nil || json.Unmarshal(raw, &groups) != nil {
			continue
		}
		models := []map[string]any{}
		for _, group := range groups {
			for _, model := range group {
				if model["provider"] == provider && chatCatalogModel(model) {
					if id, _ := model["id"].(string); id != "" {
						models = append(models, model)
					}
				}
			}
		}
		sort.Slice(models, func(i, j int) bool { return models[i]["id"].(string) < models[j]["id"].(string) })
		entry, _ := store[provider].(map[string]any)
		stored, _ := entry["models"].([]any)
		if provider == "openrouter" && len(stored) > 0 {
			continue
		}
		merged := make([]any, 0, len(models)+len(stored))
		for _, model := range models {
			merged = append(merged, model)
		}
		modified, _ := entry["lastModified"].(float64)
		if manifest.GeneratedAt.IsZero() || int64(modified) > manifest.GeneratedAt.UnixMilli() {
			merged = append(merged, stored...)
		}
		store[provider] = map[string]any{"models": merged}
	}
	return store
}

func chatCatalogModel(m map[string]any) bool { return m["type"] == nil || m["type"] == "chat" }
