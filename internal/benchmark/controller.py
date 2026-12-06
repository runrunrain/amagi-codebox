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
import platform
try:
    import tomllib
except ImportError:  # Distribution Python < 3.11; Harbor has its own modern interpreter.
    tomllib = None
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
            # Any missing blob goes through the single release archive first:
            # raw.githubusercontent.com is often unreachable and api.github.com
            # allows only 60 anonymous requests per hour (HTTP 403) per address.
            if any(
                not (ROOT / "cache" / "blobs" / e["sha"]).exists() for e in selected
            ):
                try:
                    cache_archive(rev, repo, entries)
                except (OSError, tarfile.TarError):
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


WIRE_FORMATS = {"openai-completions": "openai_chat_completions", "anthropic-messages": "anthropic_messages", "openai-responses": "openai_responses"}


HARNESS_FORMATS = {
    "pi": list(WIRE_FORMATS), "amagi": list(WIRE_FORMATS),
    "claude-code": ["anthropic-messages"], "codex": ["openai-responses"],
    "opencode": ["openai-completions", "anthropic-messages"], "antigravity-cli": ["openai-completions"],
}
BENCH_AGENTS = set(HARNESS_FORMATS)


def prepare(plan, conn, adapter, controller, live_usage=""):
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
            if (any(previous.get(k) != plan.get(k) for k in keys)
                    or (plan.get("commit") not in (None, "", "HEAD") and plan["commit"] != previous.get("commit"))
                    or (previous.get("replay") or "") != (plan.get("replay") or "")
                    or (previous.get("agentPresets") or {}) != agent_presets):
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
        for agent, connection in connections.items():
            if connection["format"] not in HARNESS_FORMATS[agent]:
                allowed = " / ".join(HARNESS_FORMATS[agent])
                raise ValueError(f"{agent} 需要兼容预设（{allowed}）")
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
            if "pi" in agents:
                (folder / "pi_bootstrap.py").write_text(adapter)
            (folder / "live_usage.py").write_text(live_usage)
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
        previous = read(path, {}) or {}
        timestamp = event.timestamp.isoformat()
        phase = event.event.value
        timing = getattr(getattr(event, "result", None), "agent_execution", None)
        started = getattr(timing, "started_at", None)
        ended = getattr(timing, "finished_at", None)
        save(path, dict(phase=phase, task=event.task_name, time=timestamp,
                        answerStarted=started.isoformat() if started else (timestamp if phase == "agent-start" else previous.get("answerStarted")),
                        answerEnded=ended.isoformat() if ended else (timestamp if phase == "agent-end" else previous.get("answerEnded"))))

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


# Release artifact digests from google/go-containerregistry v0.20.6.
CRANE_DIGESTS = {
    "x86_64": "c1d593d01551f2c9a3df5ca0a0be4385a839bd9b86d4a76e18d7b17d16559127",
    "arm64": "fc0515857bc38e4ddd2d37a5ab03fb5959449c7b2d4ad759bcc1174ac0cad91b",
}


def registry_proxy(value):
    if value:
        url = urllib.parse.urlsplit(value)
        if url.scheme not in ("http", "https") or not url.hostname or url.username is not None or url.password is not None or url.path not in ("", "/") or url.query or url.fragment:
            raise ValueError("镜像代理应为无凭据的 HTTP(S) 地址")
        _ = url.port
    return value


def registry_mirror(value):
    if value and not re.fullmatch(r"[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?::[0-9]{1,5})?", value):
        raise ValueError("公共镜像缓存应为 HTTPS 主机名，例如 mirror.gcr.io")
    if value:
        _ = urllib.parse.urlsplit("https://" + value).port
    return value


