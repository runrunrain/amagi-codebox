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

        with patch("urllib.request.urlopen", return_value=io.BytesIO(b"wrong bytes")):
            with self.assertRaisesRegex(ValueError, "校验失败"):
                c.release_task(rev, "fix-git", release, self.root)
        self.assertFalse((self.root / "cache" / rev / "fix-git").exists())


if __name__ == "__main__":
    unittest.main()
