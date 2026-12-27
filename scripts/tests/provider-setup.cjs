// ABOUTME: Runs the real setup helper against an isolated synthetic command runner.
// ABOUTME: Invalid credentials and an empty home prevent any cached Cloudflare access.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { spawnSync } = require('node:child_process')

const LOCKED_WRANGLER = JSON.parse(readFileSync(resolve('package-lock.json'), 'utf8')).packages['node_modules/wrangler'].version
const STAGED_VERSION = '0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b'

// The synthetic writer records its arguments and stdin, then reports a staged version as Wrangler does.
function writeRunner(path, captureVariable, fail) {
  writeFileSync(path, `#!/usr/bin/env node\nlet input='';process.stdin.on('data',c=>input+=c);process.stdin.on('end',()=>{require('node:fs').writeFileSync(process.env.${captureVariable},JSON.stringify({args:process.argv.slice(2),input}));console.log('synthetic-runner-secret');console.log('Success! Created version ${STAGED_VERSION} with 2 secrets created and 0 secrets deleted.');process.exit(${fail ? 1 : 0})});\n`, { mode: 0o700 })
}

// A copy of the helper in its own checkout layout, with a chosen installed Wrangler or none.
function fixtureRepo(installed) {
  const root = mkdtempSync(join(tmpdir(), 'provider-setup-repo-'))
  mkdirSync(join(root, 'scripts'))
  copyFileSync(resolve('scripts/install-publishing-secrets.sh'), join(root, 'scripts', 'install-publishing-secrets.sh'))
  writeFileSync(join(root, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/wrangler': { version: LOCKED_WRANGLER } } }))
  if (installed) {
    mkdirSync(join(root, 'node_modules', 'wrangler'), { recursive: true })
    mkdirSync(join(root, 'node_modules', '.bin'))
    writeFileSync(join(root, 'node_modules', 'wrangler', 'package.json'), JSON.stringify({ name: 'wrangler', version: installed }))
    writeRunner(join(root, 'node_modules', '.bin', 'wrangler'), 'MOCK_CAPTURE', false)
  }
  return root
}

function run(provider, input, fail = false, { root = resolve('.'), override = true, cwd, pathPrefix, extraEnv } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'provider-setup-test-'))
  const runner = join(dir, 'mock-runner')
  const capture = join(dir, 'capture.json')
  writeRunner(runner, 'MOCK_CAPTURE', fail)
  // Never inherit a real token, account, config or cached Wrangler OAuth home.
  const env = { PATH: pathPrefix ? `${pathPrefix}:${process.env.PATH}` : process.env.PATH, HOME: dir, XDG_CONFIG_HOME: dir, CLOUDFLARE_API_TOKEN: 'invalid-test-token', CLOUDFLARE_ACCOUNT_ID: 'invalid-test-account', MOCK_CAPTURE: capture, ...extraEnv }
  if (override) env.PUBLISHING_SECRET_RUNNER = runner
  const result = spawnSync('bash', [join(root, 'scripts', 'install-publishing-secrets.sh'), provider], { input, env, cwd: cwd ?? dir, encoding: 'utf8' })
  const call = existsSync(capture) ? JSON.parse(readFileSync(capture, 'utf8')) : null
  rmSync(dir, { recursive: true, force: true })
  return { ...result, call }
}
for (const [provider, keys] of [['youtube', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']], ['tiktok', ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET']], ['snapchat', ['SNAPCHAT_CLIENT_ID', 'SNAPCHAT_CLIENT_SECRET']]]) {
  test(`${provider}: stages only a complete selected pair once through versions bulk stdin`, () => {
    const result = run(provider, 'synthetic-id"\\\nsynthetic-secret $()\n')
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.call.args, ['versions', 'secret', 'bulk', '--name', 'divine-crossposter'])
    assert.ok(result.stdout.includes(STAGED_VERSION), result.stdout)
    assert.match(result.stdout, /not deployed/i)
    assert.deepEqual(JSON.parse(result.call.input), { [keys[0]]: 'synthetic-id"\\', [keys[1]]: 'synthetic-secret $()' })
    for (const value of ['synthetic-id', 'synthetic-secret', 'synthetic-runner-secret']) assert.ok(!(result.stdout + result.stderr).includes(value))
  })
}
for (const input of ['synthetic-id\n', 'synthetic-id\n\n', '\nsynthetic-secret\n']) test('incomplete pair never invokes a writer: ' + JSON.stringify(input), () => {
  const result = run('youtube', input)
  assert.notEqual(result.status, 0)
  assert.equal(result.call, null)
  assert.ok(!(result.stdout + result.stderr).includes('synthetic-id'))
})
test('unknown provider never invokes a writer', () => {
  const result = run('instagram', 'synthetic-id\nsynthetic-secret\n')
  assert.notEqual(result.status, 0)
  assert.equal(result.call, null)
})
test('bulk failure emits a safe summary without runner output', () => {
  const result = run('youtube', 'synthetic-id\nsynthetic-secret\n', true)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /installation failed/i)
  assert.ok(!(result.stdout + result.stderr).includes('synthetic-runner-secret'))
})
test('helper runs the Wrangler installed in its own checkout, not one found from the caller', () => {
  const root = fixtureRepo(LOCKED_WRANGLER)
  const parent = mkdtempSync(join(tmpdir(), 'provider-setup-parent-'))
  mkdirSync(join(parent, 'node_modules', '.bin'), { recursive: true })
  writeRunner(join(parent, 'node_modules', '.bin', 'wrangler'), 'STALE_CAPTURE', false)
  const extraEnv = { STALE_CAPTURE: join(parent, 'stale.json') }
  const result = run('youtube', 'synthetic-id\nsynthetic-secret\n', false, { root, override: false, cwd: parent, pathPrefix: join(parent, 'node_modules', '.bin'), extraEnv })
  const staleCalled = existsSync(join(parent, 'stale.json'))
  rmSync(root, { recursive: true, force: true })
  rmSync(parent, { recursive: true, force: true })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.call.args, ['versions', 'secret', 'bulk', '--name', 'divine-crossposter'])
  assert.equal(staleCalled, false)
})
for (const [label, installed] of [['missing', null], ['stale', '4.107.0']]) test(`${label} local Wrangler aborts before prompting or invoking a writer`, () => {
  const root = fixtureRepo(installed)
  const result = run('youtube', 'synthetic-id\nsynthetic-secret\n', false, { root })
  rmSync(root, { recursive: true, force: true })
  assert.notEqual(result.status, 0)
  assert.equal(result.call, null)
  assert.ok(!result.stderr.includes('Enter'), result.stderr)
  assert.match(result.stderr, new RegExp(`wrangler ${LOCKED_WRANGLER.replaceAll('.', '\\.')}`))
  assert.match(result.stderr, /npm ci/)
})
