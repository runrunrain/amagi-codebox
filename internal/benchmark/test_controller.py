import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import controller as c


class Trials(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        scope = patch.multiple(c, ROOT=self.root, RUNS=self.root / "runs")
        scope.start()
        self.addCleanup(scope.stop)
        tools = patch.object(c, "cached_tool_mounts", return_value=[])
        tools.start()
        self.addCleanup(tools.stop)
        self.id = "550e8400-e29b-41d4-a716-446655440000"
        self.folder = c.run_dir(self.id)
        self.folder.mkdir(parents=True)
        c.save(
            self.folder / "plan.json",
            {"id": self.id, "mode": "compare", "created": "today", "total": 2},
        )

    def test_amagi_autodetection_and_version_pin(self):
        agent = self.root / "pi"
        repo = agent / "git/github.com/runrunrain/amagi-pi"
        repo.mkdir(parents=True)
        git = ["git", "-C", str(repo)]
        subprocess.run([*git, "init", "-q"], check=True)
        def save_version(version):
            c.save(repo / "package.json", {"name": "amagi-pi", "version": version})
            subprocess.run([*git, "add", "package.json"], check=True)
            subprocess.run([*git, "-c", "user.name=Test", "-c", "user.email=test@example.com",
                            "-c", "commit.gpgsign=false", "commit", "-qm", version], check=True)
        save_version("1.0.0")
        c.save(agent / "settings.json", {"packages": [{"source": "https://github.com/runrunrain/amagi-pi.git"}]})
        with patch.dict(os.environ, PI_CODING_AGENT_DIR=str(agent)):
            result = c.detect_amagi([str(self.root / "missing")])
            self.assertEqual(result["source"], str(repo))
            self.assertEqual(result["version"], "1.0.0")
            save_version("2.0.0")
            self.assertEqual(c.detect_amagi([str(repo)])["version"], "2.0.0")
            self.assertEqual(c.amagi_version(str(repo), result["commit"])[1], result)
            c.save(agent / "settings.json", {"packages": []})
            self.assertIsNone(c.detect_amagi([]))

    def test_single_trial_live_metrics_and_official_reconciliation(self):
        trial = self.folder / "jobs/amagi-1/fix-git__sample"
        verifier = trial / "verifier"
        verifier.mkdir(parents=True)
        c.save(trial / "config.json", {"task": {"path": "/tasks/fix-git"}})
        phases = self.folder / "phases/amagi-1"
        phases.mkdir(parents=True)
        start, end = "2026-12-05T12:00:00Z", "2026-12-05T12:01:30Z"
        c.save(phases / (trial.name + ".json"), {"phase": "verification-start", "answerStarted": start, "answerEnded": end})
        c.save(phases / (trial.name + ".usage.json"), {"n_input_tokens": 8, "n_output_tokens": 2})
        c.save(verifier / "ctrf.json", {"results": []})
        live = c.detail(self.id)["rows"][0]
        self.assertEqual((live["usageSource"], live["totalTokens"], live["answerSeconds"]), ("observed", 10, 90))
        self.assertIsNone(live["cacheHitRate"])
        self.assertIsNone(live["checks"])
        tests = [{"name": "restored", "status": "passed"}, {"name": "content", "status": "failed"}]
        c.save(verifier / "ctrf.json", {"results": {"tests": tests}})
        c.save(trial / "result.json", {
            "agent_execution": {"started_at": start, "finished_at": end}, "finished_at": end,
            "agent_result": {"n_input_tokens": 12, "n_output_tokens": 4, "n_cache_tokens": 0},
            "verifier_result": {"rewards": {"reward": 0}},
        })
        final = c.detail(self.id)["rows"][0]
        self.assertEqual((final["usageSource"], final["totalTokens"], final["cacheHitRate"]), ("harbor", 16, 0))
        self.assertEqual((final["reward"], final["checks"]), ({"reward": 0}, tests))

    def test_official_cost_survives_fallback_to_observed_tokens(self):
        trial = self.folder / "jobs/pi-1/fix-git__sample"
        trial.mkdir(parents=True)
        c.save(trial / "config.json", {})
        models = {"pi-model": {"cost_usd": 0.02}}
        c.save(trial / "result.json", {"agent_result": {"cost_usd": 0.02, "model_usage": models}})
        phases = self.folder / "phases/pi-1"
        phases.mkdir(parents=True)
        c.save(phases / (trial.name + ".usage.json"), {"n_input_tokens": 8, "n_output_tokens": 2})
        row = c.detail(self.id)["rows"][0]
        self.assertEqual((row["cost"], row["modelUsage"], row["totalTokens"]), (0.02, models, 10))
        models["pi-model"].update(n_input_tokens=21, n_output_tokens=4, n_cache_tokens=2)
        c.save(trial / "result.json", {"agent_result": {"model_usage": models}})
        row = c.detail(self.id)["rows"][0]
        self.assertEqual((row["usageSource"], row["totalTokens"], row["cached"]), ("harbor", 25, 2))

    def test_idempotent_request_rejects_a_different_explicit_commit(self):
        revision = "0" * 40
        c.save(c.ROOT / (revision + ".json"), {"catalog": {"tasks": ["fix-git"]}, "files": ["test"]})
        plan = dict(id=self.id, mode="amagi", revision=revision, tasks=["fix-git"],
                    agents=["amagi"], attempts=1, parallel=1, preset="p", source="s", commit="a" * 40)
        c.save(self.folder / "plan.json", plan)
        self.assertEqual(c.prepare(dict(plan, commit=""), {}, "", ""), self.id)
        with self.assertRaisesRegex(ValueError, "请求标识"):
            c.prepare(dict(plan, commit="b" * 40), {}, "", "")

    def test_result_and_error_stay_distinct(self):
        for agent, reward, exception in [
            ("pi", 0, None),
            ("amagi", None, {"exception_type": "AgentTimeoutError"}),
        ]:
            trial = self.folder / "jobs" / (agent + "-1") / "fix-git__sample"
            trial.mkdir(parents=True)
            c.save(trial / "config.json", {"task": {"path": "/tasks/fix-git"}})
            c.save(
                trial / "result.json",
                {
                    "finished_at": "today",
                    "exception_info": exception,
                    "verifier_result": {"rewards": {"reward": reward}},
                },
            )
        rows = {x["agent"]: x for x in c.detail(self.id)["rows"]}
        self.assertEqual(rows["pi"]["reward"]["reward"], 0)
        self.assertIsNone(rows["amagi"]["reward"]["reward"])
        self.assertEqual(rows["amagi"]["error"], "AgentTimeoutError")

    def test_pi_provider_error_survives_harbor_zero_and_later_success_clears_it(self):
        trial = self.folder / "jobs/amagi-1/fix-git__sample"
        sessions = trial / "agent/pi/sessions"
        sessions.mkdir(parents=True)
        c.save(trial / "config.json", {"task": {"path": "/tasks/fix-git"}})
        c.save(trial / "result.json", {"finished_at":"today","verifier_result":{"rewards":{"reward":0.0}}})
        def event(reason):
            return json.dumps({"type":"message", "message":{"role":"assistant", "stopReason":reason,
                                  "errorMessage":"401: authentication failed" if reason == "error" else ""}}) + "\n"
        log = sessions / "pi.jsonl"
        log.write_text(event("error"))
        row = c.detail(self.id)["rows"][0]
        self.assertEqual(row["error"], "模型鉴权失败（HTTP 401）")
        self.assertEqual(row["reward"], {"reward":0.0})
        with log.open("a") as stream:
            stream.write(event("stop"))
        self.assertIsNone(c.detail(self.id)["rows"][0]["error"])

    def test_claude_provider_failure_uses_final_result(self):
        log = self.folder / "agent/claude-code.txt"
        log.parent.mkdir()
        log.write_text(json.dumps({"type":"result","subtype":"success","is_error":True,
                                   "result":"Failed to authenticate. API Error: 401"}))
        self.assertIn("401", c.provider_failure(self.folder, "claude-code"))
        with log.open("a") as stream:
            stream.write("\n" + json.dumps({"type":"result","is_error":False}))
        self.assertEqual(c.provider_failure(self.folder, "claude-code"), "")
        with patch.object(Path, "open", side_effect=FileNotFoundError):
            self.assertEqual(c.provider_failure(self.folder, "claude-code"), "")

    def test_paired_worker_calls_and_reads_two_separate_jobs(self):
        # A small CLI fixture exercises the supervisor, output paths and result reader.
        # Actual Harbor option resolution is checked separately with --print-config.
        binary = c.binary("0.28.0")
        binary.parent.mkdir(parents=True)
        binary.write_text("""#!/usr/bin/env python3
import json,os,sys
from pathlib import Path
arg=lambda key:sys.argv[sys.argv.index(key)+1]
agent=arg('-a')
if agent=='codex':
 assert arg('--api-format')=='openai_responses' and '--ak' not in sys.argv
 assert os.getenv('CODEBOX_MODEL_KEY')=='codex-fixture-key'
else:
 assert arg('--ak')=='version=1.7.0'
 assert os.getenv('CODEBOX_MODEL_KEY')=='shared-fixture-key'
root=Path(arg('--jobs-dir'))/arg('--job-name')
trial=root/'fix-git__sample'
trial.mkdir(parents=True)
if agent == 'codex':
 (trial/'agent').mkdir()
 (trial/'agent/codex.txt').write_text(json.dumps({'type':'turn.completed','usage':{'input_tokens':7,'output_tokens':3}}) + chr(10))
(trial/'config.json').write_text(json.dumps({'task':{'path':'/dataset/fix-git'}}))
(trial/'result.json').write_text(json.dumps({'task_name':'fix-git','finished_at':'today','verifier_result':{'rewards':{'reward':int(arg('-a')!='pi')}}}))
(root/'result.json').write_text(json.dumps({'stats':{'n_completed_trials':1}}))
""")
        binary.chmod(0o700)
        plan = dict(
            c.read(self.folder / "plan.json"),
            agents=["pi", "amagi", "codex"],
            total=3,
            attempts=1,
            parallel=1,
            harbor="0.28.0",
            pi="1.7.0",
            tasks=["fix-git"],
            revision="0" * 40,
        )
        with patch.object(c, "release_task") as stage:
            self.assertEqual(
                c.execute(self.folder, plan, {"model": "anthropic/example", "key": "shared-fixture-key",
                    "peers": {"codex": {"model": "openai/other", "format": "openai-responses", "key": "codex-fixture-key"}}}), "completed"
            )
            self.assertEqual(stage.call_count, 1)
        result = c.detail(self.id)
        self.assertEqual(
            {r["agent"]: r["reward"]["reward"] for r in result["rows"]},
            {"pi": 0, "amagi": 1, "codex": 1},
        )
        self.assertEqual(len(result["jobs"]), 3)
        codex_row = next(row for row in result["rows"] if row["agent"] == "codex")
        self.assertEqual(codex_row["totalTokens"], 10)

    def test_prebuilt_uses_task_manifest_without_pulling_unused_dockerfile_base(self):
        folder = self.root / "dataset/fix-git"
        (folder / "environment").mkdir(parents=True)
        (folder / "task.toml").write_text('[environment]\ndocker_image="alexgshaw/fix-git:20251031"')
        (folder / "environment/Dockerfile").write_text("FROM python@sha256:" + "f" * 64)
        with patch.object(c, "warm_task_image") as warm, patch.object(c, "pull_base_image") as base:
            c.warm_base_images(folder.parent, ["fix-git"], self.folder)
            warm.assert_called_once_with("alexgshaw/fix-git:20251031", self.folder)
            base.assert_not_called()

    def test_proxy_respects_harbor_network_policies(self):
        for restricted in (
            {"environment": {"allow_internet": False}},
            {"environment": {"network_mode": "no-network"}},
            {"agent": {"network_mode": "allowlist", "allowed_hosts": ["example.com"]}},
            {"steps": [{"verifier": {"environment": {"network_mode": "no-network"}}}]},
        ):
            self.assertFalse(c.allows_container_proxy(restricted))
        self.assertTrue(c.allows_container_proxy({"environment": {"network_mode": "public"}}))

    def test_registry_settings_preserve_other_network_preferences(self):
        for action, value in [("registry-proxy","http://127.0.0.1:8080"),
                              ("container-proxy","http://host.docker.internal:8080"),
                              ("registry-mirror","mirror.gcr.io")]:
            c.dispatch({"action":action, "request":value})
        settings = c.read(self.root/"network.json")
        self.assertEqual(settings["registryMirror"], "mirror.gcr.io")
        self.assertEqual(settings["containerProxy"], "http://host.docker.internal:8080")
        self.assertEqual(settings["registryProxy"], "http://127.0.0.1:8080")
        with self.assertRaises(ValueError):
            c.dispatch({"action":"registry-proxy","request":"https://user:password@example.com"})

    def test_base_image_retries_only_pinned_images_from_selected_tasks(self):
        data = self.folder / "dataset"
        image = "node:22@sha256:" + "a" * 64
        for task in ("chosen", "other"):
            env = data / task / "environment"
            env.mkdir(parents=True)
            (env / "Dockerfile").write_text("FROM " + (image if task == "chosen" else "elsewhere:latest") + "\n")
        with patch.object(c, "output", side_effect=[ValueError("missing"), ValueError("untagged"), ""]) as docker, patch.object(
            c, "pull_base_image", side_effect=[ValueError("EOF"), None]
        ) as pull:
            c.warm_base_images(data, ["chosen"], self.folder)
            self.assertEqual(pull.call_count, 2)
            pull.assert_called_with(image, self.folder)
            docker.assert_called_with("docker", "image", "tag", image, "node:22", timeout=10)
        with patch.object(c, "output", return_value="already cached"), patch.object(c, "pull_base_image") as pull:
            c.warm_base_images(data, ["chosen"], self.folder)
            pull.assert_not_called()

    def test_namespaced_docker_failure_survives_reopen(self):
        plan = c.read(self.folder / "plan.json")
        c.save(self.folder / "plan.json", {**plan, "tasks": ["cumulative-layout-shift"]})
        c.save(self.folder / "state.json", {"status": "completed"})
        for agent in ["pi", "antigravity-cli"]:
            job = self.folder / "jobs" / (agent + "-1")
            trial = job / "sample"
            trial.mkdir(parents=True)
            c.save(job / "result.json", {"stats": {"n_completed_trials": 1, "n_errored_trials": 1}})
            c.save(trial / "config.json", {})
            c.save(trial / "result.json", {"task_name": "terminal-bench/cumulative-layout-shift",
                "finished_at": "today", "exception_info": {"exception_type": "RuntimeError",
                "exception_message": "failed to resolve source metadata: EOF"}})
            (trial / "trial.log").write_text("pull failed")
        detail = c.detail(self.id)
        self.assertEqual(c.status(self.folder)["status"], "failed")
        self.assertEqual(detail["state"]["status"], "failed")
        self.assertEqual([r["task"] for r in detail["rows"]], ["cumulative-layout-shift"] * 2)
        self.assertTrue(all(r["error"] == "基础镜像拉取失败" for r in detail["rows"]))
        self.assertEqual(c.artifact_text(dict(id=self.id, job="antigravity-cli-1", trial="sample", kind="trial")), "pull failed")

    def test_running_reconnect_and_interruption(self):
        pid = c.os.getpid()
        c.save(self.folder / "owner.json", {"pid": pid, "birth": c.birth(pid)})
        self.assertEqual(c.status(self.folder)["status"], "starting")
        c.dispatch({"action": "stop", "request": self.id})
        self.assertEqual(c.status(self.folder)["status"], "stopping")
        c.save(self.folder / "owner.json", {"pid": pid, "birth": "stale"})
        self.assertEqual(c.status(self.folder)["status"], "interrupted")
        with self.assertRaises(ValueError):
            c.detail("../other")

    def test_task_filters_and_digest(self):
        rev = "0" * 40
        c.save(c.ROOT / (rev + ".json"), {"catalog": {"tasks": ["fix-git"]}})
        plan = {"id": self.id, "mode": "pi", "revision": rev, "tasks": ["../other"]}
        with self.assertRaisesRegex(ValueError, "任务"):
            c.prepare(plan, {}, "", "")
        release = {
            "files": [{"mode": "100644", "path": "fix-git/task.toml", "sha": "0" * 40}],
            "repo": "example",
        }
        import io

        # A fresh stream per call: the release archive consumes and closes the first one.
        with patch("urllib.request.urlopen", side_effect=lambda *_, **__: io.BytesIO(b"wrong bytes")):
            with self.assertRaisesRegex(ValueError, "校验失败"):
                c.release_task(rev, "fix-git", release, self.root)
        self.assertFalse((self.root / "cache" / rev / "fix-git").exists())

    def test_small_task_prefers_release_archive(self):
        # Regression: tasks with fewer than 20 files used to skip the release
        # archive and hit api.github.com per blob, which throttles to HTTP 403.
        rev = "0" * 40
        import hashlib

        files = {}
        for name in ("task.toml", "solution/solve.sh"):
            data = ("content of " + name).encode()
            sha = hashlib.sha1(("blob %d" % len(data)).encode() + b"\0" + data).hexdigest()
            files[name] = sha
        release = {
            "repo": "example",
            "files": [
                {"mode": "100755" if name.endswith(".sh") else "100644", "path": "fix-git/" + name, "sha": sha, "size": 1}
                for name, sha in files.items()
            ],
        }

        def archive(revision, repo, entries):
            self.assertEqual((revision, repo), (rev, "example"))
            blobs = c.ROOT / "cache" / "blobs"
            blobs.mkdir(parents=True)
            for entry in entries:
                data = ("content of " + entry["path"].split("/", 1)[1]).encode()
                self.assertEqual(hashlib.sha1(("blob %d" % len(data)).encode() + b"\0" + data).hexdigest(), entry["sha"])
                (blobs / entry["sha"]).write_bytes(data)

        with patch.object(c, "cache_archive", side_effect=archive) as bulk, patch(
            "urllib.request.urlopen", side_effect=AssertionError("network must not be used")
        ):
            c.release_task(rev, "fix-git", release, self.root)
        bulk.assert_called_once()
        target = self.root / "fix-git"
        self.assertEqual((target / "task.toml").read_text(), "content of task.toml")
        self.assertEqual((target / "solution/solve.sh").stat().st_mode & 0o777, 0o755)


if __name__ == "__main__":
    unittest.main()
