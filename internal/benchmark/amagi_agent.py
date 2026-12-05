"""Harbor installed agent: run the pinned local Amagi source with upstream Pi."""

from pathlib import Path
from harbor.agents.installed.pi import Pi


class CachedPi(Pi):
    async def install(self, environment):
        probe = await environment.exec(
            command="export PATH=/opt/codebox-pi/bin:$PATH; test -x /opt/codebox-pi/bin/node && pi --version",
        )
        if probe.return_code != 0 or (probe.stdout or "").strip() != self._version or self.mcp_servers:
            await super().install(environment)
            return
        # Harbor's Pi adapter sources this file before each command.
        await self.exec_as_agent(environment, """
            mkdir -p "$HOME/.nvm"
            printf '%s\\n' 'export PATH=/opt/codebox-pi/bin:$PATH' >> "$HOME/.nvm/nvm.sh"
        """)


class AmagiPi(CachedPi):
    @staticmethod
    def name():
        return "amagi-pi"

    async def install(self, environment):
        await super().install(environment)
        source = Path(__file__).with_name("amagi.tar.gz")
        await environment.upload_file(source, "/tmp/codebox-amagi.tar.gz")
        await self.exec_as_root(environment, "chmod 644 /tmp/codebox-amagi.tar.gz")
        await self.exec_as_agent(
            environment,
            """
            set -e
            . ~/.nvm/nvm.sh
            dir="$HOME/codebox-amagi"
            mkdir -p "$dir"
            tar xzf /tmp/codebox-amagi.tar.gz -C "$dir"
            cd "$dir"
            npm ci --omit=dev --no-audit --no-fund
            for agent_dir in "$HOME/.pi/agent" /tmp/harbor-pi-agent; do
                mkdir -p "$agent_dir"
                PI_CODING_AGENT_DIR="$agent_dir" pi install "$dir"
                printf '%s\n' '{"profile":"inherit","agents":{}}' > "$agent_dir/amagi.json"
                PI_CODING_AGENT_DIR="$agent_dir" pi list | grep -F "$dir"
            done
        """,
        )
