// One-time provisioning. gh encrypts secrets; never put either value in a CLI argument.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const repo = 'runrunrain/amagi-codebox'
const dir = join(homedir(), '.android/amagi-codebox')
const key = join(dir, 'release.p12')
const password = join(dir, 'release.password')
const studio = join(process.env.ProgramFiles || '', 'Android/Android Studio/jbr/bin/keytool.exe')
const keytool = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/keytool') :
  process.platform === 'win32' && existsSync(studio) ? studio : 'keytool'
const cert = execFileSync(keytool, [
  '-exportcert', '-keystore', key, '-storetype', 'PKCS12', '-storepass:file', password, '-alias', 'codebox',
])
const hash = createHash('sha256').update(cert).digest('hex')
if (hash !== '175e40236316ecd397d66aa8191e3a9421e8624229e10aa77f2ba60c3d2de83a') {
  throw new Error('Wrong release certificate; refusing to replace Actions secrets')
}
console.log('Verified certificate SHA-256:', hash)
if (process.argv[2] === '--check') process.exit(0)
if (process.argv[2] !== '--upload') throw new Error('Use --check or --upload')
function set(name, input) {
  execFileSync('gh', ['secret', 'set', name, '--repo', repo, '--app', 'actions'], {
    input, stdio: ['pipe', 'ignore', 'inherit'],
  })
  console.log('Configured', name, 'for', repo)
}
set('ANDROID_KEYSTORE_BASE64', readFileSync(key).toString('base64'))
set('ANDROID_KEYSTORE_PASSWORD', readFileSync(password, 'utf8').trim())
