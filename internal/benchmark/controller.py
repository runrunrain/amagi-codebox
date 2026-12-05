"""Local Linux controller. The desktop bridge supplies msg over stdin."""

import base64
import contextlib
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import tarfile
import time
import uuid
import urllib.request
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

ROOT = Path.home() / ".local/share/amagi-codebox/terminal-bench"
RUNS = ROOT / "runs"
VERSION = "0.28.0"


def binary(version):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("无效 Harbor 版本")
    return ROOT / "envs" / version / "bin/harbor"


def active_version():
    return read(ROOT / "runtime.json", {}).get("version", VERSION)


# Local CPU software-engineering tasks supported by the desktop preset.
TASKS = set(
    """fix-git log-summary-date-ranges cancel-async-tasks build-cython-ext
chess-best-move circuit-fibsqrt constraints-scheduling count-dataset-tokens
git-multibranch large-scale-text-editing make-mips-interpreter multi-source-data-merger
regex-chess regex-log write-compressor sqlite-with-gcov""".split()
)


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def read(path, fallback=None):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return fallback


def save(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        json.dump(value, out, ensure_ascii=False)
    os.replace(out.name, path)


@contextlib.contextmanager
def lock(path):
    with path.open("a") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def output(*args, timeout=100):
    p = subprocess.run(args, capture_output=True, timeout=timeout)
    if p.returncode:
        raise ValueError(
            p.stderr.decode(errors="replace")[-1400:] or "命令退出 %d" % p.returncode
        )
    return p.stdout.decode().strip()


RELEASE_REPO = "harbor-framework/terminal-bench"
RELEASE_TASKS = set(
    """cumulative-layout-shift dbt-financial-metrics
frontend-dates git-partial-clone-report legacy-utility-triage mvcc-lsm-compaction
nextjs-performance retro-console-soc session-window-debug payments-pipeline-fix
rust-fmt-migration sqlite-init wal-recovery-ordering""".split()
)


def github(path, repo=RELEASE_REPO):
    url = f"https://api.github.com/repos/{repo}/{path}"
    with urllib.request.urlopen(url, timeout=20) as response:
        return json.load(response)


def sync_release():
    tag = github("releases/latest")["tag_name"]
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise ValueError("未知官方发布版本 " + tag)
    rev = github("commits/" + tag)["sha"]
    cached = read(ROOT / (rev + ".json"), {})
    if cached.get("files") and cached.get("catalog", {}).get("allTasks"):
        return dict(cached["catalog"], synced=now())
    tree = github("git/trees/" + rev + "?recursive=1")
    if tree.get("truncated"):
        raise ValueError("官方任务清单不完整")
    entries = tree["tree"]
    names = [
        e["path"].split("/")[1]
        for e in entries
        if re.fullmatch(r"tasks/[\w.-]+/task\.toml", e["path"])
    ]
    tasks = sorted(RELEASE_TASKS.intersection(names))
    if not tasks:
        raise ValueError("此版本尚无兼容的本机任务")
    catalog = dict(
        label="Terminal-Bench " + tag[1:],
        revision=rev,
        total=len(names),
        tasks=tasks,
        allTasks=sorted(names),
        synced=now(),
    )
    files = [
        e
        for e in entries
        if e["type"] == "blob"
        and e["path"].startswith("tasks/")
        and e["path"].split("/")[1] in tasks
    ]
    save(ROOT / (rev + ".json"), dict(catalog=catalog, files=files))
    return catalog


def cache_archive(rev, repo, entries):
    # A single official release archive avoids one GitHub API request per blob.
    # Only indexed task files are retained, each validated against its Git object ID.
    wanted = {e["path"]: e for e in entries if e["mode"] in ("100644", "100755")}
    blobs = ROOT / "cache" / "blobs"
    blobs.mkdir(parents=True, exist_ok=True)
    url = f"https://codeload.github.com/{repo}/tar.gz/{rev}"
    with (
        urllib.request.urlopen(url, timeout=90) as response,
        tarfile.open(fileobj=response, mode="r|gz") as archive,
    ):
        for member in archive:
            entry = wanted.pop(member.name.partition("/")[2], None)
            if entry is None or not member.isfile():
                continue
            path = blobs / entry["sha"]
            if not path.is_file():
                if member.size != entry["size"]:
                    raise ValueError("归档文件大小不匹配")
                data = archive.extractfile(member).read()
                header = ("blob %d" % len(data)).encode() + bytes(1)
                if hashlib.sha1(header + data).hexdigest() != entry["sha"]:
                    raise ValueError("归档文件摘要不匹配")
                with tempfile.NamedTemporaryFile(dir=blobs, delete=False) as fresh:
                    fresh.write(data)
                os.replace(fresh.name, path)
            if not wanted:
                break


def release_task(rev, task, release, destination):
    repo = release.get("repo", RELEASE_REPO)
    entries = release["files"]
    cache = ROOT / "cache" / rev / task
    if not cache.is_dir():
        cache.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=cache.parent) as staging:
            root = Path(staging) / task
            prefix = ("tasks/" if repo == RELEASE_REPO else "") + task + "/"

            def fetch(entry):
                name = entry["path"][len(prefix) :]
                if (
                    Path(name).is_absolute()
                    or ".." in Path(name).parts
                    or entry["mode"] not in ("100644", "100755")
                ):
                    raise ValueError("不支持的题目文件 " + name)
                path = root / name
                url = (
                    f"https://raw.githubusercontent.com/{repo}/{rev}/"
                    + urllib.parse.quote(entry["path"])
                )
                blobs = ROOT / "cache" / "blobs"
                blobs.mkdir(exist_ok=True)
                cached = blobs / entry["sha"]
                if cached.is_file():
                    data = cached.read_bytes()
                else:
                    try:
                        with urllib.request.urlopen(url, timeout=10) as response:
                            data = response.read()
                    except OSError:
                        blob = github("git/blobs/" + entry["sha"], repo)
                        data = base64.b64decode(blob["content"])
                header = ("blob %d" % len(data)).encode() + bytes(1)
                if hashlib.sha1(header + data).hexdigest() != entry[
                    "sha"
                ] or data.startswith(b"version https://git-lfs."):
                    raise ValueError("题目资源校验失败 " + name)
                if not cached.is_file():
                    with tempfile.NamedTemporaryFile(dir=blobs, delete=False) as fresh:
                        fresh.write(data)
                    os.replace(fresh.name, cached)
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                path.chmod(int(entry["mode"][-3:], 8))

            selected = [e for e in entries if e["path"].startswith(prefix)]
            if not selected:
                raise ValueError("选中的版本缺少任务文件")
            if len(selected) > 20 and any(
                not (ROOT / "cache" / "blobs" / e["sha"]).exists() for e in selected
            ):
                try:
                    cache_archive(rev, repo, entries)
                except OSError:
                    pass  # Fall back to individually verified files.
            with ThreadPoolExecutor(max_workers=4) as threads:
                list(threads.map(fetch, selected))
            root.rename(cache)
    shutil.copytree(cache, destination / task)


