// Copied into Bash by wslClaudeOnboardingCommand.ts; requires only Linux Node.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { TextDecoder } = require('node:util')
const { Buffer } = require('node:buffer')
const process = require('node:process')
const console = require('node:console')

const FLAG = 'hasCompletedOnboarding'
const NAME = '.claude.json'
const CONFLICT = '检测到配置在修复期间发生变化，未覆盖。请关闭 Claude Code 会话后重试。'

class Refusal extends Error {}

function refuse(message) {
  throw new Refusal(message)
}

function sameFile(a, b) {
  return ['dev', 'ino', 'size', 'mode', 'uid', 'gid', 'nlink', 'mtimeNs', 'ctimeNs'].every(key => a[key] === b[key])
}

function snapshot(target, uid) {
  const stat = file => fs.lstatSync(file, { bigint: true })
  let entry
  try {
    entry = stat(target)
  } catch (error) {
    if (error.code === 'ENOENT') refuse('没有现成的 ~/.claude.json，不会创建配置。')
    throw error
  }
  if (!entry.isFile() || entry.uid !== BigInt(uid) || entry.nlink !== 1n) {
    refuse('~/.claude.json 必须是当前用户独占的普通文件（不能是符号链接或硬链接）。')
  }
  // No-follow and nonblocking also cover replacement by a link or FIFO between lstat and open.
  const fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    if (!sameFile(entry, fs.fstatSync(fd, { bigint: true }))) refuse(CONFLICT)
    const bytes = fs.readFileSync(fd)
    if (!sameFile(entry, stat(target))) refuse(CONFLICT)
    return { entry, bytes }
  } finally {
    fs.closeSync(fd)
  }
}

function editFlag(source, config) {
  // JSON.parse has already validated the document. Find only the top-level value span;
  // do not round-trip unrelated numbers, project trust, or any other fields through JS.
  let depth = 0
  let key
  let start
  let span
  for (const { 0: token, index } of source.matchAll(/"(?:\\.|[^"\\])*"|[[\]{}:,]/gs)) {
    if (depth === 1 && token === ':' && key === FLAG) start = index + 1
    if (depth === 1 && (token === ',' || token === '}')) {
      if (start !== undefined) {
        if (span) refuse('首次启动标记重复，无法安全修复。')
        const raw = source.slice(start, index)
        span = [index - raw.trimStart().length, start + raw.trimEnd().length]
      }
      key = undefined
      start = undefined
    }
    if (depth === 1 && key === undefined && token.startsWith('"')) key = JSON.parse(token)
    if (token === '{' || token === '[') depth++
    if (token === '}' || token === ']') depth--
  }
  if (Object.hasOwn(config, FLAG) && config[FLAG] === true) return null
  if (span) return source.slice(0, span[0]) + 'true' + source.slice(span[1])

  const end = source.slice(0, source.lastIndexOf('}')).trimEnd().length
  const sep = source.includes('\n') ? (source.includes('\r\n') ? '\r\n  ' : '\n  ') : ' '
  return source.slice(0, end) + (Object.keys(config).length ? ',' : '') + sep + `"${FLAG}": true` + source.slice(end)
}

function writePrivate(file, bytes) {
  const fd = fs.openSync(file, 'wx', 0o600)
  try {
    fs.writeFileSync(fd, bytes)
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}

function repair() {
  if (process.platform !== 'linux' || !(/microsoft/i.test(os.release()) || process.env.WSL_DISTRO_NAME)) {
    refuse('请在目标 WSL 发行版中使用 Linux Node 运行。')
  }
  if (process.getuid() === 0 || process.env.SUDO_USER) refuse('请用启动 Claude Code 的普通用户运行，不要使用 sudo。')

  const { homedir: home, uid } = os.userInfo()
  if (process.env.CLAUDE_CONFIG_DIR || os.homedir() !== home || fs.realpathSync(home) !== home) {
    refuse('检测到自定义配置根或非默认 HOME，不会修改配置。')
  }
  const homeStat = fs.lstatSync(home)
  if (!homeStat.isDirectory() || homeStat.uid !== uid || (homeStat.mode & 0o022) !== 0) {
    refuse('HOME 必须是当前用户拥有、其他用户不可写的目录。')
  }
  const target = path.join(home, NAME)
  const before = snapshot(target, uid)
  let source, config
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(before.bytes)
    config = JSON.parse(source)
  } catch {
    refuse('~/.claude.json 不是有效的 UTF-8 JSON，不会修改。')
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) refuse('~/.claude.json 的顶层必须是对象，不会修改。')
  const updated = editFlag(source, config)
  if (updated === null) {
    console.log('首次启动标记已经是 true，无需修复。')
    return
  }

  console.log(Object.hasOwn(config, FLAG) ? '现有首次启动标记不是 true，将替换它（不显示旧值）。' : '现有配置缺少首次启动标记。')
  console.log('仅用于第三方 API。请先关闭此发行版中的所有 Claude Code 会话；将备份本地文件，并只将首次启动标记设为 true。不修改凭据或目录信任。')
  console.log('确认请输入 yes 并回车；其他输入取消：')
  const reply = Buffer.alloc(16)
  const count = fs.readSync(0, reply, 0, reply.length, null)
  if (!['yes\n', 'yes\r\n'].includes(reply.toString('utf8', 0, count))) {
    console.log('已取消；未修改配置。')
    return
  }

  process.umask(0o077)
  // Serialize copies of this command. Claude and other writers don't take this lock.
  const lock = target + '.codebox-repair.lock'
  try {
    fs.mkdirSync(lock, { mode: 0o700 })
  } catch (error) {
    if (error.code === 'EEXIST') refuse('另一个修复正在运行，或上次异常退出留下修复锁。未修改配置。')
    throw error
  }
  let backupDir
  let committed = false
  try {
    backupDir = fs.mkdtempSync(target + '.codebox-backup-')
    const staged = path.join(backupDir, 'replacement')
    writePrivate(path.join(backupDir, NAME), before.bytes)
    writePrivate(staged, updated)
    // Re-open and compare immediately before atomic rename. Keep other writers closed:
    // Node/Linux rename has no compare-and-swap against an unrelated writer.
    const current = snapshot(target, uid)
    if (!sameFile(before.entry, current.entry) || !before.bytes.equals(current.bytes)) refuse(CONFLICT)
    fs.renameSync(staged, target)
    committed = true
    console.log(`已修复。私有原始备份：~/${path.basename(backupDir)}/${NAME}`)
  } finally {
    try {
      if (backupDir && !committed) {
        for (const file of [NAME, 'replacement']) {
          try { fs.unlinkSync(path.join(backupDir, file)) } catch (error) { if (error.code !== 'ENOENT') throw error }
        }
        fs.rmdirSync(backupDir)
      }
    } catch {
      console.error('未能清理本次生成的私有临时目录。')
    }
    try { fs.rmdirSync(lock) } catch { console.error('未能移除本次修复锁。') }
  }
}

try {
  repair()
} catch (error) {
  // Neither OS errors nor JSON parse errors are safe to print (paths / file contents).
  console.error(error instanceof Refusal ? error.message : '无法安全完成修复；未替换配置。')
  process.exitCode = 1
}
