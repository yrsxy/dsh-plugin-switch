import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as host from '../lib/index.js'

/** Minimal Host context that records the Fetch route registered by apply(). */
function createHost(dir) {
  let route
  const ctx = {
    get(name) {
      return name === 'profileContext' ? { dir } : undefined
    },
    inject(_names, callback) {
      const scope = {
        effect(fn) { return fn() },
        connection: {
          fetch: {
            register(entry) {
              route = entry
              return () => {}
            },
          },
        },
      }
      callback(scope)
    },
  }
  host.apply(ctx)
  assert.ok(route, 'apply() must register the presets route')
  return route
}

async function call(route, method, body) {
  const request = new Request('http://local' + host.PRESETS_ROUTE, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await route.fetch(request)
  const payload = await response.json()
  return { status: response.status, payload }
}

const preset = {
  id: 'p-1', name: '绘图', note: 'n', states: { 'dsh-a': true, 'dsh-b': false }, createdAt: 1, updatedAt: 2,
}

test('GET returns an empty document before anything is saved', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plugin-sets-'))
  const route = createHost(dir)
  const { status, payload } = await call(route, 'GET')
  assert.equal(status, 200)
  assert.deepEqual(payload, { presets: [], protected: [], lastChange: null })
})

test('PUT persists presets, protected names and the undo point', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plugin-sets-'))
  const route = createHost(dir)
  const put = await call(route, 'PUT', {
    presets: [preset],
    protected: ['dsh-guard', 'dsh-guard'],
    lastChange: { label: '批量关闭', at: 1234, states: { 'dsh-a': true, 'dsh-b': false } },
  })
  assert.equal(put.status, 200)
  assert.equal(put.payload.presets.length, 1)
  assert.equal(put.payload.presets[0].name, '绘图')
  assert.deepEqual(put.payload.protected, ['dsh-guard'], 'duplicates are collapsed')
  assert.equal(put.payload.lastChange.states['dsh-a'], true)

  const raw = JSON.parse(await readFile(join(dir, 'dsh-plugin-switch.json'), 'utf8'))
  assert.equal(raw.version, 2)
  assert.deepEqual(raw.protected, ['dsh-guard'])
  assert.equal(raw.lastChange.label, '批量关闭')

  const get = await call(route, 'GET')
  assert.deepEqual(get.payload, put.payload)
  assert.ok((await stat(join(dir, 'dsh-plugin-switch.json'))).isFile())
})

test('PUT merges slices and only an explicit null clears lastChange', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plugin-sets-'))
  const route = createHost(dir)
  await call(route, 'PUT', {
    presets: [preset],
    protected: ['dsh-guard'],
    lastChange: { label: 'L', at: 1, states: { 'dsh-a': true } },
  })

  const justPresets = await call(route, 'PUT', { presets: [] })
  assert.deepEqual(justPresets.payload.presets, [])
  assert.deepEqual(justPresets.payload.protected, ['dsh-guard'], 'protected survives a presets-only write')
  assert.equal(justPresets.payload.lastChange.label, 'L')

  const cleared = await call(route, 'PUT', { lastChange: null })
  assert.equal(cleared.payload.lastChange, null)
  assert.deepEqual(cleared.payload.protected, ['dsh-guard'])
})

test('a v1 presets-only file still loads', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plugin-sets-'))
  const route = createHost(dir)
  await writeFile(join(dir, 'dsh-plugin-switch.json'), JSON.stringify({ version: 1, presets: [preset] }), 'utf8')
  const { status, payload } = await call(route, 'GET')
  assert.equal(status, 200)
  assert.equal(payload.presets.length, 1)
  assert.deepEqual(payload.protected, [])
  assert.equal(payload.lastChange, null)
})

test('PUT rejects invalid payloads without touching the stored file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plugin-sets-'))
  const route = createHost(dir)
  await call(route, 'PUT', { presets: [{ id: 'ok', name: 'Good', states: { a: true } }] })
  const before = await readFile(join(dir, 'dsh-plugin-switch.json'), 'utf8')

  const bad = [
    {},
    { presets: 'nope' },
    { presets: [{ id: 'bad id', name: 'X', states: {} }] },
    { presets: [{ id: 'a', name: '', states: {} }] },
    { presets: [{ id: 'a', name: 'A', states: { x: 'yes' } }] },
    { presets: [{ id: 'a', name: 'A', states: {} }, { id: 'a', name: 'B', states: {} }] },
    { protected: 'dsh-guard' },
    { protected: [''] },
    { protected: [42] },
    { lastChange: 'nope' },
    { lastChange: { label: '', at: 1, states: { a: true } } },
    { lastChange: { label: 'L', at: 1, states: {} } },
    { lastChange: { label: 'L', at: 1, states: { a: 1 } } },
    { lastChange: { label: 'L', states: { a: true } } },
  ]
  for (const body of bad) {
    const response = await call(route, 'PUT', body)
    assert.equal(response.status, 400, JSON.stringify(body))
    assert.ok(typeof response.payload.error === 'string' && response.payload.error.length > 0)
  }
  assert.equal(await readFile(join(dir, 'dsh-plugin-switch.json'), 'utf8'), before)
})

test('unknown methods are refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'plugin-sets-'))
  const route = createHost(dir)
  const response = await call(route, 'POST', {})
  assert.equal(response.status, 405)
})