def crane_binary(proxy):
    arch = platform.machine().replace("aarch64", "arm64")
    if arch not in CRANE_DIGESTS:
        raise ValueError("尚不支持此架构的镜像下载工具：" + arch)
    target = ROOT / ("crane-0.20.6-" + arch)
    with lock(ROOT / "crane-install.lock"):
        if target.is_file():
            return target
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({"https": proxy} if proxy else None))
        url = f"https://github.com/google/go-containerregistry/releases/download/v0.20.6/go-containerregistry_Linux_{arch}.tar.gz"
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            archive = Path(tmp) / "crane.tar.gz"
            for attempt in range(2):
                try:
                    with opener.open(url, timeout=60) as response, archive.open("wb") as stream:
                        shutil.copyfileobj(response, stream)
                    break
                except OSError:
                    if attempt:
                        raise
            with archive.open("rb") as stream:
                if hashlib.sha256(stream.read()).hexdigest() != CRANE_DIGESTS[arch]:
                    raise ValueError("镜像下载工具校验失败")
            binary = Path(tmp) / "crane"
            with tarfile.open(archive, "r:gz") as tar:
                member = tar.getmember("crane")
                if not member.isfile():
                    raise ValueError("无效的 crane 发布包")
                with tar.extractfile(member) as source, binary.open("wb") as dest:
                    shutil.copyfileobj(source, dest)
            binary.chmod(0o700)
            binary.replace(target)
    return target


def image_command(args, folder, env=None, download_dir=None):
    with tempfile.TemporaryFile() as log, subprocess.Popen(args, stdin=subprocess.DEVNULL,
            stdout=log, stderr=subprocess.STDOUT, env=env) as proc:
        deadline = time.monotonic() + 600
        last_bytes, next_update = 0, 0.0
        try:
            while proc.poll() is None:
                if (folder / "stop").exists():
                    raise InterruptedError("已停止镜像准备")
                if download_dir and time.monotonic() >= next_update:
                    size = 0
                    for blob in (download_dir / "blobs").glob("*/*"):
                        with contextlib.suppress(FileNotFoundError):
                            size += blob.stat().st_size
                    if size > last_bytes:
                        deadline = time.monotonic() + 600
                        save(folder / "state.json", dict(status="starting", message=f"下载官方镜像 · 已接收 {size // 1048576} MiB"))
                    last_bytes, next_update = size, time.monotonic() + 3
                if time.monotonic() >= deadline:
                    raise ValueError("镜像下载超时")
                time.sleep(0.5)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
        if proc.returncode:
            log.seek(max(0, log.tell() - 1600))
            raise ValueError(log.read().decode(errors="replace").strip())


def hub_repository(image):
    name = image.split("@")[0]
    if ":" in name.rsplit("/", 1)[-1]:
        name = name.rsplit(":", 1)[0]
    parts = name.split("/")
    if len(parts) > 1 and ("." in parts[0] or ":" in parts[0] or parts[0] == "localhost"):
        if parts[0] not in ("index.docker.io", "docker.io", "registry-1.docker.io"):
            return None
        parts = parts[1:]
    return "/".join(parts) if len(parts) > 1 else "library/" + parts[0]


def import_task_image(image, folder, proxy, env, arch):
    crane = str(crane_binary(proxy))
    repo = hub_repository(image)
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        work = Path(tmp)
        archive = work / "image.tar"
        if repo:
            # Trust only Docker Hub to select the platform manifest. A public
            # cache supplies its bytes under the digest, never by a floating tag.
            resolution = subprocess.run([crane, "digest", "--platform", arch, image],
                env=env, capture_output=True, text=True, timeout=60)
            digest = resolution.stdout.strip()
            if resolution.returncode == 0 and re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
                configured = registry_mirror(read(ROOT / "network.json", {}).get("registryMirror", ""))
                host = configured or "mirror.gcr.io"
                source = host + "/" + repo + "@" + digest
                layout = work / "oci"
                # The OCI layout downloads independent layers in parallel.
                # A user-specified regional mirror uses the local WSL route.
                try:
                    for attempt in range(2):
                        try:
                            image_command([crane, "pull", "--format", "oci", "--platform", arch,
                                source, str(layout)], folder, None if configured else env, layout)
                            break
                        except ValueError:
                            if attempt:
                                raise
                    index = read(layout / "index.json")
                    descriptors = index["manifests"]
                    if len(descriptors) != 1 or descriptors[0]["digest"] != digest:
                        raise ValueError("缓存镜像与官方平台摘要不一致")
                    descriptors[0]["annotations"] = {"org.opencontainers.image.ref.name": image,
                        "io.containerd.image.name": "docker.io/" + repo + ":" + (
                            image.rsplit(":", 1)[-1] if ":" in image.rsplit("/", 1)[-1] else "latest")}
                    save(layout / "index.json", index)
                    with tarfile.open(archive, "w") as tar:
                        for name in ("index.json", "oci-layout", "blobs"):
                            tar.add(layout / name, arcname=name)
                    image_command(["docker", "load", "--platform", arch, "-i", str(archive)], folder)
                    return
                except (ValueError, KeyError):
                    if configured:
                        raise
        image_command([crane, "pull", "--platform", arch, image, str(archive)], folder, env)
        image_command(["docker", "load", "-i", str(archive)], folder)


