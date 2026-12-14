// Build with the original release key only. Never create a replacement key implicitly.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { currentVersion } from '../../scripts/version.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const cwd = join(root, 'mobile/android')
const win = process.platform === 'win32'
const home = homedir()
const env = {...process.env}
if (win && !env.JAVA_HOME) env.JAVA_HOME = join(env.ProgramFiles, 'Android/Android Studio/jbr')
env.ANDROID_HOME ||= env.ANDROID_SDK_ROOT || (win ? join(env.LOCALAPPDATA, 'Android/Sdk')
  : join(home, process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk'))
const tools = join(env.ANDROID_HOME, 'build-tools/35.0.0')
const java = env.JAVA_HOME ? join(env.JAVA_HOME, win ? 'bin/java.exe' : 'bin/java') : 'java'
const tool = name => join(tools, win ? name + '.exe' : name)
const keyDir = join(home, '.android/amagi-codebox')
const certificate = '175e40236316ecd397d66aa8191e3a9421e8624229e10aa77f2ba60c3d2de83a'
const version = currentVersion()

for (const file of ['release.p12', 'release.password']) {
  if (!existsSync(join(keyDir, file))) throw new Error('Restore the original signing files in ' + keyDir + ' or use --desktop-only.')
}
if (!existsSync(tool('aapt'))) throw new Error('Install Android SDK 35 and Build Tools 35.0.0 or set ANDROID_HOME.')
const args = [':app:assembleRelease', ':app:lintRelease']
if (process.argv.includes('--offline')) args.push('--offline')
execFileSync(win ? 'cmd.exe' : 'sh', [...(win ? ['/d', '/c', 'gradlew.bat'] : ['./gradlew']), ...args], { cwd, env, stdio: 'inherit' })

const apk = join(cwd, 'app/build/outputs/apk/release/app-release.apk')
const certs = execFileSync(java, ['-jar', join(tools, 'lib/apksigner.jar'), 'verify', '--print-certs', apk], { encoding: 'utf8' })
if (!certs.includes('Signer #1 certificate SHA-256 digest: ' + certificate)) throw new Error('Unexpected APK signing certificate')
execFileSync(tool('zipalign'), ['-c', '-P', '16', '4', apk])
const meta = execFileSync(tool('aapt'), ['dump', 'badging', apk], { encoding: 'utf8' })
if (!meta.includes(`package: name='com.amagi.codebox' versionCode='${version.code}' versionName='${version.name}'`)) {
  throw new Error('APK package or version mismatch')
}
const out = join(root, 'release/android')
mkdirSync(out, { recursive: true })
const name = 'amagi-codebox-v' + version.name + '-android.apk'
const target = join(out, name)
copyFileSync(apk, target)
const digest = createHash('sha256').update(readFileSync(target)).digest('hex')
writeFileSync(target + '.sha256', digest + '  ' + name + '\n')
console.log('Verified APK:', target, 'versionCode:', version.code, 'SHA-256:', digest)
