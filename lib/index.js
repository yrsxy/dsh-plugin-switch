// dsh-plugin-switch — Host（Node 侧）入口
//
// 只做一件事：把「批量开关」状态（预设、保护名单、可撤销的上次操作）持久化到
// 当前 profile 目录下的 JSON 文件，并通过一条 DSH Fetch 路由提供给浏览器端读写。
// 批量启停本身全部走官方 pluginManager Remote，不直接改 profile 的
// package.json / cordis.patch.yml。
//
// 路由：GET/PUT /api/dsh-plugin-switch/presets
// 文档：{ version: 2, presets: [...], protected: [...], lastChange: {...}|null }
// PUT 是合并语义：省略的字段保留磁盘上的现值，显式传 null 才清空 lastChange。

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const name = 'dsh-plugin-switch'

/** 只依赖连接服务（Fetch 路由注册）；按需注入，服务缺失时插件仍可加载。 */
export const inject = []

export const PRESETS_ROUTE = '/api/dsh-plugin-switch/presets'
const STORE_FILE = 'dsh-plugin-switch.json'
const STORE_VERSION = 2
const MAX_PRESETS = 100
const MAX_NAME_LENGTH = 80
const MAX_LABEL_LENGTH = 120
const MAX_NOTE_LENGTH = 400
const MAX_STATES = 500
const MAX_PROTECTED = 500
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

class BadRequestError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BadRequestError'
  }
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function profileDirectory(ctx) {
  const holder = typeof ctx.get === 'function' ? ctx.get('profileContext') : undefined
  const dir = holder?.dir ?? ctx.profileContext?.dir
  if (typeof dir !== 'string' || dir.length === 0) {
    throw new Error('Profile directory is unavailable in this Host.')
  }
  return dir
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function checkPluginName(value, where) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) {
    throw new BadRequestError(`${where} has an invalid plugin name`)
  }
  return value
}

function sanitizeStates(input, where) {
  if (!isPlainObject(input)) throw new BadRequestError(`${where} must be an object`)
  const entries = Object.entries(input)
  if (entries.length > MAX_STATES) {
    throw new BadRequestError(`${where} has more than ${MAX_STATES} plugin states`)
  }
  const states = {}
  for (const [bundleName, enabled] of entries) {
    checkPluginName(bundleName, where)
    if (typeof enabled !== 'boolean') {
      throw new BadRequestError(`${where} state for "${bundleName}" must be a boolean`)
    }
    states[bundleName] = enabled
  }
  return states
}

/**
 * Validate and normalize the presets array. Throws BadRequestError for anything
 * that does not fit the small schema.
 */
function sanitizePresets(input) {
  if (!isPlainObject(input)) throw new BadRequestError('presets payload must be an object')
  const raw = input.presets
  if (!Array.isArray(raw)) throw new BadRequestError('presets must be an array')
  if (raw.length > MAX_PRESETS) throw new BadRequestError(`at most ${MAX_PRESETS} presets are allowed`)

  const seenIds = new Set()
  const presets = raw.map((entry, index) => {
    if (!isPlainObject(entry)) throw new BadRequestError(`preset at index ${index} must be an object`)
    const id = entry.id
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      throw new BadRequestError(`preset at index ${index} has an invalid id`)
    }
    if (seenIds.has(id)) throw new BadRequestError(`duplicate preset id: ${id}`)
    seenIds.add(id)

    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
      throw new BadRequestError(`preset "${id}" needs a name of 1-${MAX_NAME_LENGTH} characters`)
    }
    const note = typeof entry.note === 'string' ? entry.note.trim().slice(0, MAX_NOTE_LENGTH) : ''
    const states = sanitizeStates(entry.states, `preset "${id}" states`)

    const now = Date.now()
    const createdAt = Number.isFinite(entry.createdAt) ? entry.createdAt : now
    const updatedAt = Number.isFinite(entry.updatedAt) ? entry.updatedAt : createdAt
    return { id, name, note, states, createdAt, updatedAt }
  })

  return presets
}

function sanitizeProtected(input) {
  if (!Array.isArray(input)) throw new BadRequestError('protected must be an array')
  if (input.length > MAX_PROTECTED) {
    throw new BadRequestError(`at most ${MAX_PROTECTED} protected plugins are allowed`)
  }
  const seen = new Set()
  const list = []
  for (const value of input) {
    checkPluginName(value, 'protected')
    if (seen.has(value)) continue
    seen.add(value)
    list.push(value)
  }
  return list
}

