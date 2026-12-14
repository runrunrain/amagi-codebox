import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseVersion } from './version.mjs'

test('preserves the package upgrade path from the first signed APK', () => {
  assert.deepEqual(parseVersion('1.0.5'), { name: '1.0.5', code: 1000005 })
  assert.deepEqual(parseVersion('v1.3.165'), { name: '1.3.165', code: 1003165 })
  assert.equal(parseVersion('v1.3.166-rc.1').name, '1.3.166-rc.1')
  const versions = ['1.0.5', '1.3.165', '1.3.166', '1.3.999', '1.4.0', '2.0.0']
  for (let i = 1; i < versions.length; i++) {
    assert.ok(parseVersion(versions[i]).code > parseVersion(versions[i-1]).code)
  }
})

test('rejects ambiguous, unsafe or overflowing tags before packaging', () => {
  for (const bad of ['v1', 'v01.3.165', 'v1.2.3/a', 'v1.2.3\nother', '1.2.3-', '0.0.0',
    '1.1000.0', '1.2.1000', '2100.0.1', 'v1.2.3$(echo bad)']) {
    assert.throws(() => parseVersion(bad))
  }
})
