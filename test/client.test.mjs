import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

/**
 * Load the browser bundle the way __ModuleLoader__.load would, with a React
 * stub. Running it in this realm keeps `document`/`fetch` overridable per test.
 */
function loadClient() {
  let definition
  const windowStub = { __ModuleLoader__: { load: (entry) => { definition = entry } } }
  // eslint-disable-next-line no-new-func
  new Function('window', source)(windowStub)
  assert.equal(definition?.id, 'dsh-plugin-switch')
  const react = {
    createElement: () => null,
    Fragment: {},
    useState: () => [undefined, () => {}],
    useEffect: () => {},
    useSyncExternalStore: () => undefined,
  }
  return definition.factory(() => react)
}

const client = loadClient()
const T = client.__test

function bundle(name, overrides = {}) {
  return {
    name,
    meta: { title: name.toUpperCase() },
    installed: true,
    official: false,
    enabled: false,
    ...overrides,
  }
}

function view(name, overrides = {}) {
  return {
    name,
    title: name.toUpperCase(),
    description: '',
    installed: true,
    official: false,
    enabled: false,
    error: false,
    ...overrides,
  }
}

function usedKeys(text) {
  const keys = new Set()
  for (const match of text.matchAll(/(?:text|this\.t)\(\s*'([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1])
  for (const match of text.matchAll(/(?:skipReason|reasonKey):\s*'([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1])
  for (const match of text.matchAll(/\bkey:\s*'([A-Za-z][A-Za-z0-9]*)'/g)) keys.add(match[1])
  for (const match of text.matchAll(/'(outcome[A-Z][A-Za-z]+)'/g)) keys.add(match[1])
  return keys
}

test('both dictionaries declare the same keys and cover the code', () => {
  const zh = Object.keys(T.dictionaries.zh).sort()
  const en = Object.keys(T.dictionaries.en).sort()
  assert.deepEqual(zh, en)
  const declared = new Set(zh)
  for (const key of usedKeys(source)) {
    assert.ok(declared.has(key), `missing translation: ${key}`)
  }
})

test('the page only offers bundles the plugin manager may toggle', () => {
  assert.equal(T.isManageableBundle(bundle('dsh-plugin-switch')), false, 'never list ourselves')
  assert.equal(T.isManageableBundle(bundle('a', { readOnlyReason: 'core' })), false)
  assert.equal(T.isManageableBundle(bundle('a', { availability: 'missing', installed: false })), false)
  assert.equal(T.isManageableBundle(bundle('a', { installed: false, official: false })), false)
  assert.equal(T.isManageableBundle(bundle('a')), true)
  assert.equal(T.isManageableBundle(bundle('a', { official: true, installed: false })), true)
  assert.equal(T.isManageableBundle(bundle('a', { installed: false, error: { message: 'x' } })), true)
  assert.equal(T.isManageableBundle(bundle('a', { listedByDefault: false })),
    true, 'hidden but installed bundles can still be toggled')
  assert.equal(T.isManageableBundle(null), false)
})

test('isolation targets third-party plugins only, and honours the guard list', () => {
  assert.equal(T.isIsolationTarget(view('a', { enabled: true })), true)
  assert.equal(T.isIsolationTarget(view('a', { enabled: false })), false)
  assert.equal(T.isIsolationTarget(view('a', { enabled: true, official: true })), false)
  assert.equal(T.isIsolationTarget(view('dsh-plugin-switch', { enabled: true })), false)
  assert.equal(T.isIsolationTarget(view('a', { enabled: true }), new Set(['a'])), false)
})

test('quick filters and search narrow the list', () => {
  const rows = [
    view('a', { enabled: true, title: 'Alpha' }),
    view('b', { enabled: false, title: 'Beta', description: '图表工具' }),
    view('c', { enabled: true, official: true, installed: false, title: 'Gamma' }),
  ]
  assert.deepEqual(T.countFilters(rows), { all: 3, on: 2, off: 1, third: 2 })
  assert.deepEqual(T.filterBundles(rows, { filter: 'on' }).map(v => v.name), ['a', 'c'])
  assert.deepEqual(T.filterBundles(rows, { filter: 'off' }).map(v => v.name), ['b'])
  assert.deepEqual(T.filterBundles(rows, { filter: 'third' }).map(v => v.name), ['a', 'b'])
  assert.deepEqual(T.filterBundles(rows, { filter: 'all', term: '图表' }).map(v => v.name), ['b'])
  assert.deepEqual(T.filterBundles(rows, { filter: 'all', term: 'beta' }).map(v => v.name), ['b'])
  assert.deepEqual(T.filterBundles(rows, { filter: 'third', term: 'gamma' }).map(v => v.name), [])
})

test('selection planning skips no-ops and guarded plugins on disable only', () => {
  const rows = [view('a', { enabled: true }), view('b', { enabled: false }), view('p', { enabled: true })]
  const guarded = new Set(['p'])
  const off = T.planSelection(rows, new Set(['a', 'b', 'p']), false, guarded)
  assert.deepEqual(off.map(e => [e.name, e.skipReason]), [['a', undefined], ['p', 'reasonProtected']])
  const on = T.planSelection(rows, new Set(['a', 'b', 'p']), true, guarded)
  assert.deepEqual(on.map(e => [e.name, e.skipReason]), [['b', undefined]], 'guarded plugins may still be enabled')
})

test('preset planning marks missing plugins, guards disables and enables first', () => {
  const rows = [view('a', { enabled: false }), view('b', { enabled: true }), view('p', { enabled: true })]
  const entries = T.planPreset(rows, {
    states: { a: true, b: false, p: false, gone: true },
  }, new Set(['p']))
  assert.deepEqual(entries.map(e => [e.name, e.desired, e.skipReason]), [
    ['a', true, undefined],
    ['gone', true, 'reasonMissing'],
    ['b', false, undefined],
    ['p', false, 'reasonProtected'],
  ])
})

test('undo planning only touches plugins that really differ', () => {
  const rows = [view('a', { enabled: true }), view('b', { enabled: true }), view('c', { enabled: false })]
  const entries = T.planUndo({ label: 'x', at: 1, states: { a: false, b: true, gone: false, c: true } }, rows)
  assert.deepEqual(entries.map(e => [e.name, e.desired]), [['c', true], ['a', false]])
  assert.deepEqual(T.planUndo(null, rows), [])
})

test('result summary counts every outcome', () => {
  const summary = T.summarizeResults([
    { outcome: 'applied' }, { outcome: 'applied' }, { outcome: 'restart' },
    { outcome: 'skipped' }, { outcome: 'failed' }, { outcome: 'cancelled' },
  ])
  assert.deepEqual(summary, {
    applied: 2, restart: 1, unchanged: 0, skipped: 1, cancelled: 1, overridden: 0, failed: 1,
  })
})

/** Run a controller against an in-memory Remote + Host document. */
function harness({ bundles, setBundleEnabled }) {
  const document = { presets: [], protected: [], lastChange: null }
  const calls = []
  const ctx = {
    locale: {
      bind: () => (key) => key,
      register: () => () => {},
      resolveText: (value) => String(value),
    },
    remote: {
      pluginManager: {
        async listBundles() { return { ok: true, value: bundles } },
        async setBundleEnabled(name, enabled) {
          calls.push([name, enabled])
          return setBundleEnabled(name, enabled)
        },
      },
      $on: () => () => {},
    },
    slots: { inject: () => () => {}, register: () => () => {} },
    effect: () => {},
    on: () => {},
    get: () => undefined,
  }
  const realFetch = globalThis.fetch
  const realDocument = globalThis.document
  globalThis.document = { baseURI: 'http://test/' }
  globalThis.fetch = async (url, init) => {
    if (!init || init.method !== 'PUT') return { ok: true, status: 200, json: async () => ({ ...document }) }
    Object.assign(document, JSON.parse(init.body))
    return { ok: true, status: 200, json: async () => ({ ...document }) }
  }
  const controller = new T.Controller(ctx)
  const restore = () => {
    globalThis.fetch = realFetch
    globalThis.document = realDocument
    controller.dispose()
  }
  return { controller, calls, document, restore }
}

test('batch disable runs one call at a time, skips guarded plugins and records undo', async () => {
  const env = harness({
    bundles: [bundle('a', { enabled: true }), bundle('p', { enabled: true }), bundle('b')],
    setBundleEnabled: () => ({ ok: true, value: { application: 'applied' } }),
  })
  try {
    env.controller.patch({
      bundles: [view('a', { enabled: true }), view('p', { enabled: true }), view('b', { enabled: false })],
      bundlesLoaded: true,
      protected: ['p'],
    })
    await env.controller.applySelection(new Set(['a', 'p', 'b']), false)
    assert.deepEqual(env.calls, [['a', false]])
    const state = env.controller.state()
    assert.equal(state.results.length, 2)
    assert.equal(state.results[1].outcome, 'skipped')
    assert.equal(state.results[1].skipReason, 'reasonProtected')
    assert.deepEqual(env.document.lastChange.states, { a: true })
    assert.equal(state.lastChange.label, 'disable')
  } finally {
    env.restore()
  }
})

test('a failing plugin does not stop the rest of the batch', async () => {
  const env = harness({
    bundles: [bundle('a', { enabled: true }), bundle('b', { enabled: true })],
    setBundleEnabled: (name) => name === 'a'
      ? { ok: false, error: { message: 'boom' } }
      : { ok: true, value: { application: 'restart-required' } },
  })
  try {
    env.controller.patch({
      bundles: [view('a', { enabled: true }), view('b', { enabled: true })],
      bundlesLoaded: true,
    })
    await env.controller.applySelection(new Set(['a', 'b']), false)
    assert.deepEqual(env.calls, [['a', false], ['b', false]])
    const state = env.controller.state()
    assert.deepEqual(state.results.map(r => r.outcome), ['failed', 'restart'])
    assert.equal(state.resultSummary.failed, 1)
    assert.equal(state.resultSummary.restart, 1)
  } finally {
    env.restore()
  }
})

test('undo restores the previous states and clears the undo point', async () => {
  const env = harness({
    bundles: [bundle('a', { enabled: true })],
    setBundleEnabled: () => ({ ok: true, value: { application: 'applied' } }),
  })
  try {
    env.controller.patch({
      bundles: [view('a', { enabled: false })],
      bundlesLoaded: true,
      lastChange: { label: '批量关闭', at: 1, states: { a: true } },
    })
    await env.controller.undoLastChange()
    assert.deepEqual(env.calls, [['a', true]])
    assert.equal(env.document.lastChange, null)
    assert.equal(env.controller.state().lastChange, null)
    assert.equal(env.controller.state().notice.key, 'undoDone')
  } finally {
    env.restore()
  }
})

test('source keeps self protection, official batch API and the new safety rails', () => {
  assert.match(source, /const SELF = 'dsh-plugin-switch'/)
  assert.match(source, /setBundleEnabled\(entry\.name, entry\.desired\)/)
  assert.match(source, /plugins\.tab/)
  assert.match(source, /isIsolationTarget/)
  assert.match(source, /reasonProtected/)
  assert.match(source, /lastChange/)
})

test('a failed undo keeps the undo point so it can be retried', async () => {
  const env = harness({
    bundles: [bundle('a', { enabled: false })],
    setBundleEnabled: () => ({ ok: false, error: { message: 'nope' } }),
  })
  try {
    const lastChange = { label: '批量关闭', at: 1, states: { a: true } }
    env.controller.patch({ bundles: [view('a', { enabled: false })], bundlesLoaded: true, lastChange })
    await env.controller.undoLastChange()
    assert.deepEqual(env.calls, [['a', true]])
    assert.deepEqual(env.controller.state().lastChange, lastChange)
    assert.equal(env.controller.state().notice.key, 'undoIncomplete')
  } finally {
    env.restore()
  }
})