function sanitizeLastChange(input) {
  if (input === null || input === undefined) return null
  if (!isPlainObject(input)) throw new BadRequestError('lastChange must be an object or null')
  const label = typeof input.label === 'string' ? input.label.trim() : ''
  if (label.length === 0 || label.length > MAX_LABEL_LENGTH) {
    throw new BadRequestError(`lastChange.label needs 1-${MAX_LABEL_LENGTH} characters`)
  }
  if (!Number.isFinite(input.at)) throw new BadRequestError('lastChange.at must be a finite number')
  const states = sanitizeStates(input.states, 'lastChange.states')
  if (Object.keys(states).length === 0) throw new BadRequestError('lastChange.states must not be empty')
  return { label, at: input.at, states }
}

function emptyDocument() {
  return { version: STORE_VERSION, presets: [], protected: [], lastChange: null }
}

/** Accept both the v1 presets-only file and the v2 state document. */
function sanitizeDocument(parsed) {
  if (!isPlainObject(parsed)) throw new Error('plugin sets file must contain a JSON object')
  const presets = sanitizePresets(parsed)
  const protectedNames = parsed.protected === undefined ? [] : sanitizeProtected(parsed.protected)
  const lastChange = parsed.lastChange === undefined ? null : sanitizeLastChange(parsed.lastChange)
  return { version: STORE_VERSION, presets, protected: protectedNames, lastChange }
}

let writeChain = Promise.resolve()

function enqueueWrite(task) {
  const run = writeChain.then(task, task)
  writeChain = run.catch(() => {})
  return run
}

async function readDocumentFile(ctx) {
  const file = join(profileDirectory(ctx), STORE_FILE)
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return emptyDocument()
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(`Plugin sets file is not valid JSON: ${file}`)
  }
  return sanitizeDocument(parsed)
}

async function writeDocumentFile(ctx, document) {
  const dir = profileDirectory(ctx)
  const file = join(dir, STORE_FILE)
  await mkdir(dir, { recursive: true })
  const body = JSON.stringify(document, null, 2) + '\n'
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, body, 'utf8')
  await rename(temp, file)
}

/** Merge a validated client patch into the stored document, atomically. */
function patchDocument(ctx, body) {
  if (!isPlainObject(body)) throw new BadRequestError('request body must be an object')
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key)
  if (!has('presets') && !has('protected') && !has('lastChange')) {
    throw new BadRequestError('nothing to update: send presets, protected or lastChange')
  }
  // Validate the patch before taking the write lock so a bad payload never
  // waits for (or blocks) unrelated writes.
  const patch = {}
  if (has('presets')) patch.presets = sanitizePresets(body)
  if (has('protected')) patch.protected = sanitizeProtected(body.protected)
  if (has('lastChange')) patch.lastChange = sanitizeLastChange(body.lastChange)

  return enqueueWrite(async () => {
    const current = await readDocumentFile(ctx)
    const next = {
      version: STORE_VERSION,
      presets: patch.presets ?? current.presets,
      protected: patch.protected ?? current.protected,
      lastChange: has('lastChange') ? patch.lastChange : current.lastChange,
    }
    await writeDocumentFile(ctx, next)
    return next
  })
}

function publicDocument(document) {
  return {
    presets: document.presets,
    protected: document.protected,
    lastChange: document.lastChange,
  }
}

async function handlePresets(ctx, request) {
  try {
    if (request.method === 'GET') {
      return jsonResponse(200, publicDocument(await readDocumentFile(ctx)))
    }
    if (request.method === 'PUT') {
      let body
      try {
        body = await request.json()
      } catch {
        return jsonResponse(400, { error: 'request body must be valid JSON' })
      }
      const saved = await patchDocument(ctx, body)
      return jsonResponse(200, publicDocument(saved))
    }
    return jsonResponse(405, { error: 'method not allowed' })
  } catch (error) {
    const status = error instanceof BadRequestError ? 400 : 500
    return jsonResponse(status, { error: error instanceof Error ? error.message : String(error) })
  }
}

export function apply(ctx) {
  ctx.inject(['connection'], (scope) => {
    scope.effect(
      () => scope.connection.fetch.register({
        path: PRESETS_ROUTE,
        methods: ['GET', 'PUT'],
        requestBody: 'buffered',
        fetch: (request) => handlePresets(ctx, request),
      }),
      'plugin-sets: presets route',
    )
  })
}
