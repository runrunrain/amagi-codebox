import repairSource from './wslClaudeOnboardingRepair.cjs?raw'

// Use a quoted heredoc for the JS source but leave Node's stdin free for confirmation.
export const wslClaudeOnboardingCommand = `node --input-type=commonjs -e "$(cat <<'CODEBOX_CLAUDE_REPAIR'
${repairSource.trimEnd()}
CODEBOX_CLAUDE_REPAIR
)"`
