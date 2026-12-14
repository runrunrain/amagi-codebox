import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = file => readFileSync(resolve(root, file), 'utf8')

export function parseVersion(value) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value)
  if (!match) throw new Error('Expected a release version like v1.3.165')
  const [major, minor, patch] = match.slice(1, 4).map(Number)
  const code = major * 1000000 + minor * 1000 + patch
  if (minor > 999 || patch > 999 || code < 1 || code > 2100000000) {
    throw new Error('Version outside Android versionCode range')
  }
  return { name: value.replace(/^v/, ''), code }
}

export function currentVersion() {
  return parseVersion(JSON.parse(read('wails.json')).info.productVersion)
}

function sync(version, check) {
  const changed = []
  function update(file, transform) {
    const original = read(file)
    const next = transform(original)
    if (next === original) return
    changed.push(file)
    if (!check) writeFileSync(resolve(root, file), next)
  }
  const json = (file, apply) => update(file, text => {
    const data = JSON.parse(text)
    const before = JSON.stringify(data)
    apply(data)
    return before === JSON.stringify(data) ? text : JSON.stringify(data, null, 2) + '\n'
  })
  json('wails.json', data => { data.info.productVersion = version })
  for (const dir of ['', 'frontend/', 'mobile/']) {
    json(dir + 'package.json', data => { data.version = version })
    json(dir + 'package-lock.json', data => {
      data.version = version
      data.packages[''].version = version
    })
  }
  update('README.md', text => text.replace(/badge\/version-.*?-blue\)/, 'badge/version-' + version + '-blue)'))
  if (check && changed.length) throw new Error('Run npm run version:sync to update ' + changed.join(', '))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , action = '--print', input] = process.argv
  if (!['--sync', '--check', '--print', '--code'].includes(action)) throw new Error('Unknown version command')
  const version = input === undefined ? currentVersion() : parseVersion(input)
  if (action === '--sync' || action === '--check') sync(version.name, action === '--check')
  console.log(action === '--code' ? version.code : version.name)
}