def sync_legacy():
    legacy = "harbor-framework/terminal-bench-2"
    rev = github("commits/HEAD", legacy)["sha"]
    cached = read(ROOT / (rev + ".json"), {})
    if cached.get("files") and cached.get("catalog", {}).get("allTasks"):
        return dict(cached["catalog"], synced=now())
    tree = github("git/trees/" + rev + "?recursive=1", legacy)
    if tree.get("truncated"):
        raise ValueError("官方目录未读全")
    names = [
        e["path"].split("/")[0]
        for e in tree["tree"]
        if re.fullmatch(r"[\w.-]+/task\.toml", e["path"])
    ]
    tasks = sorted(TASKS.intersection(names))
    if not tasks:
        raise ValueError("官方目录未返回兼容任务")
    files = [
        e
        for e in tree["tree"]
        if e["type"] == "blob" and e["path"].split("/")[0] in tasks
    ]
    catalog = dict(
        label="Terminal-Bench 2",
        revision=rev,
        tasks=tasks,
        allTasks=sorted(names),
        total=len(names),
        synced=now(),
    )
    save(ROOT / (rev + ".json"), dict(catalog=catalog, files=files, repo=legacy))
    return catalog


def sync():
    with lock(ROOT / "sync.lock"):
        previous = read(ROOT / "catalog.json", {}).get("versions", [])
        versions, errors = [], []
        for fetch, legacy in ((sync_legacy, True), (sync_release, False)):
            try:
                versions.append(fetch())
            except (OSError, ValueError, KeyError) as exc:
                errors.append(str(exc))
                cached = next(
                    (
                        v
                        for v in previous
                        if (v["label"] == "Terminal-Bench 2") == legacy
                    ),
                    None,
                )
                if cached:
                    versions.append(cached)
        if not versions:
            raise ValueError("无法读取官方题库：" + "；".join(errors))
        catalog = dict(versions[0], versions=versions, warning="；".join(errors))
        save(ROOT / "catalog.json", catalog)
        return catalog