def warm_task_image(image, folder):
    try:
        output("docker", "image", "inspect", image, "--format", "{{.Id}}", timeout=10)
        return
    except ValueError:
        pass
    save(folder / "state.json", dict(status="starting", message="准备官方题目镜像 " + image))
    try:
        pull_base_image(image, folder)
        return
    except ValueError as direct:
        if "@" in image:
            raise ValueError(f"无法拉取固定摘要镜像 {image}：{direct}") from direct
    proxy = registry_proxy(read(ROOT / "network.json", {}).get("registryProxy", ""))
    env = os.environ.copy()
    if proxy:
        env.update(HTTPS_PROXY=proxy, HTTP_PROXY=proxy, https_proxy=proxy, http_proxy=proxy)
    arch = output("docker", "version", "--format", "{{.Server.Os}}/{{.Server.Arch}}", timeout=10)
    try:
        import_task_image(image, folder, proxy, env, arch)
        output("docker", "image", "inspect", image, "--format", "{{.Id}}", timeout=10)
    except (ValueError, OSError) as exc:
        raise ValueError(f"题目镜像 {image} 下载失败。请检查镜像代理。{exc}") from exc


def task_config(path):
    if tomllib is None:
        interpreter = binary(active_version()).with_name("python")
        return json.loads(output(str(interpreter), "-c",
            "import json,sys,tomllib; print(json.dumps(tomllib.load(open(sys.argv[1], 'rb')), default=str))",
            str(path), timeout=15))
    with path.open("rb") as stream:
        return tomllib.load(stream)


def allows_container_proxy(task):
    # A single Compose overlay applies throughout the job. It must be valid for
    # every phase, including verifier-specific environments in multi-step tasks.
    policies = [task.get("environment", {})]
    for step in [task, *task.get("steps", [])]:
        verifier = step.get("verifier", {})
        policies.extend((step.get("agent", {}), verifier, verifier.get("environment", {})))
    return all(policy.get("network_mode", "public" if policy.get("allow_internet", True) else "no-network") == "public"
               and not policy.get("allowed_hosts") for policy in policies)


def warm_base_images(data, tasks, folder):
    # Match Harbor’s prebuilt-image preference before inspecting Dockerfile bases.
    images = set()
    for task in tasks:
        config = data / task / "task.toml"
        if config.exists():
            prebuilt = task_config(config).get("environment", {}).get("docker_image")
            if prebuilt:
                cache_key = hashlib.sha256(prebuilt.encode()).hexdigest()
                with lock(ROOT / (cache_key + ".image.lock")):
                    warm_task_image(prebuilt, folder)
                continue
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



