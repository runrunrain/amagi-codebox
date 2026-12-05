import json
import tempfile
import unittest
from pathlib import Path

from unittest.mock import Mock
from live_usage import TrialUsage, sample_job


class LiveUsageTest(unittest.TestCase):
    def test_missing_or_inaccessible_job_cannot_interrupt_supervisor(self):
        job = Mock()
        job.iterdir.side_effect = PermissionError("log directory rotating")
        save = Mock()
        sample_job(job, "pi", None, {}, save)
        save.assert_not_called()

    def test_normalized_harness_usage(self):
        pi = {"type": "message", "message": {"role": "assistant", "usage": {"input": 6, "cacheRead": 4, "output": 3}}}
        claude = {"type": "assistant", "message": {"id": "one", "usage": {
            "input_tokens": 5, "cache_read_input_tokens": 4, "cache_creation_input_tokens": 1, "output_tokens": 3}}}
        step = {"event": "step_update", "step_update": {"step_index": 0, "usage": {
            "input_tokens": 6, "output_tokens": 3, "cache_read_tokens": 4}}}
        cases = [
            ("pi", "pi/sessions/main.jsonl", [pi]),
            ("amagi", "pi/sessions/main.jsonl", [pi]),
            ("claude-code", "sessions/projects/app/main.jsonl", [claude, claude]),
            ("codex", "codex.txt", [{"type": "turn.completed", "usage": {"input_tokens": 10, "cached_input_tokens": 4, "output_tokens": 3}}]),
            ("opencode", "opencode.txt", [{"type": "step_finish", "part": {"tokens": {"input": 6, "output": 3, "cache": {"read": 4}}}}]),
            ("antigravity-cli", "antigravity-stream.jsonl", [step, step, {"event": "result", "result": {"usage": step["step_update"]["usage"]}}]),
        ]
        for agent, name, events in cases:
            with self.subTest(agent=agent), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                path = root / name
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text("\n".join(map(json.dumps, events)) + "\n")
                reader = TrialUsage(agent)
                self.assertEqual(reader.update(root), {"n_input_tokens": 10, "n_output_tokens": 3, "n_cache_tokens": 4,
                    "cache_write_tokens": {"claude-code": 1, "codex": 0, "antigravity-cli": 0}.get(agent)})
                self.assertIsNone(reader.update(root))

    def test_partial_append_and_unknown_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "codex.txt"
            record = '{"type":"turn.completed","usage":{"input_tokens":0,"output_tokens":0}}'
            path.write_text(record[:-1])
            reader = TrialUsage("codex")
            self.assertIsNone(reader.update(root))
            with path.open("a") as stream:
                stream.write("}\n")
            self.assertEqual(reader.update(root), {"n_input_tokens": 0, "n_output_tokens": 0, "n_cache_tokens": None, "cache_write_tokens": 0})
            with path.open("a") as stream:
                stream.write('{"type":"turn.completed","usage":{"input_tokens":3,"output_tokens":4,"cached_input_tokens":0}}\n')
            self.assertEqual(reader.update(root), {"n_input_tokens": 3, "n_output_tokens": 4, "n_cache_tokens": None, "cache_write_tokens": 0})