def run_dir(id_):
    if (
        not isinstance(id_, str)
        or not re.fullmatch(r"[0-9a-f-]{36}", id_)
        or str(uuid.UUID(id_)) != id_
    ):
        raise ValueError("无效运行标识")
    return RUNS / id_


def preflight(version):
    if not binary(version).is_file():
        raise ValueError("请先安装评测环境")
    try:
        output("docker", "info", "--format", "{{.ServerVersion}}", timeout=15)
    except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
        raise ValueError(
            "当前 WSL 无法连接 Docker。请在环境检测中检查 Docker Desktop 与该发行版的集成。 "
            + str(exc)
        ) from exc


def install(update=False):
    with lock(ROOT / "install.lock"):
        uv = shutil.which("uv") or next(
            (
                str(p)
                for p in (ROOT / "uv", Path.home() / ".local/bin/uv")
                if p.is_file()
            ),
            None,
        )
        # A standard Linux Python venv is sufficient when uv is unavailable.
        version = active_version()
        if update:
            with urllib.request.urlopen(
                "https://pypi.org/pypi/harbor/json", timeout=15
            ) as response:
                version = json.load(response)["info"]["version"]
        harbor = binary(version)
        if not harbor.exists():
            env = harbor.parent.parent
            if uv:
                output(uv, "venv", "--allow-existing", "--python", "3.13", str(env))
                output(
                    uv,
                    "pip",
                    "install",
                    "--python",
                    str(env / "bin/python"),
                    "harbor==" + version,
                    timeout=240,
                )
            else:
                output(sys.executable, "-m", "venv", str(env))
                output(
                    str(env / "bin/python"),
                    "-m",
                    "pip",
                    "install",
                    "harbor==" + version,
                    timeout=240,
                )
        output(str(harbor), "agent", "schema", "pi")
        if update and version != active_version():
            save(ROOT / "candidate.json", dict(version=version))
        return version


def amagi_version(src, commit="HEAD"):
    path = src
    if re.match(r"^[A-Za-z]:[\\/]", path) or path.startswith("\\\\"):
        path = output("wslpath", "-u", path)
    root = Path(path)
    if not root.is_absolute() or not (root / ".git").exists():
        raise ValueError("请选择含 Git 版本记录的 amagi-pi 仓库根目录")
    if commit != "HEAD" and not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("无效的 amagi-pi 版本标识")
    sha = output("git", "-C", path, "rev-parse", "--verify", commit + "^{commit}")
    manifest = json.loads(output("git", "-C", path, "show", sha + ":package.json"))
    if not isinstance(manifest, dict) or manifest.get("name") != "amagi-pi":
        raise ValueError("所选版本的 package.json 未声明 amagi-pi")
    return root, dict(source=src, commit=sha, version=manifest.get("version", ""))


def wsl_amagi_candidates():
    agent_dir = Path(os.environ.get("PI_CODING_AGENT_DIR") or Path.home() / ".pi/agent")
    try:
        settings = read(agent_dir / "settings.json", {})
    except (OSError, UnicodeError):
        return
    packages = settings.get("packages") if isinstance(settings, dict) else None
    if not isinstance(packages, list):
        return
    for entry in packages:
        src = entry.get("source") if isinstance(entry, dict) else entry
        if not isinstance(src, str) or not src.strip():
            continue
        if isinstance(entry, dict) and all(
            isinstance(entry.get(key), list)
            and "!**" in entry[key]
            and not any(str(item).startswith("+") for item in entry[key])
            for key in ("extensions", "skills", "prompts", "themes")
        ):
            continue
        # Pi stores registered Git packages under git/<host>/<owner>/<repo>.
        git = re.fullmatch(
            r"(?:git:)?(?:(?:https?|ssh|git)://(?:git@)?|git@)?"
            r"([\w.-]+\.[\w.-]+)[/:]([\w./-]+?)(?:\.git)?(?:@[^/]+)?/?", src,
        )
        if git:
            yield str(agent_dir / "git" / git[1] / git[2])
        elif ":" not in src:
            yield str(agent_dir / Path(src).expanduser())