def cached_tool_mounts(agent, plan):
    # Expose only public tool files, read-only. Never mount the user's npm cache,
    # configuration, credentials, checkout or home inside a benchmark task.
    if agent == "claude-code":
        candidates = [Path.home() / ".npm-global/bin/claude"]
        if shutil.which("claude"):
            candidates.insert(0, Path(shutil.which("claude")))
        for candidate in candidates:
            if candidate.is_file():
                with candidate.open("rb") as stream:
                    if stream.read(4) == b"\x7fELF":
                        return [str(candidate.resolve()) + ":/usr/local/bin/claude:ro"]
        return []
    if agent not in ("pi", "amagi") or not shutil.which("npm") or not shutil.which("node"):
        return []
    node = Path(shutil.which("node")).resolve()
    npm_dir = Path(shutil.which("npm")).resolve().parents[1]
    if not (npm_dir / "bin/npm-cli.js").is_file():
        return []
    version = plan["pi"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        return []
    with lock(ROOT / "pi-tools.lock"):
        prefix = ROOT / ("pi-tools-" + version)
        if not prefix.exists():
            with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
                target = Path(tmp) / "prefix"
                # Offline install checks npm integrity and cannot run package scripts.
                result = subprocess.run(["npm", "install", "--offline", "--global", "--prefix", str(target),
                    "--registry=https://registry.npmjs.org", "--ignore-scripts", "--no-audit", "--no-fund",
                    "@earendil-works/pi-coding-agent@" + version], capture_output=True, timeout=90)
                if result.returncode:
                    return []
                (target / "bin/npm").write_text('#!/bin/sh\nexec node /opt/codebox-npm/bin/npm-cli.js "$@"\n')
                (target / "bin/npm").chmod(0o755)
                (target / "bin/node").touch()
                target.rename(prefix)
    return [str(prefix) + ":/opt/codebox-pi:ro", str(node) + ":/opt/codebox-pi/bin/node:ro",
            str(npm_dir) + ":/opt/codebox-npm:ro"]


def execute(folder, plan, conn):
    from live_usage import sample_job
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
    network = read(ROOT / "network.json", {})
    container_proxy = registry_proxy(network.get("containerProxy", ""))
    if container_proxy:
        for task in plan["tasks"]:
            if not allows_container_proxy(task_config(data / task / "task.toml")):
                container_proxy = ""
                break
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
                "--ek", "auto_mounting=true",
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
            try:
                volumes = cached_tool_mounts(agent, plan)
            except (OSError, subprocess.TimeoutExpired):
                volumes = []  # Harbor can provision the agent itself.
            service = {"volumes": volumes} if volumes else {}
            if volumes and agent == "pi" and (folder / "pi_bootstrap.py").is_file():
                args[-1] = "pi_bootstrap:CachedPi"
            if container_proxy:
                endpoint_host = urllib.parse.urlsplit(conn.get("endpoint") or "").hostname
                bypass = ["localhost", "127.0.0.1", "::1", "api.openai.com", "api.anthropic.com"]
                if endpoint_host:
                    bypass.append(endpoint_host)
                variables = {"http_proxy": container_proxy, "https_proxy": container_proxy,
                             "no_proxy": ",".join(bypass)}
                variables.update({k.upper(): v for k, v in variables.copy().items()})
                service["environment"] = variables
                # Only dependency provisioning gets extra time on a proxied connection.
                args.extend(["--agent-setup-timeout-multiplier", "10"])
            if service:
                overlay = folder / (job + "-network.json")
                save(overlay, {"services": {"main": service}})
                args.extend(["--extra-docker-compose", str(overlay)])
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
                readers, next_sample = {}, 0
                stop_time = None
                while proc.poll() is None:
                    if time.monotonic() >= next_sample:
                        sample_job(folder / "jobs" / job, agent, phases, readers, save)
                        next_sample = time.monotonic() + 2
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
                # The last native event is often flushed between the final poll and exit.
                sample_job(folder / "jobs" / job, agent, phases, readers, save)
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


def provider_failure(trial, agent):
    # Some CLIs exit successfully after an authentication error. Harbor still
    # grades the workspace. Classify the final native event and retain its score.
    patterns = {"claude-code": "agent/claude-code.txt", "pi": "agent/pi/sessions/*.jsonl",
                "amagi": "agent/pi/sessions/*.jsonl"}
    if agent not in patterns:
        return ""
    try:
        files = (p for p in trial.glob(patterns[agent]) if not p.is_symlink()
                 and p.resolve().is_relative_to(trial) and p.is_file())
        path = max(files, key=lambda p: p.stat().st_mtime_ns, default=None)
        if path is None:
            return ""
        with path.open("rb") as stream:
            stream.seek(max(0, os.fstat(stream.fileno()).st_size - 262144))
            lines = stream.read(262144).splitlines()
    except (OSError, RuntimeError):
        return ""
    for line in reversed(lines):
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            continue
        if not isinstance(event, dict):
            continue
        if agent == "claude-code":
            if event.get("type") != "result":
                continue
            if not event.get("is_error"):
                return ""
            error = str(event.get("result") or "")
            return "模型鉴权失败（HTTP 401）" if re.search(r"\b401\b", error) else "Claude Code 运行失败"
        message = event.get("message") or {}
        if event.get("type") == "message" and isinstance(message, dict) and message.get("role") == "assistant":
            if message.get("stopReason") != "error":
                return ""
            error = str(message.get("errorMessage") or "")
            return "模型鉴权失败（HTTP 401）" if re.search(r"\b401\b", error) else "模型调用失败"
    return ""


def answer_seconds(start, end, running):
    if not start or (not end and not running):
        return None
    try:
        beginning = datetime.datetime.fromisoformat(start.replace("Z", "+00:00"))
        finish = datetime.datetime.fromisoformat(end.replace("Z", "+00:00")) if end else datetime.datetime.now(datetime.timezone.utc)
        return max(0, int((finish - beginning).total_seconds()))
    except (TypeError, ValueError, AttributeError):
        return None


def verifier_checks(trial):
    path = trial / "verifier/ctrf.json"
    try:
        if not path.is_file() or not path.resolve().is_relative_to(trial):
            return None
        with path.open("rb") as stream:
            data = stream.read(4 * 1024 * 1024 + 1)
        if len(data) > 4 * 1024 * 1024:
            return None
        report = json.loads(data)
    except (OSError, ValueError, UnicodeError, RecursionError, RuntimeError):
        return None
    results = report.get("results") if isinstance(report, dict) else None
    tests = results.get("tests") if isinstance(results, dict) else None
    if not isinstance(tests, list):
        return None
    return [dict(name=t["name"], status=t["status"]) for t in tests if isinstance(t, dict)
            and isinstance(t.get("name"), str) and isinstance(t.get("status"), str)]


def trial_cache_writes(trial, agent, usage, snapshot):
    for record in (usage, snapshot):
        count = record.get("cache_write_tokens")
        if type(count) is int and count >= 0 and all(
            usage.get(k) == record.get(k) for k in ("n_input_tokens", "n_output_tokens", "n_cache_tokens")
        ):
            return count
    if agent in ("codex", "antigravity-cli"):
        return 0
    # Older trials saved cache writes in the ATIF final metrics only.
    path = trial / "agent/trajectory.json"
    try:
        if not path.is_file() or not path.resolve().is_relative_to(trial) or path.stat().st_size > 4 * 1024 * 1024:
            return None
        metrics = (read(path, {}) or {}).get("final_metrics") or {}
        if metrics.get("total_prompt_tokens") != usage.get("n_input_tokens"):
            return None
        extra = metrics.get("extra") or {}
        key = "total_cache_creation_input_tokens" if agent == "claude-code" else "cache_write_tokens"
        count = extra.get(key)
        return count if type(count) is int and count >= 0 else None
    except (OSError, RuntimeError, UnicodeError, AttributeError):
        return None


def detail(id_):
    folder = run_dir(id_)
    plan = read(folder / "plan.json")
    if not plan:
        raise ValueError("找不到本次运行")
    rows, jobs = [], []
    state = status(folder)
    active = state["status"] in ("starting", "running", "stopping")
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
            prebuilt_pull_failed = "failed to resolve reference" in message and "pulling" in message.lower()
            pull_failed = prebuilt_pull_failed or "failed to resolve source metadata" in message or "load metadata for" in message and "failed to do request" in message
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
            model_error = ""
            if result.get("finished_at"):
                model_error = provider_failure(trial, agent)
                if error and ("Authentication" in (error.get("exception_type") or "") or re.search(r"(?i)(?:http(?: error)?|api error|status(?: code)?)[ :=]+401\b|\b401\s+unauthorized", message)):
                    model_error = "模型鉴权失败（HTTP 401）"
            if error or model_error:
                phase = "异常"
            official = result.get("agent_result") or {}
            usage = official
            snapshot = read(folder / "phases" / job.name / (trial.name + ".usage.json"), {}) or {}
            usage_source = "harbor"
            counters = ("n_input_tokens", "n_output_tokens", "n_cache_tokens")
            if all(usage.get(k) is None for k in counters):
                parts = (official.get("model_usage") or {}).values()
                if parts and all(isinstance(part, dict) and all(type(part.get(k)) is int for k in counters[:2]) for part in parts):
                    usage = {k: sum(part[k] for part in parts) if all(type(part.get(k)) is int for part in parts) else None
                             for k in counters}
                else:
                    usage = snapshot
                    usage_source = "observed" if usage else None
            inp, out, cached = (usage.get(k) for k in counters)
            timing = result.get("agent_execution") or {}
            start = timing.get("started_at") or event.get("answerStarted")
            if not start and event.get("phase") == "agent-start":
                start = event.get("time")
            end = timing.get("finished_at") or event.get("answerEnded")
            answering = active and not result.get("finished_at") and event.get("phase") == "agent-start"
            rows.append(
                dict(
                    task=name,
                    trial=trial.name,
                    agent=agent,
                    attempt=attempt,
                    phase=phase,
                    input=inp, output=out, cached=cached, usageSource=usage_source,
                    totalTokens=inp + out if inp is not None and out is not None else None,
                    cacheHitRate=cached / inp if inp and cached is not None and 0 <= cached <= inp else None,
                    answerSeconds=answer_seconds(start, end, answering), checks=verifier_checks(trial),
                    reward=(result.get("verifier_result") or {}).get("rewards", {}),
                    error=model_error or ("题目镜像拉取失败" if prebuilt_pull_failed else "基础镜像拉取失败" if pull_failed else (error.get("exception_type") or "试跑异常") if error else None),
                    diagnostic=("请在 Provider Center 检查所选预设的凭据和端点，然后重跑。" if "鉴权" in model_error
                                else "请检查 Docker Desktop 访问镜像仓库的网络或代理，然后重跑。" if pull_failed else ""),
                    cost=official.get("cost_usd"),
                    modelUsage=official.get("model_usage") or {},
                    cacheWrite=trial_cache_writes(trial, agent, usage, snapshot) if inp is not None else None,
                    started=result.get("started_at"),
                    finished=result.get("finished_at"),
                    artifact=str(trial),
                    log=tail(trial / "trial.log", 900),
                    verifier=tail(trial / "verifier/test-stdout.txt", 900),
                    trajectory=(trial / "agent/trajectory.json").is_file(),
                )
            )
    logs = sorted(folder.glob("*.log"), key=lambda p: p.stat().st_mtime)
    if state["status"] in ("completed", "partial") and any(row["error"] for row in rows):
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
    if action in ("registry-proxy", "container-proxy", "registry-mirror"):
        value = registry_mirror(req or "") if action == "registry-mirror" else registry_proxy(req or "")
        field = {"registry-proxy":"registryProxy", "container-proxy":"containerProxy", "registry-mirror":"registryMirror"}[action]
        with lock(ROOT / "network.lock"):
            network = read(ROOT / "network.json", {})
            network[field] = value
            save(ROOT / "network.json", network)
        return {field: value}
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
        network = read(ROOT / "network.json", {})
        return dict(
            harnesses=HARNESS_FORMATS,
            registryMirror=network.get("registryMirror", ""),
            containerProxy=network.get("containerProxy", ""),
            registryProxy=network.get("registryProxy", ""),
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
            message["liveUsage"],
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
            result = dict(status="stopped") if (folder / "stop").exists() else dict(status="failed", error=str(exc))
        save(folder / "state.json", dict(result, ended=now()))
    else:
        try:
            print(json.dumps(dispatch(msg)))
        except Exception as exc:
            sys.exit(str(exc))
