import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, lstatSync, mkdirSync, symlinkSync, linkSync, writeFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Script } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { wslClaudeOnboardingCommand } from '../../../views/settings/wslClaudeOnboardingCommand'
import repairSource from '../../../views/settings/wslClaudeOnboardingRepair.cjs?raw'

it('ships the standalone JS verbatim inside a quoted Bash heredoc', () => {
  expect(() => new Script(repairSource)).not.toThrow()
  expect(wslClaudeOnboardingCommand).toContain(`<<'CODEBOX_CLAUDE_REPAIR'\n${repairSource.trimEnd()}\nCODEBOX_CLAUDE_REPAIR\n`)
  expect(repairSource).not.toMatch(/^CODEBOX_CLAUDE_REPAIR$/m)
})

// Real Bash, Node and Linux filesystem operations; the preload supplies only an isolated
// passwd home and a deterministic external change for the commit-race regression.
describe.skipIf(process.platform !== 'linux')('copied Claude onboarding repair command', () => {
  const name = '.claude.json'
  let sandbox: string
  let home: string
  let target: string
  let preload: string

  beforeEach(() => {
    const temp = mkdtempSync(join(tmpdir(), 'codebox-claude-repair-'))
    sandbox = temp
    home = join(temp, 'fixture-home')
    target = join(home, name)
    preload = join(temp, 'fixture.cjs')
    mkdirSync(home, { mode: 0o700 })
    writeFileSync(preload, `
      const os = require('node:os')
      const actualUser = os.userInfo()
      os.userInfo = () => ({ ...actualUser, homedir: ${JSON.stringify(home)} })
      if (process.env.FIXTURE_CONCURRENT_UPDATE) {
        const fs = require('node:fs')
        const sync = fs.fsyncSync
        let writes = 0
        fs.fsyncSync = fd => {
          sync(fd)
          if (++writes !== 2) return
          fs.writeFileSync(${JSON.stringify(target + '.new')}, process.env.FIXTURE_CONCURRENT_UPDATE)
          fs.renameSync(${JSON.stringify(target + '.new')}, ${JSON.stringify(target)})
        }
      }
    `)
  })

  afterEach(() => rmSync(sandbox, { recursive: true, force: true }))

  function run(input = 'yes\n', overrides: Record<string, string> = {}) {
    const res = spawnSync('bash', ['--noprofile', '--norc', '-c', wslClaudeOnboardingCommand], {
      cwd: sandbox,
      env: {
        PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
        HOME: home,
        WSL_DISTRO_NAME: 'fixture-ubuntu',
        NODE_OPTIONS: `--require ${JSON.stringify(preload)}`,
        ...overrides,
      },
      input,
      encoding: 'utf8',
      timeout: 5000,
    })
    expect(res.error).toBeUndefined()
    const output = res.stdout + res.stderr
    expect(output).not.toContain(sandbox)
    expect(output).not.toContain('fixture-secret')
    return { code: res.status, output }
  }

  it('changes only the top-level flag, stores an exact private backup, and is idempotent', () => {
    const original = '{\r\n  "mint": 123456789012345678901,\r\n  "projects": {"hasCompletedOnboarding":false,"trust":"fixture-secret"}\r\n}\r\n'
    writeFileSync(target, original, { mode: 0o644 })
    const oldInode = lstatSync(target).ino
    expect(run()).toMatchObject({ code: 0, output: expect.stringContaining('已修复') })
    const files = readdirSync(home)
    const backup = files.find(file => file.startsWith(name + '.codebox-backup-'))!
    expect(files).toEqual([name, backup])
    const backupDir = join(home, backup)
    expect(readdirSync(backupDir)).toEqual([name])
    expect(readFileSync(join(backupDir, name), 'utf8')).toBe(original)
    expect(readFileSync(target, 'utf8')).toBe(original.replace('\r\n}\r\n', ',\r\n  "hasCompletedOnboarding": true\r\n}\r\n'))
    expect(lstatSync(backupDir).mode & 0o777).toBe(0o700)
    expect(lstatSync(join(backupDir, name)).mode & 0o777).toBe(0o600)
    expect(lstatSync(target).mode & 0o777).toBe(0o600)
    const newInode = lstatSync(target).ino
    expect(newInode).not.toBe(oldInode)
    expect(run('')).toMatchObject({ code: 0, output: expect.stringContaining('无需修复') })
    expect(readdirSync(home)).toEqual(files)
    expect(lstatSync(target).ino).toBe(newInode)
  })

  it('warns before replacing a non-true value and preserves the rest of the source', () => {
    const encodedKey = String.raw`"has\u0043ompletedOnboarding"`
    const previousValue = String.raw`[{"literal":"}\",:[]","embedded":{"hasCompletedOnboarding":true}}]`
    const original = `{${encodedKey} :  ${previousValue} , "opaque":-0}`
    writeFileSync(target, original)
    expect(run()).toMatchObject({ code: 0, output: expect.stringContaining('不是 true') })
    expect(readFileSync(target, 'utf8')).toBe(original.replace(previousValue, 'true'))
  })

  it.each(['', 'no\n', 'y\n'])('makes no writes when confirmation is %j', input => {
    writeFileSync(target, '{}')
    const before = lstatSync(target)
    expect(run(input)).toMatchObject({ code: 0, output: expect.stringContaining('已取消') })
    expect(readFileSync(target, 'utf8')).toBe('{}')
    expect(lstatSync(target).ino).toBe(before.ino)
    expect(readdirSync(home)).toEqual([name])
  })

  it.each([
    ['invalid JSON', '{"fixture-secret":'],
    ['non-object null', 'null'],
    ['non-object array', '[{}]'],
    ['duplicate target key', '{"hasCompletedOnboarding":false,"has\\u0043ompletedOnboarding":true}'],
    ['invalid UTF-8', Buffer.from([0x7b, 0xff, 0x7d])],
  ])('fails closed for %s', (_label, data) => {
    writeFileSync(target, data)
    const before = readFileSync(target)
    expect(run().code).toBe(1)
    expect(readFileSync(target)).toEqual(before)
    expect(readdirSync(home)).toEqual([name])
  })

  it('refuses a missing file, a directory, a FIFO, a symbolic link and a hard link', () => {
    expect(run().code).toBe(1)
    expect(readdirSync(home)).toEqual([])
    mkdirSync(target)
    expect(run().code).toBe(1)
    expect(lstatSync(target).isDirectory()).toBe(true)
    rmSync(target, { recursive: true })
    expect(spawnSync('mkfifo', [target]).status).toBe(0)
    expect(run().code).toBe(1)
    expect(lstatSync(target).isFIFO()).toBe(true)
    rmSync(target)
    const other = join(sandbox, 'other.json')
    writeFileSync(other, '{}')
    symlinkSync(other, target)
    expect(run().code).toBe(1)
    expect(lstatSync(target).isSymbolicLink()).toBe(true)
    rmSync(target)
    linkSync(other, target)
    expect(run().code).toBe(1)
    expect(lstatSync(target).nlink).toBe(2)
    expect(readFileSync(other, 'utf8')).toBe('{}')
    expect(readdirSync(home)).toEqual([name])
  })

  it('refuses a redirected config root, a foreign HOME, sudo, or a shared-writable HOME', () => {
    writeFileSync(target, '{}')
    expect(run('yes\n', { CLAUDE_CONFIG_DIR: join(sandbox, 'not-default') }).output).toContain('自定义配置根')
    expect(run('yes\n', { HOME: sandbox }).output).toContain('非默认 HOME')
    expect(run('yes\n', { SUDO_USER: 'fixture-user' }).output).toContain('不要使用 sudo')
    chmodSync(home, 0o777)
    expect(run().output).toContain('其他用户不可写')
    expect(readFileSync(target, 'utf8')).toBe('{}')
    expect(readdirSync(home)).toEqual([name])
  })

  it('does not displace another repair lock', () => {
    writeFileSync(target, '{}')
    mkdirSync(target + '.codebox-repair.lock')
    expect(run()).toMatchObject({ code: 1, output: expect.stringContaining('另一个修复') })
    expect(readFileSync(target, 'utf8')).toBe('{}')
    expect(readdirSync(home)).toEqual([name, name + '.codebox-repair.lock'])
  })

  it('preserves an external update made after staging and cleans up the aborted attempt', () => {
    writeFileSync(target, '{}')
    const external = '{"newField":"fixture-secret"}\n'
    expect(run('yes\n', { FIXTURE_CONCURRENT_UPDATE: external })).toMatchObject({ code: 1, output: expect.stringContaining('未覆盖') })
    expect(readFileSync(target, 'utf8')).toBe(external)
    expect(readdirSync(home)).toEqual([name])
  })
})