def detect_amagi(windows_candidates):
    for candidates in (windows_candidates or [], wsl_amagi_candidates()):
        for src in candidates:
            try:
                _, version = amagi_version(src)
                return version
            except (OSError, ValueError, subprocess.TimeoutExpired):
                continue
    return None


BENCH_AGENTS = {"pi", "amagi", "claude-code", "codex", "opencode", "antigravity-cli"}
WIRE_FORMATS = {"openai-completions": "openai_chat_completions", "anthropic-messages": "anthropic_messages", "openai-responses": "openai_responses"}


def prepare(plan, conn, adapter, controller):
    folder = run_dir(plan["id"])
    agents = {
        "compare": ["pi", "amagi"],
        "oracle": ["oracle"],
        "pi": ["pi"],
        "amagi": ["amagi"],
    }.get(plan["mode"])
    if plan["mode"] == "compare" and plan.get("agents") is not None:
        agents = plan["agents"]
        if len(agents) < 2 or len(set(agents)) != len(agents) or not set(agents) <= BENCH_AGENTS:
            raise ValueError("请选择至少两个不同的受支持 Harness")
    plan["agents"] = agents
    agent_presets = plan.get("agentPresets") or {}
    if agents and not set(agent_presets).issubset(agents):
        raise ValueError("预设包含未选择的 Harness")
    peers = conn.get("peers") or {}
    connections = {agent: {key: peers.get(agent, conn).get(key) for key in ("model", "endpoint", "effort", "format")}
                   for agent in agents or [] if agent != "oracle"}
    plan["connections"] = connections
    rev = plan["revision"]
    tasks = plan["tasks"]
    if not re.fullmatch("[a-f0-9]{40}", rev):
        raise ValueError("无效的题库版本")
    release = read(ROOT / (rev + ".json"), {})
    supported = set(release.get("catalog", {}).get("tasks", []))
    if (
        not agents
        or not isinstance(tasks, list)
        or not tasks
        or not set(tasks) <= supported
        or len(set(tasks)) != len(tasks)
    ):
        raise ValueError("请选择支持的任务和评测模式")
    if not 1 <= plan["attempts"] <= 10 or not 1 <= plan["parallel"] <= 8:
        raise ValueError("重复次数应为 1–10，并发应为 1–8")
    if not release.get("files"):
        raise ValueError("请重新同步官方题库")
    with lock(ROOT / "start.lock"):
        previous = read(folder / "plan.json")
        if previous:
            keys = (
                "mode",
                "agents",
                "revision",
                "tasks",
                "attempts",
                "parallel",
                "preset",
                "source",
            )
            if any(previous.get(k) != plan.get(k) for k in keys) or (previous.get("agentPresets") or {}) != agent_presets:
                raise ValueError("请求标识已用于另一项评测")
            return folder.name
        version = active_version()
        if plan.get("replay"):
            old = read(run_dir(plan["replay"]) / "plan.json", {})
            fields = (
                "mode",
                "agents",
                "revision",
                "tasks",
                "attempts",
                "parallel",
                "preset",
                "source",
                "commit",
            )
            if (old.get("agentPresets") or {}) != agent_presets or old.get("connections", connections) != connections or any(old.get(k) != plan.get(k) for k in fields) or any(
                old.get(k) != conn.get(k)
                for k in ("model", "endpoint", "effort", "format")
            ):
                raise ValueError("配置已改变，请从启动页创建新评测")
            version = old["harbor"]
        elif agents == ["oracle"]:
            version = read(ROOT / "candidate.json", {}).get("version", version)
        if "claude-code" in agents and connections["claude-code"]["format"] != "anthropic-messages":
            raise ValueError("Claude Code 需要 Anthropic Messages 预设")
        if "codex" in agents and connections["codex"]["format"] != "openai-responses":
            raise ValueError("Codex 需要 OpenAI Responses 预设")
        if "antigravity-cli" in agents and connections["antigravity-cli"]["format"] != "openai-completions":
            raise ValueError("agy 网关需要 OpenAI Chat Completions 预设")
        if "opencode" in agents and connections["opencode"]["format"] == "openai-responses":
            raise ValueError("OpenCode 需要 OpenAI Chat Completions 或 Anthropic Messages 预设")
        preflight(version)
        folder.mkdir()
        try:
            save(folder / "dataset-lock.json", release)
            plan["dataset"] = release["catalog"]["label"]
            if "amagi" in agents and plan.get("replay"):
                origin = run_dir(plan["replay"])
                archive = origin / "amagi.tar.gz"
                digest = hashlib.sha256(archive.read_bytes()).hexdigest()
                if digest != old.get("sourceHash"):
                    raise ValueError("历史 Amagi 源码包摘要不一致")
                shutil.copyfile(archive, folder / "amagi.tar.gz")
                previous_adapter = (origin / "amagi_agent.py").read_bytes()
                if hashlib.sha256(previous_adapter).hexdigest() != old.get(
                    "adapterHash"
                ):
                    raise ValueError("历史适配器摘要不一致")
                (folder / "amagi_agent.py").write_bytes(previous_adapter)
                plan.update(sourceHash=digest, adapterHash=old["adapterHash"])
            elif "amagi" in agents:
                source, resolved = amagi_version(
                    plan["source"].strip(), plan.get("commit") or "HEAD"
                )
                package = folder / "amagi.tar.gz"
                output(
                    "git",
                    "-C",
                    str(source),
                    "archive",
                    "--format=tar.gz",
                    "-o",
                    str(package),
                    resolved["commit"],
                )
                plan.update(
                    commit=resolved["commit"],
                    sourceHash=hashlib.sha256(package.read_bytes()).hexdigest(),
                )
                (folder / "amagi_agent.py").write_text(adapter)
                plan["adapterHash"] = hashlib.sha256(adapter.encode()).hexdigest()
            (folder / "controller.py").write_text(controller)
            plan.update(
                agents=agents,
                created=now(),
                harbor=version,
                pi="1.7.0",
                model=conn.get("model"),
                endpoint=conn.get("endpoint"),
                effort=conn.get("effort"),
                format=conn.get("format"),
                total=len(tasks) * len(agents) * plan["attempts"],
            )
            save(folder / "plan.json", plan)
            child = subprocess.Popen(
                [sys.executable, str(folder / "controller.py"), "worker"],
                cwd=folder,
                stdin=subprocess.PIPE,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            save(folder / "owner.json", dict(pid=child.pid, birth=birth(child.pid)))
            child.stdin.write(json.dumps(conn).encode())
            child.stdin.close()
        except Exception:
            # Only this invocation can own this freshly-created UUID directory.
            if not (folder / "owner.json").exists():
                shutil.rmtree(folder)
            raise
        return folder.name


def birth(pid):
    try:
        fields = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
        return None if fields[0] == "Z" else fields[19]
    except (FileNotFoundError, ProcessLookupError):
        return None


def status(folder):
    result = read(folder / "state.json", {"status": "starting"})
    if result["status"] in ("starting", "running", "stopping"):
        owner = read(folder / "owner.json")
        manifest = folder / "plan.json"
        if (
            not owner
            and manifest.exists()
            and time.time() - manifest.stat().st_mtime > 10
        ):
            return dict(status="interrupted")
        if owner and (not owner["birth"] or birth(owner["pid"]) != owner["birth"]):
            return dict(status="interrupted")
        if (folder / "stop").exists():
            return dict(status="stopping")
    if result["status"] == "completed":
        stats = [(read(p, {}) or {}).get("stats") or {} for p in (folder / "jobs").glob("*/result.json")]
        errors = sum(s.get("n_errored_trials", 0) for s in stats)
        if errors:
            completed = sum(s.get("n_completed_trials", 0) for s in stats)
            return dict(result, status="failed" if errors >= completed else "partial")
    return result


class ProgressPlugin:
    async def on_job_start(self, job):
        for register in (
            job.on_trial_started,
            job.on_environment_started,
            job.on_agent_started,
            job.on_agent_ended,
            job.on_verification_started,
            job.on_trial_cancelled,
            job.on_trial_ended,
        ):
            register(self.observe)

    async def observe(self, event):
        path = Path(os.environ["CODEBOX_PHASE_DIR"]) / (
            Path(event.trial_name).name + ".json"
        )
        save(
            path,
            dict(
                phase=event.event.value,
                task=event.task_name,
                time=event.timestamp.isoformat(),
            ),
        )

    async def on_job_end(self, result):
        pass


def pull_base_image(image, folder):
    with tempfile.TemporaryFile() as log, subprocess.Popen(
        ["docker", "pull", image], stdout=log, stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
    ) as process:
        deadline = time.monotonic() + 300
        try:
            while process.poll() is None:
                if (folder / "stop").exists():
                    return
                if time.monotonic() >= deadline:
                    raise ValueError("拉取镜像超时")
                time.sleep(0.5)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
        if process.returncode:
            log.seek(max(0, log.tell() - 1400))
            raise ValueError(log.read().decode(errors="replace").strip())


def warm_base_images(data, tasks, folder):
    # Only prefetch digest-pinned FROM references from the selected official tasks.
    images = set()
    for task in tasks:
        for dockerfile in (data / task / "environment").rglob("Dockerfile"):
            images.update(re.findall(r"(?im)^FROM\s+(?:--platform=\S+\s+)?([\w./:-]+@sha256:[a-f0-9]{64})\b", dockerfile.read_text()))
    for image in sorted(images):
        if (folder / "stop").exists():
            return
        try:
            output("docker", "image", "inspect", "--format", "{{.Id}}", image, timeout=10)
        except ValueError:
            save(folder / "state.json", dict(status="starting", message="拉取题目基础镜像 " + image))
            for attempt in range(2):
                try:
                    pull_base_image(image, folder)
                    break
                except ValueError as exc:
                    if (folder / "stop").exists():
                        return
                    if attempt:
                        raise ValueError(f"无法拉取题目镜像 {image}。请检查 Docker Desktop 的代理和镜像仓库连接。{exc}") from exc
        if (folder / "stop").exists():
            return
        # BuildKit looks up the tag as well as the digest when resolving a
        # pinned FROM offline. A digest-only pull can leave the tag absent.
        tag = image.split("@", 1)[0]
        if ":" in tag.rsplit("/", 1)[-1]:
            with lock(ROOT / "base-image-tags.lock"):
                try:
                    output("docker", "image", "inspect", "--format", "{{.Id}}", tag, timeout=10)
                except ValueError:
                    output("docker", "image", "tag", image, tag, timeout=10)



def execute(folder, plan, conn):
    release = read(folder / "dataset-lock.json")
    data = folder / "dataset"
    data.mkdir(exist_ok=True)
    for task in plan["tasks"]:
        if (folder / "stop").exists():
            return "stopped"
        save(
            folder / "state.json",
            dict(status="starting", message="准备官方题目 " + task),
        )
        with lock(ROOT / (plan["revision"] + ".cache.lock")):
            release_task(plan["revision"], task, release, data)
    warm_base_images(data, plan["tasks"], folder)
    env = dict(os.environ, PYTHONPATH=str(folder), NO_COLOR="1")
    default_connection = conn
    save(folder / "state.json", dict(status="running"))
    for attempt in range(1, plan["attempts"] + 1):
        for agent in plan["agents"]:
            if (folder / "stop").exists():
                return "stopped"
            job = f"{agent}-{attempt}"
            phases = folder / "phases" / job
            phases.mkdir(parents=True)
            env["CODEBOX_PHASE_DIR"] = str(phases)
            args = [
                str(binary(plan["harbor"])),
                "run",
                "-p",
                str(folder / "dataset"),
                "--job-name",
                job,
                "--plugin",
                "controller:ProgressPlugin",
                "--jobs-dir",
                str(folder / "jobs"),
                "-n",
                str(plan["parallel"]),
                "-k",
                "1",
                "-a",
                "amagi_agent:AmagiPi" if agent == "amagi" else agent,
            ]
            conn = (default_connection.get("peers") or {}).get(agent, default_connection)
            job_env = env.copy()
            if conn.get("key"):
                job_env["CODEBOX_MODEL_KEY"] = conn["key"]
            if agent != "oracle":
                args.extend(
                    [
                        "-m",
                        conn["model"],
                        "--api-key-name",
                        "CODEBOX_MODEL_KEY",
                    ]
                )
                if agent in ("pi", "amagi"):
                    args.extend(["--ak", "version=" + plan["pi"]])
                if agent == "antigravity-cli":
                    job_env.update(AGY_LLM_GATEWAY_URL=conn.get("endpoint") or "https://api.openai.com/v1",
                                   AGY_LLM_GATEWAY_WIRE_PROTOCOL="openai")
                if conn.get("endpoint"):
                    args.extend(["--base-url", conn["endpoint"]])
                if conn.get("format"):
                    args.extend(["--api-format", WIRE_FORMATS[conn["format"]]])
                if conn.get("effort"):
                    args.extend(["--effort", conn["effort"]])
            with (folder / (job + ".log")).open("w") as log:
                proc = subprocess.Popen(
                    args,
                    stdin=subprocess.DEVNULL,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    env=job_env,
                    start_new_session=True,
                )
                stop_time = None
                while proc.poll() is None:
                    if (folder / "stop").exists():
                        if stop_time is None:
                            os.killpg(proc.pid, signal.SIGINT)
                            stop_time = time.monotonic()
                        elif time.monotonic() - stop_time > 45:
                            os.killpg(proc.pid, signal.SIGKILL)
                            proc.wait()
                            raise RuntimeError(
                                "Harbor 未在 45 秒内退出，进程已终止，请检查本次运行的容器"
                            )
                    time.sleep(0.5)
                if stop_time is not None or (folder / "stop").exists():
                    return "stopped"
                if (
                    proc.returncode
                    or not (folder / "jobs" / job / "result.json").is_file()
                ):
                    raise ValueError(f"{job} 未完成，请查看运行日志")
    if plan["agents"] == ["oracle"] and not plan.get("replay"):
        with lock(ROOT / "install.lock"):
            candidate = read(ROOT / "candidate.json", {}).get("version")
            if candidate and plan["harbor"] == candidate:
                rows = detail(plan["id"])["rows"]
                if len(rows) == plan["total"] and all(
                    r["finished"]
                    and not r["error"]
                    and (r["reward"] or {}).get("reward") == 1
                    for r in rows
                ):
                    save(ROOT / "runtime.json", dict(version=candidate))
                    (ROOT / "candidate.json").unlink(missing_ok=True)
    rows = detail(plan["id"])["rows"]
    if any(row["error"] for row in rows):
        return "failed" if all(row["error"] for row in rows) else "partial"
    if len(rows) != plan["total"] or any(not row["finished"] for row in rows):
        return "partial" if any(row["finished"] for row in rows) else "failed"
    return "completed"


def tail(path, limit=3000):
    if not path.is_file() or path.is_symlink():
        return ""
    with path.open("rb") as f:
        f.seek(max(0, path.stat().st_size - limit))
        text = f.read(limit).decode(errors="replace")
    return re.sub(
        r"(?i)(bearer\s+|(?:api[_-]?key|token|authorization)[\"':=\s]+)\S+|sk-[\w-]{12,}",
        "[redacted]",
        text,
    )


def detail(id_):
    folder = run_dir(id_)
    plan = read(folder / "plan.json")
    if not plan:
        raise ValueError("找不到本次运行")
    rows, jobs = [], []
    for job in sorted((folder / "jobs").glob("*")):
        if not job.is_dir():
            continue
        agent, attempt = job.name.rsplit("-", 1)
        stats = (read(job / "result.json", {}) or {}).get("stats") or {}
        jobs.append(dict(agent=agent, attempt=attempt, stats=stats))
        for trial in sorted(job.iterdir()):
            if not trial.is_dir() or not (trial / "config.json").exists():
                continue
            result = read(trial / "result.json", {}) or {}
            conf = read(trial / "config.json", {}) or {}
            name = (
                result.get("task_name")
                or Path(str((conf.get("task") or {}).get("path", ""))).name
                or trial.name
            )
            if name not in plan.get("tasks", []) and name.rsplit("/", 1)[-1] in plan.get("tasks", []):
                name = name.rsplit("/", 1)[-1]
            error = result.get("exception_info") or {}
            message = error.get("exception_message") or ""
            pull_failed = "failed to resolve source metadata" in message or "load metadata for" in message and "failed to do request" in message
            phase = "已结算" if result.get("finished_at") else "运行中"
            event = read(folder / "phases" / job.name / (trial.name + ".json"), {})
            if not result.get("finished_at") and event:
                phase = {
                    "start": "已启动",
                    "environment-start": "准备环境",
                    "agent-start": "Agent 执行中",
                    "agent-end": "Agent 已退出",
                    "verification-start": "判分中",
                    "end": "正在结算",
                    "cancel": "已取消",
                }.get(event["phase"], phase)
            if error:
                phase = "异常"
            usage = result.get("agent_result") or {}
            rows.append(
                dict(
                    task=name,
                    trial=trial.name,
                    agent=agent,
                    attempt=attempt,
                    phase=phase,
                    input=usage.get("n_input_tokens"),
                    output=usage.get("n_output_tokens"),
                    reward=(result.get("verifier_result") or {}).get("rewards", {}),
                    error=("基础镜像拉取失败" if pull_failed else (error.get("exception_type") or "试跑异常") if error else None),
                    diagnostic=("请检查 Docker Desktop 访问镜像仓库的网络或代理，然后重跑。" if pull_failed else ""),
                    cost=usage.get("cost_usd"),
                    started=result.get("started_at"),
                    finished=result.get("finished_at"),
                    artifact=str(trial),
                    log=tail(trial / "trial.log", 900),
                    verifier=tail(trial / "verifier/test-stdout.txt", 900),
                    trajectory=(trial / "agent/trajectory.json").is_file(),
                )
            )
    logs = sorted(folder.glob("*.log"), key=lambda p: p.stat().st_mtime)
    state = status(folder)
    if state["status"] == "completed" and any(row["error"] for row in rows):
        state = dict(state, status="failed" if all(row["error"] for row in rows) else "partial")
    return dict(
        plan=plan,
        state=state,
        rows=rows,
        jobs=jobs,
        log=tail(logs[-1]) if logs else "",
        directory=str(folder),
    )


def artifact_text(request):
    folder = run_dir(request["id"])
    job = request["job"]
    trial = request["trial"]
    if (
        not re.fullmatch(r"[a-z-]+-[1-9][0-9]?", job)
        or job.rsplit("-", 1)[0] not in BENCH_AGENTS | {"oracle"}
        or not re.fullmatch(r"[\w.-]+", trial)
        or trial in (".", "..")
    ):
        raise ValueError("无效的试跑记录")
    names = {
        "trajectory": "agent/trajectory.json",
        "verifier": "verifier/test-stdout.txt",
        "trial": "trial.log",
    }
    if request["kind"] not in names:
        raise ValueError("未知产物类型")
    path = folder / "jobs" / job / trial / names[request["kind"]]
    if (
        not path.resolve().is_relative_to((folder / "jobs").resolve())
        or not path.is_file()
    ):
        raise ValueError("产物尚未生成")
    return tail(path, 32000)


def dispatch(message):
    os.umask(0o077)
    RUNS.mkdir(parents=True, exist_ok=True)
    action, req = message["action"], message.get("request")
    if action == "sync":
        return sync()
    if action in ("install", "update"):
        return install(action == "update")
    if action == "overview":
        history = []
        for p in RUNS.glob("*/plan.json"):
            plan = read(p)
            if plan:
                history.append(
                    dict(
                        id=plan["id"],
                        mode=plan["mode"],
                        created=plan["created"],
                        **status(p.parent),
                    )
                )
        try:
            docker = output(
                "docker", "info", "--format", "{{.ServerVersion}}", timeout=4
            )
        except (OSError, ValueError, subprocess.TimeoutExpired):
            docker = None
        return dict(
            amagi=detect_amagi(req),
            catalog=read(ROOT / "catalog.json"),
            docker=docker,
            history=sorted(history, key=lambda r: r["created"], reverse=True),
            distro=os.getenv("WSL_DISTRO_NAME", "WSL"),
            installed=binary(active_version()).is_file(),
            version=active_version(),
            candidate=read(ROOT / "candidate.json", {}).get("version"),
        )
    if action == "start":
        return prepare(
            req,
            message.get("connection") or {},
            message["adapter"],
            message["controller"],
        )
    if action == "artifact":
        return artifact_text(req)
    if action == "detail":
        return detail(req)
    if action == "stop":
        folder = run_dir(req)
        if (
            status(folder)["status"] in ("starting", "running", "stopping")
            and (folder / "plan.json").is_file()
        ):
            (folder / "stop").touch()
        return status(folder)
    raise ValueError("未知操作")


if __name__ == "__main__":
    if sys.argv[1:] == ["worker"]:
        folder = Path.cwd()
        try:
            result = dict(
                status=execute(folder, read(folder / "plan.json"), json.load(sys.stdin))
            )
        except Exception as exc:
            result = dict(status="failed", error=str(exc))
        save(folder / "state.json", dict(result, ended=now()))
    else:
        try:
            print(json.dumps(dispatch(msg)))
        except Exception as exc:
            sys.exit(str(exc))
