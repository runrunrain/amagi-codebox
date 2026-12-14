import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { currentVersion } from './version.mjs'

const cwd = fileURLToPath(new URL('../', import.meta.url))
const run = (command, args) => execFileSync(command, args, { cwd, stdio: 'inherit' })
const version = currentVersion().name
run(process.execPath, ['scripts/version.mjs', '--sync'])
let commit = 'unknown'
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd, encoding: 'utf8' }).trim()
} catch { /* Source archive without Git metadata. */ }
const go = execFileSync('go', ['env', 'GOVERSION'], { cwd, encoding: 'utf8' }).trim()
const time = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
// Wails preBuildHooks install mobile dependencies and build the embedded browser clients.
const platform = process.platform === 'darwin' && process.env.GITHUB_ACTIONS ? ['-platform', 'darwin/arm64'] : []
run('wails', ['build', ...platform, '-trimpath', '-ldflags',
  `-X main.Version=v${version} -X main.GitCommit=${commit} -X main.BuildTime=${time} -X main.GoVersion=${go}`])
if (!process.argv.includes('--desktop-only')) {
  run(process.execPath, ['mobile/scripts/android-release.mjs', ...(process.argv.includes('--offline') ? ['--offline'] : [])])
}
console.log('Built Amagi CodeBox v' + version)
