"""Incremental, per-trial counters from Harbor's locally mounted agent logs."""
import json

LOGS = {
    "pi": "pi/sessions/*.jsonl", "amagi": "pi/sessions/*.jsonl",
    "claude-code": "sessions/projects/*/*.jsonl",
    "codex": "codex.txt", "opencode": "opencode.txt",
    "antigravity-cli": "antigravity-stream.jsonl",
}


def usage_event(agent, event, position):
    """Return an accounting key and inclusive input/output/cache-read counters."""
    kind = event.get("type")
    key = position
    if agent in ("pi", "amagi"):
        if kind == "message":
            message = event.get("message") or {}
            if message.get("role") not in ("assistant", "toolResult"):
                return
            usage = message.get("usage") or {}
        elif kind in ("compaction", "branch_summary"):
            usage = event.get("usage") or {}
        else:
            return
        raw, output, cached, written = (usage.get(k) for k in ("input", "output", "cacheRead", "cacheWrite"))
    elif agent == "claude-code":
        message = event.get("message") or {}
        if kind != "assistant" or message.get("model") == "<synthetic>":
            return
        key = message.get("id") or position
        usage = message.get("usage") or {}
        raw, output, cached, written = (usage.get(k) for k in
            ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
    elif agent == "codex":
        if kind != "turn.completed":
            return
        usage = event.get("usage") or {}
        return position, counts(usage.get("input_tokens"), usage.get("output_tokens"), usage.get("cached_input_tokens"), 0)
    elif agent == "opencode":
        if kind != "step_finish":
            return
        part = event.get("part") or {}
        key = part.get("id") or position
        usage = part.get("tokens") or {}
        raw, output = usage.get("input"), usage.get("output")
        cached, written = (usage.get("cache") or {}).get("read"), (usage.get("cache") or {}).get("write")
    else:
        kind = event.get("event")
        if kind not in ("step_update", "result"):
            return
        block = event.get(kind) or {}
        key = "aggregate" if kind == "result" else ("step", block["step_index"]) if type(block.get("step_index")) is int else position
        usage = block.get("usage") or {}
        raw, output, cached = (usage.get(k) for k in ("input_tokens", "output_tokens", "cache_read_tokens"))
        written = 0
    if type(raw) is not int or raw < 0:
        return
    inclusive = raw + (cached or 0) + ((written or 0) if agent != "opencode" else 0)
    return key, counts(inclusive, output, cached, written)


def counts(inp, out, cached, written):
    if type(inp) is int and inp >= 0 and type(out) is int and out >= 0:
        return (inp, out, cached if type(cached) is int and 0 <= cached <= inp else None,
                written if type(written) is int and written >= 0 else None)


class TrialUsage:
    def __init__(self, agent):
        self.agent = agent
        self.identity = None
        self.offset = 0
        self.parts = {}
        self.last = None
        self.skip_line = False

    def update(self, directory):
        candidates = [p for p in directory.glob(LOGS[self.agent])
                      if p.is_file() and p.resolve().is_relative_to(directory)]
        if not candidates:
            return
        path = max(candidates, key=lambda p: p.stat().st_mtime_ns)
        stat = path.stat()
        identity = (path, stat.st_ino)
        if self.identity != identity or stat.st_size < self.offset:
            self.identity, self.offset, self.parts, self.skip_line = identity, 0, {}, False
        if stat.st_size == self.offset:
            return
        # Bound work per poll. A trailing partial JSON record is retried after append.
        limit = self.offset + 8 * 1024 * 1024
        with path.open("rb") as stream:
            stream.seek(self.offset)
            while self.offset < limit:
                line = stream.readline(4 * 1024 * 1024)
                if not line:
                    break
                if not line.endswith(b"\n"):
                    if len(line) == 4 * 1024 * 1024:
                        self.skip_line = True
                        self.offset = stream.tell()
                        continue
                    break
                self.offset = stream.tell()
                if self.skip_line:
                    self.skip_line = False
                    continue
                try:
                    event = json.loads(line)
                    item = usage_event(self.agent, event, self.offset)
                    if item and item[1]:
                        key, values = item
                        if self.agent == "antigravity-cli" and key in self.parts:
                            old = self.parts[key]
                            values = tuple(max(a,b) if a is not None and b is not None else b for a,b in zip(old,values))
                        self.parts[key] = values
                except (ValueError, TypeError, AttributeError, RecursionError):
                    continue
        if not self.parts:
            return
        totals = self.parts.get("aggregate")
        if totals is None:
            totals = tuple(sum(column) if None not in column else None for column in zip(*self.parts.values()))
        if totals != self.last:
            self.last = totals
            return dict(zip(("n_input_tokens", "n_output_tokens", "n_cache_tokens", "cache_write_tokens"), totals))


def sample_job(job, agent, snapshots, readers, save):
    if agent not in LOGS:
        return
    try:
        trials = list(job.iterdir())
    except OSError:
        return
    for trial in trials:
        try:
            logs = trial / "agent"
            if trial.is_symlink() or not logs.is_dir() or not logs.resolve().is_relative_to(trial):
                continue
            reader = readers.get(trial.name)
            if reader is None:
                reader = readers[trial.name] = TrialUsage(agent)
            usage = reader.update(logs)
            if usage is not None:
                save(snapshots / (trial.name + ".usage.json"), usage)
        except (OSError, RuntimeError):
            continue  # A collecting/rotating log or symlink loop cannot stop the supervisor.
