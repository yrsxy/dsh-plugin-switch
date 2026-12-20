// dsh-plugin-sets — Client（浏览器侧）入口
//
// 在「插件」页新增一个「插件集」标签页，提供：
//   1. 插件集预设：保存当前各插件启停状态，一键批量切换；
//   2. 手动批量启停：勾选若干插件后一次应用；
//   3. 撤销上次操作：批量改动前记录原状态，一键恢复；
//   4. 保护名单：加入名单的插件不会被批量关闭；
//   5. 故障隔离：逐个停用所有已启用的第三方插件（单个失败不中断）。
// 所有启停都通过官方 pluginManager Remote 的 setBundleEnabled 逐个执行；
// 预设、保护名单与撤销点通过 Host 路由 /api/dsh-plugin-sets/presets 持久化。

window.__ModuleLoader__.load({
  id: 'dsh-plugin-sets',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement
    function createSnapshotStore(snapshot) {
      const listeners = new Set()
      return {
        getSnapshot: () => snapshot,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
        set(next) { snapshot = next; listeners.forEach(fn => fn()) },
      }
    }

    const NS = 'pluginSets'
    const SELF = 'dsh-plugin-sets'
    const PRESETS_ROUTE = 'api/dsh-plugin-sets/presets'
    const FILTERS = ['all', 'on', 'off', 'third']
    const FILTER_KEY = { all: 'filterAll', on: 'filterOn', off: 'filterOff', third: 'filterThird' }

    const inject = [
      'slots',
      'locale',
      'remote',
      'remote.pluginManager',
      'remote.pluginInventory',
    ]

    // ------------------------------------------------------------------
    // 文案
    // ------------------------------------------------------------------
    const ZH = {
      count: '{label} {n}',
      details: '查看明细',
      broken: '异常',
      confirm: '确认关闭',
      confirmOff: '确认关闭 {n} 项？',
      disable: '批量关闭',
      enable: '批量开启',
      clear: '清空选择',
      selected: '已选 {n} 项',
      hiddenCount: '（含隐藏 {n} 项）',
      matches: '全选搜索结果',
      all: '全选',
      title: '插件集',
      loading: '正在读取插件列表…',
      loadError: '读取插件列表失败：{detail}',
      retry: '重试',
      refresh: '刷新',
      filterAll: '全部',
      filterOn: '已开启',
      filterOff: '已关闭',
      filterThird: '第三方',
      presetsTitle: '插件集预设',
      presetsHint: '保存所有插件的当前开关状态，不受勾选影响。',
      presetsLoading: '正在读取插件集…',
      presetsLoadError: '读取插件集失败：{detail}',
      namePlaceholder: '预设名称',
      saveCurrent: '保存当前状态',
      presetsBusy: '正在写入插件集…',
      presetStats: '已开启 {enabled}/{total} · {time}',
      apply: '应用',
      updateWithCurrent: '覆盖为当前状态',
      remove: '删除',
      deleteConfirm: '确认删除？',
      confirmDelete: '删除',
      cancel: '取消',
      presetDiff: '开启 {on} · 关闭 {off}',
      presetSame: '与当前状态一致',
      presetMissingDiff: ' · {n} 个插件已不存在',
      presetEmptyStates: '没有记录任何插件',
      manualTitle: '勾选插件，批量开启或关闭',
      searchPlaceholder: '搜索插件',
      manualEmpty: '没有匹配的插件',
      officialTag: '官方',
      thirdPartyTag: '第三方',
      enabledTag: '已开启',
      disabledTag: '已关闭',
      protect: '保护',
      protectedShort: '已保护',
      protectHint: '加入保护名单，批量关闭时跳过',
      protectedTag: '已保护：批量关闭时跳过',
      undo: '撤销',
      undoLabel: '撤销上次操作',
      undoHint: '上次操作：{label} · {time} · 可撤销 {n} 项',
      undoDone: '已撤销 {n} 项改动',
      undoIncomplete: '已还原 {n} 项，{m} 项未成功，撤销点已保留',
      noticeNothingToUndo: '没有需要撤销的改动',
      isolationTitle: '故障隔离',
      isolationHint: '关闭所有已开启的第三方插件，保留官方插件、保护名单和插件集。',
      isolationButton: '关闭第三方插件',
      isolationConfirm: '确认逐个停用这 {count} 个第三方插件？',
      isolationConfirmButton: '确认隔离',
      isolationNothing: '当前没有已启用的第三方插件',
      busyTitle: '正在应用「{label}」',
      busyProgress: '已完成 {done}/{total}',
      busyCurrent: '正在处理：{name}',
      resultTitle: '「{label}」处理完成',
      restartNotice: '有 {count} 项需要重启 DSH 后生效。',
      close: '隐藏结果',
      outcomeApplied: '已应用',
      outcomeRestart: '需重启生效',
      outcomeUnchanged: '未变化',
      outcomeSkipped: '已跳过',
      outcomeFailed: '失败',
      outcomeCancelled: '已取消',
      outcomeOverridden: '被覆盖',
      reasonMissing: '当前 profile 中找不到这个插件',
      reasonReadOnly: '由管理系统锁定，不能切换',
      reasonProtected: '在保护名单中，批量关闭时跳过',
      noticeSaved: '插件集已保存',
      noticeUpdated: '插件集已更新',
      noticeDeleted: '插件集已删除',
      noticeDuplicate: '已有同名插件集，请换一个名称',
      noticeEmptyName: '请先输入插件集名称',
      noticeSaveFailed: '保存插件集失败：{detail}',
      noticeNothingToApply: '当前状态已经与「{name}」一致',
      noticeNoIsolationTargets: '当前没有可隔离的第三方插件',
      enabledWord: '启用',
      disabledWord: '停用',
    }

    const EN = {
      count: '{label}: {n}',
      details: 'Details',
      broken: 'Error',
      confirm: 'Disable',
      confirmOff: 'Disable {n} plugins?',
      disable: 'Disable selected',
      enable: 'Enable selected',
      clear: 'Clear selection',
      selected: '{n} selected',
      hiddenCount: ' ({n} hidden)',
      matches: 'Select matches',
      all: 'Select all',
      title: 'Plugin Sets',
      loading: 'Loading plugins…',
      loadError: 'Failed to load plugins: {detail}',
      retry: 'Retry',
      refresh: 'Refresh',
      filterAll: 'All',
      filterOn: 'On',
      filterOff: 'Off',
      filterThird: 'Third-party',
      presetsTitle: 'Presets',
      presetsHint: 'Save all current plugin states, regardless of selection.',
      presetsLoading: 'Loading plugin sets…',
      presetsLoadError: 'Failed to load plugin sets: {detail}',
      namePlaceholder: 'Preset name',
      saveCurrent: 'Save current states',
      presetsBusy: 'Saving plugin sets…',
      presetStats: '{enabled}/{total} on · {time}',
      apply: 'Apply',
      updateWithCurrent: 'Overwrite with current states',
      remove: 'Delete',
      deleteConfirm: 'Confirm delete?',
      confirmDelete: 'Delete',
      cancel: 'Cancel',
      presetDiff: 'Enable {on} · Disable {off}',
      presetSame: 'Same as current state',
      presetMissingDiff: ' · {n} missing plugins',
      presetEmptyStates: 'No plugins recorded',
      manualTitle: 'Select plugins to enable or disable',
      searchPlaceholder: 'Search plugins',
      manualEmpty: 'No matching plugins',
      officialTag: 'Official',
      thirdPartyTag: 'Third-party',
      enabledTag: 'On',
      disabledTag: 'Off',
      protect: 'Protect',
      protectedShort: 'Protected',
      protectHint: 'Keep this plugin out of batch disable',
      protectedTag: 'Protected: skipped by batch disable',
      undo: 'Undo',
      undoLabel: 'Undo last change',
      undoHint: 'Last: {label} · {time} · {n} undoable',
      undoDone: 'Reverted {n} change(s)',
      undoIncomplete: 'Reverted {n}; {m} did not succeed — the undo point is kept',
      noticeNothingToUndo: 'Nothing left to undo',
      isolationTitle: 'Fault isolation',
      isolationHint: 'Disable all active third-party plugins except protected ones and Plugin Sets. Official plugins stay on their current settings.',
      isolationButton: 'Disable third-party plugins',
      isolationConfirm: 'Disable these {count} third-party plugins one by one?',
      isolationConfirmButton: 'Confirm isolation',
      isolationNothing: 'No third-party plugins are enabled',
      busyTitle: 'Applying "{label}"',
      busyProgress: '{done}/{total} done',
      busyCurrent: 'Working on: {name}',
      resultTitle: '"{label}" finished',
      restartNotice: '{count} change(s) require a DSH restart to take effect.',
      close: 'Hide results',
      outcomeApplied: 'Applied',
      outcomeRestart: 'Restart to apply',
      outcomeUnchanged: 'Unchanged',
      outcomeSkipped: 'Skipped',
      outcomeFailed: 'Failed',
      outcomeCancelled: 'Cancelled',
      outcomeOverridden: 'Overridden',
      reasonMissing: 'Not found in this profile',
      reasonReadOnly: 'Locked by the management system',
      reasonProtected: 'Protected from batch disable',
      noticeSaved: 'Plugin set saved',
      noticeUpdated: 'Plugin set updated',
      noticeDeleted: 'Plugin set deleted',
      noticeDuplicate: 'A plugin set with this name already exists',
      noticeEmptyName: 'Please enter a plugin set name first',
      noticeSaveFailed: 'Failed to save plugin sets: {detail}',
      noticeNothingToApply: 'Current state already matches "{name}"',
      noticeNoIsolationTargets: 'No third-party plugins can be isolated',
      enabledWord: 'enable',
      disabledWord: 'disable',
    }

    const OUTCOME_KEY = {
      applied: 'outcomeApplied',
      restart: 'outcomeRestart',
      unchanged: 'outcomeUnchanged',
      skipped: 'outcomeSkipped',
      failed: 'outcomeFailed',
      cancelled: 'outcomeCancelled',
      overridden: 'outcomeOverridden',
    }

    // ------------------------------------------------------------------
    // 纯函数工具
    // ------------------------------------------------------------------
    function fill(template, params) {
      let text = typeof template === 'string' ? template : ''
      if (params) {
        for (const key of Object.keys(params)) {
          text = text.split(`{${key}}`).join(String(params[key] ?? ''))
        }
      }
      return text
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function isPlainObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    function rowsRunning(bundle) {
      return Array.isArray(bundle.rows) && bundle.rows.some((row) => row && row.enabled === true)
    }

    /**
     * Which bundles this page may batch-manage: mirrors the official plugin
     * manager's visibility rule (installed / official / broken / running),
     * minus system-locked bundles and ourselves.
     */
    function isManageableBundle(bundle) {
      if (!isPlainObject(bundle)) return false
      if (typeof bundle.name !== 'string' || bundle.name.length === 0) return false
      if (bundle.name === SELF) return false
      if (bundle.readOnlyReason !== undefined) return false
      const installed = bundle.installed === true
      const official = bundle.official === true
      const enabled = bundle.enabled === true
      if (bundle.availability === 'missing' && !installed && !enabled) return false
      if (!(installed || official || bundle.error !== undefined)) return false
      if (!(bundle.listedByDefault !== false || enabled || installed || rowsRunning(bundle))) return false
      return true
    }

    function isIsolationTarget(view, protectedNames) {
      if (view.enabled !== true || view.installed !== true || view.official === true) return false
      if (view.name === SELF) return false
      if (protectedNames && protectedNames.has(view.name)) return false
      return true
    }

    function matchesFilter(view, filter) {
      if (filter === 'on') return view.enabled === true
      if (filter === 'off') return view.enabled !== true
      if (filter === 'third') return view.installed === true && view.official !== true
      return true
    }

    function matchesTerm(view, term) {
      if (!term) return true
      return [view.title, view.name, view.description]
        .some(value => typeof value === 'string' && value.toLowerCase().includes(term))
    }

    function filterBundles(bundles, { filter = 'all', term = '' } = {}) {
      return bundles.filter(view => matchesFilter(view, filter) && matchesTerm(view, term))
    }

    function countFilters(bundles) {
      return {
        all: bundles.length,
        on: bundles.filter(view => view.enabled === true).length,
        off: bundles.filter(view => view.enabled !== true).length,
        third: bundles.filter(view => view.installed === true && view.official !== true).length,
      }
    }

    function sortEnableFirst(entries) {
      return entries.slice().sort((a, b) => Number(b.desired) - Number(a.desired))
    }

    /** 勾选批量：跳过已是目标状态的插件；关闭时跳过保护名单。 */
    function planSelection(bundles, names, desired, protectedNames) {
      const entries = []
      for (const view of bundles) {
        if (!names.has(view.name) || view.enabled === desired) continue
        const entry = { name: view.name, title: view.title, desired }
        if (!desired && protectedNames.has(view.name)) entry.skipReason = 'reasonProtected'
        entries.push(entry)
      }
      return entries
    }

    /** 应用预设：缺失的插件记为跳过，关闭时跳过保护名单，先启用后停用。 */
    function planPreset(bundles, preset, protectedNames) {
      const byName = new Map(bundles.map(view => [view.name, view]))
      const entries = []
      for (const [name, rawDesired] of Object.entries(preset.states || {})) {
        const desired = rawDesired === true
        const view = byName.get(name)
        if (!view) {
          entries.push({ name, title: name, desired, skipReason: 'reasonMissing' })
          continue
        }
        if (view.enabled === desired) continue
        const entry = { name, title: view.title, desired }
        if (!desired && protectedNames.has(name)) entry.skipReason = 'reasonProtected'
        entries.push(entry)
      }
      return sortEnableFirst(entries)
    }

    /** 撤销上次操作：只处理仍存在且状态确实不同的插件。 */
    function planUndo(lastChange, bundles) {
      if (!isPlainObject(lastChange) || !isPlainObject(lastChange.states)) return []
      const byName = new Map(bundles.map(view => [view.name, view]))
      const entries = []
      for (const [name, rawDesired] of Object.entries(lastChange.states)) {
        const desired = rawDesired === true
        const view = byName.get(name)
        if (!view || view.enabled === desired) continue
        entries.push({ name, title: view.title, desired })
      }
      return sortEnableFirst(entries)
    }

    function summarizeResults(results) {
      const summary = {
        applied: 0, restart: 0, unchanged: 0, skipped: 0, cancelled: 0, overridden: 0, failed: 0,
      }
      for (const result of results) {
        if (Object.prototype.hasOwnProperty.call(summary, result.outcome)) summary[result.outcome] += 1
      }
      return summary
    }

    function formatTime(ts, lang) {
      if (!Number.isFinite(ts)) return '—'
      try {
        const locale = lang === 'zh' ? 'zh-CN' : 'en-US'
        return new Intl.DateTimeFormat(locale, {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
        }).format(new Date(ts))
      } catch {
        return new Date(ts).toLocaleString()
      }
    }

    function initialState() {
      return {
        bundles: [],
        bundlesLoaded: false,
        bundlesLoading: false,
        bundlesError: null,
        bundlesStale: false,
        presets: [],
        protected: [],
        lastChange: null,
        presetsLoaded: false,
        presetsLoading: false,
        presetsError: null,
        saving: false,
        notice: null,
        busy: false,
        progress: null,
        results: [],
        resultSummary: null,
        resultLabel: '',
        resultsOpen: false,
      }
    }

    // ------------------------------------------------------------------
    // 控制器
    // ------------------------------------------------------------------
    class Controller {
      constructor(ctx) {
        this.ctx = ctx
        this.t = ctx.locale.bind(NS)
        this.store = createSnapshotStore(initialState())
        this.disposed = false
        this.visible = false
        this.readSeq = 0
        this.presetSeq = 0
        this.invalidationTimer = null
      }

      state() {
        return this.store.getSnapshot()
      }

      patch(next) {
        if (this.disposed) return
        this.store.set({ ...this.state(), ...next })
      }

      dispose() {
        this.disposed = true
        if (this.invalidationTimer !== null) {
          clearTimeout(this.invalidationTimer)
          this.invalidationTimer = null
        }
      }

      resolveText(value, fallback = '') {
        if (value === undefined || value === null) return fallback
        if (typeof value === 'string') return value.length > 0 ? value : fallback
        try {
          const text = this.ctx.locale.resolveText(value)
          return typeof text === 'string' && text.length > 0 ? text : fallback
        } catch {
          return fallback
        }
      }

      viewOf(bundle) {
        const meta = isPlainObject(bundle.meta) ? bundle.meta : {}
        const description = typeof meta.description !== 'undefined'
          ? this.resolveText(meta.description, '')
          : typeof bundle.description === 'string' ? bundle.description : ''
        return {
          name: bundle.name,
          title: this.resolveText(meta.title, bundle.name),
          description,
          installed: bundle.installed === true,
          official: bundle.official === true,
          enabled: bundle.enabled === true,
          error: bundle.error !== undefined,
        }
      }

      protectedSet() {
        return new Set(this.state().protected)
      }

      // ---- 生命周期 ----
      activate() {
        if (this.disposed) return
        this.visible = true
        const state = this.state()
        if (!state.bundlesLoading && (!state.bundlesLoaded || state.bundlesStale)) this.loadBundles()
        if (!state.presetsLoading && !state.presetsLoaded) this.loadState()
      }

      deactivate() {
        this.visible = false
      }

      refresh() {
        if (this.state().busy || this.state().saving) return
        this.loadBundles()
        this.loadState()
      }

      scheduleInvalidation() {
        if (this.disposed || this.invalidationTimer !== null) return
        this.invalidationTimer = setTimeout(() => {
          this.invalidationTimer = null
          if (this.disposed) return
          if (this.state().busy) {
            this.scheduleInvalidation()
            return
          }
          if (this.visible) this.loadBundles()
          else this.patch({ bundlesStale: true })
        }, 250)
      }

      // ---- 读取 Plugin 清单 ----
      async loadBundles() {
        if (this.disposed) return
        const seq = ++this.readSeq
        this.patch({ bundlesLoading: true, bundlesError: null, bundlesStale: false })
        let response
        try {
          response = await this.ctx.remote.pluginManager.listBundles({})
        } catch (error) {
          if (this.disposed || seq !== this.readSeq) return
          this.patch({ bundlesLoading: false, bundlesError: messageOf(error) })
          return
        }
        if (this.disposed || seq !== this.readSeq) return
        if (!response.ok) {
          this.patch({ bundlesLoading: false, bundlesError: response.error?.message ?? 'unknown error' })
          return
        }
        const raw = Array.isArray(response.value) ? response.value : []
        const views = raw.filter(isManageableBundle).map((bundle) => this.viewOf(bundle))
        views.sort((a, b) => {
          if (a.official !== b.official) return a.official ? -1 : 1
          if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
          return a.title.localeCompare(b.title)
        })
        this.patch({ bundles: views, bundlesLoaded: true, bundlesLoading: false, bundlesError: null })
      }

      // ---- 状态持久化（预设 / 保护名单 / 撤销点） ----
      async loadState() {
        if (this.disposed) return
        const seq = ++this.presetSeq
        this.patch({ presetsLoading: true, presetsError: null })
        try {
          const url = new URL(PRESETS_ROUTE, document.baseURI).href
          const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
          const payload = await response.json().catch(() => null)
          if (!response.ok) throw new Error(payload?.error ?? `${response.status} ${response.statusText}`)
          if (this.disposed || seq !== this.presetSeq) return
          this.patch({
            presets: Array.isArray(payload?.presets) ? payload.presets : [],
            protected: Array.isArray(payload?.protected) ? payload.protected : [],
            lastChange: isPlainObject(payload?.lastChange) ? payload.lastChange : null,
            presetsLoaded: true,
            presetsLoading: false,
            presetsError: null,
          })
        } catch (error) {
          if (this.disposed || seq !== this.presetSeq) return
          this.patch({ presetsLoading: false, presetsError: messageOf(error) })
        }
      }

      async persistDocument(patch) {
        const url = new URL(PRESETS_ROUTE, document.baseURI).href
        const response = await fetch(url, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok) throw new Error(payload?.error ?? `${response.status} ${response.statusText}`)
        return payload ?? {}
      }

      /** Persist one slice and mirror the server's answer into local state. */
      async saveSlice(patch, notice) {
        const state = this.state()
        if (state.busy || state.saving) return null
        this.patch({ saving: true })
        try {
          const saved = await this.persistDocument(patch)
          if (this.disposed) return null
          this.patch({
            presets: Array.isArray(saved.presets) ? saved.presets : state.presets,
            protected: Array.isArray(saved.protected) ? saved.protected : state.protected,
            lastChange: 'lastChange' in saved
              ? (isPlainObject(saved.lastChange) ? saved.lastChange : null)
              : state.lastChange,
            presetsLoaded: true,
            saving: false,
            ...(notice ? { notice } : {}),
          })
          return saved
        } catch (error) {
          if (this.disposed) return null
          this.patch({
            saving: false,
            notice: { kind: 'error', key: 'noticeSaveFailed', params: { detail: messageOf(error) } },
          })
          return null
        }
      }

      currentStates() {
        const states = {}
        for (const view of this.state().bundles) states[view.name] = view.enabled
        return states
      }

      async saveCurrent(name) {
        const state = this.state()
        if (state.busy || state.saving) return false
        const trimmed = typeof name === 'string' ? name.trim() : ''
        if (trimmed.length === 0) {
          this.patch({ notice: { kind: 'error', key: 'noticeEmptyName' } })
          return false
        }
        if (state.presets.some((preset) => preset.name === trimmed)) {
          this.patch({ notice: { kind: 'error', key: 'noticeDuplicate' } })
          return false
        }
        if (!state.bundlesLoaded) return false
        const now = Date.now()
        const preset = {
          id: `p-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          name: trimmed,
          note: '',
          states: this.currentStates(),
          createdAt: now,
          updatedAt: now,
        }
        const saved = await this.saveSlice(
          { presets: [...state.presets, preset] },
          { kind: 'success', key: 'noticeSaved' },
        )
        return saved !== null
      }

      async updatePreset(id) {
        const state = this.state()
        if (state.busy || state.saving || !state.bundlesLoaded) return
        if (!state.presets.some((preset) => preset.id === id)) return
        const next = state.presets.map((preset) => preset.id === id
          ? { ...preset, states: this.currentStates(), updatedAt: Date.now() }
          : preset)
        await this.saveSlice({ presets: next }, { kind: 'success', key: 'noticeUpdated' })
      }

      async deletePreset(id) {
        const state = this.state()
        if (state.busy || state.saving) return
        const next = state.presets.filter((preset) => preset.id !== id)
        await this.saveSlice({ presets: next }, { kind: 'success', key: 'noticeDeleted' })
      }

      async setProtected(name, guarded) {
        const state = this.state()
        if (state.busy || state.saving) return
        const next = guarded
          ? [...new Set([...state.protected, name])]
          : state.protected.filter((value) => value !== name)
        await this.saveSlice({ protected: next })
      }

      async clearLastChange() {
        await this.saveSlice({ lastChange: null })
      }

      // ---- 批量执行 ----
      dismissResults() {
        this.patch({ resultsOpen: false })
      }

      applyPreset(id) {
        const state = this.state()
        if (state.busy || !state.bundlesLoaded) return
        const preset = state.presets.find((item) => item.id === id)
        if (!preset) return
        const entries = planPreset(state.bundles, preset, this.protectedSet())
        if (entries.length === 0) {
          this.patch({ notice: { kind: 'info', key: 'noticeNothingToApply', params: { name: preset.name } } })
          return
        }
        return this.runBatch(preset.name, entries)
      }

      applySelection(names, desired) {
        const state = this.state()
        const entries = planSelection(state.bundles, names, desired, this.protectedSet())
        if (entries.length) return this.runBatch(this.t(desired ? 'enable' : 'disable'), entries)
      }

      isolationTargets() {
        const guarded = this.protectedSet()
        return this.state().bundles.filter(view => isIsolationTarget(view, guarded))
      }

      isolate() {
        const state = this.state()
        if (state.busy || !state.bundlesLoaded) return
        const targets = this.isolationTargets()
        if (targets.length === 0) {
          this.patch({ notice: { kind: 'info', key: 'noticeNoIsolationTargets' } })
          return
        }
        const entries = targets
          .map((view) => ({ name: view.name, title: view.title, desired: false }))
          .sort((a, b) => a.title.localeCompare(b.title))
        return this.runBatch(this.t('isolationTitle'), entries)
      }

      async undoLastChange() {
        const state = this.state()
        if (state.busy || !state.bundlesLoaded) return
        const entries = planUndo(state.lastChange, state.bundles)
        if (entries.length === 0) {
          this.patch({ notice: { kind: 'info', key: 'noticeNothingToUndo' } })
          return
        }
        const reverted = entries.length
        await this.runBatch(this.t('undoLabel'), entries, { remember: false })
        if (this.disposed) return
        const summary = this.state().resultSummary
        if (summary.failed + summary.cancelled > 0) {
          // Keep the undo point: a planUndo run recomputes from live state, so retrying is safe.
          this.patch({
            notice: {
              kind: 'warn',
              key: 'undoIncomplete',
              params: { n: summary.applied + summary.restart, m: summary.failed + summary.cancelled },
            },
          })
          return
        }
        this.patch({ notice: { kind: 'success', key: 'undoDone', params: { n: reverted } } })
        await this.clearLastChange()
      }

      async runBatch(label, entries, options = {}) {
        if (this.disposed || this.state().busy || this.state().bundlesLoading || this.state().bundlesError) return
        const total = entries.length
        // 记录改动前的状态，供「撤销上次操作」使用。
        const before = new Map(this.state().bundles.map(view => [view.name, view.enabled === true]))
        const snapshot = {}
        for (const entry of entries) {
          if (entry.skipReason) continue
          if (before.has(entry.name)) snapshot[entry.name] = before.get(entry.name)
        }
        this.patch({
          busy: true,
          progress: { label, done: 0, total, current: '' },
          results: [],
          resultSummary: null,
          resultLabel: label,
          resultsOpen: false,
          notice: null,
        })
        const results = []
        for (let index = 0; index < entries.length; index++) {
          if (this.disposed) return
          const entry = entries[index]
          this.patch({ progress: { label, done: index, total, current: entry.title } })
          if (entry.skipReason) {
            results.push({ ...entry, outcome: 'skipped', detail: '' })
            this.patch({ progress: { label, done: index + 1, total, current: '' } })
            continue
          }
          let outcome = 'failed'
          let detail = ''
          try {
            const response = await this.ctx.remote.pluginManager.setBundleEnabled(entry.name, entry.desired)
            if (!response.ok) {
              detail = response.error?.message ?? ''
            } else {
              const application = response.value?.application
              if (application === 'restart-required') outcome = 'restart'
              else if (application === 'cancelled') outcome = 'cancelled'
              else if (application === 'overridden') outcome = 'overridden'
              else if (application === 'failed') outcome = 'failed'
              else if (application === 'applied') outcome = 'applied'
              if (outcome === 'failed') {
                detail = response.value?.error?.diagnostic ?? response.value?.error?.message ?? ''
              }
            }
          } catch (error) {
            outcome = 'failed'
            detail = messageOf(error)
          }
          results.push({
            name: entry.name, title: entry.title, desired: entry.desired, outcome, detail,
          })
          this.patch({ progress: { label, done: index + 1, total, current: '' } })
        }
        if (this.disposed) return
        const summary = summarizeResults(results)
        this.patch({
          busy: false,
          progress: null,
          results,
          resultSummary: summary,
          resultsOpen: true,
        })
        if (options.remember !== false && Object.keys(snapshot).length > 0) {
          await this.saveSlice({
            lastChange: { label, at: Date.now(), states: snapshot },
          })
        }
        if (this.disposed) return
        if (this.visible) this.loadBundles()
        else this.patch({ bundlesStale: true })
      }
    }

    // ------------------------------------------------------------------
    // 组件
    // ------------------------------------------------------------------
    function PluginSetsSection({ controller, useLocale, t }) {
      const { subscribe, getSnapshot } = controller.store
      const state = React.useSyncExternalStore(subscribe, getSnapshot)
      const lang = useLocale(s => s.active)
      const text = (key, params) => fill(t(key), params)
      const [query, search] = React.useState('')
      const [filter, setFilter] = React.useState('all')
      const [selection, select] = React.useState(new Set())
      const [name, rename] = React.useState('')
      const [confirm, ask] = React.useState(null)
      React.useEffect(() => {
        controller.activate()
        return () => controller.deactivate()
      }, [controller])
      const { bundles, presets, busy, progress, notice, resultSummary, lastChange } = state
      const guarded = new Set(state.protected)
      const pending = busy || state.saving || state.bundlesLoading
      const locked = pending || !state.bundlesLoaded || !!state.bundlesError
      const term = query.trim().toLowerCase()
      const rows = filterBundles(bundles, { filter, term })
      const counts = countFilters(bundles)
      const chosen = bundles.filter(v => selection.has(v.name))
      const visible = rows.filter(v => selection.has(v.name)).length
      const hidden = chosen.length - visible
      const off = chosen.filter(v => !v.enabled).length
      const onClosable = chosen.filter(v => v.enabled && !guarded.has(v.name)).length
      const all = rows.length > 0 && visible === rows.length
      const targets = bundles.filter(v => isIsolationTarget(v, guarded))
      const undoEntries = planUndo(lastChange, bundles)
      const reset = () => { select(new Set()); ask(null) }
      const button = (label, onClick, disabled = false, kind = '') =>
        h('button', { type: 'button', className: kind, onClick, disabled: pending || disabled }, label)
      const bar = (...children) => h('div', { className: 'dps_bar' }, ...children)
      const hint = value => h('span', { className: 'dps_hint' }, value)
      const error = value => h('div', { role: 'alert', className: 'dps_error' }, value)
      const toggle = (names, checked) => {
        const next = new Set(selection)
        for (const id of names) checked ? next.add(id) : next.delete(id)
        select(next); ask(null)
      }
      const execute = fn => { reset(); fn() }
      const prompt = (label, action, fn) => bar(label, button(action, () => execute(fn), locked, 'dps_danger'), button(text('cancel'), () => ask(null)))
      const offKey = JSON.stringify(chosen.filter(v => v.enabled && !guarded.has(v.name)).map(v => v.name))
      const isolateKey = 'isolate:' + JSON.stringify(targets.map(v => v.name))
      const run = desired => execute(() => controller.applySelection(new Set(chosen.map(v => v.name)), desired))
      const chips = h('div', { className: 'dps_bar dps_chips' }, FILTERS.map(key =>
        h('button', {
          key,
          type: 'button',
          className: 'dps_chip' + (filter === key ? ' dps_chip_on' : ''),
          'aria-pressed': filter === key,
          disabled: pending,
          onClick: () => { setFilter(key); ask(null) },
        }, text(FILTER_KEY[key]), h('span', { className: 'dps_chip_count' }, String(counts[key])))))
      const toolbar = bar(
        h('label', { className: 'dps_check' }, h('input', { type: 'checkbox', checked: all,
          ref: el => { if (el) el.indeterminate = visible > 0 && !all },
          disabled: locked || !rows.length, onChange: e => toggle(rows.map(v => v.name), e.target.checked) }),
          text(term || filter !== 'all' ? 'matches' : 'all')),
        hint(chosen.length ? text('selected', { n: chosen.length }) + (hidden ? text('hiddenCount', { n: hidden }) : '') : text('manualTitle')),
        chosen.length > 0 && button(text('clear'), reset, false, 'dps_plain'),
        h('span', { className: 'dps_space' }),
        confirm === offKey && onClosable > 0
          ? prompt(text('confirmOff', { n: onClosable }), text('confirm'), () => run(false))
          : bar(button(text('enable'), () => run(true), locked || off === 0, 'dps_primary'),
            button(text('disable'), () => ask(offKey), locked || onClosable === 0)))

      const undoBar = lastChange && undoEntries.length > 0 && h('div', { className: 'dps_undo' },
        hint(text('undoHint', {
          label: lastChange.label,
          time: formatTime(lastChange.at, lang),
          n: undoEntries.length,
        })),
        button(text('undo'), () => controller.undoLastChange(), locked, 'dps_plain'))

      const list = h('div', { className: 'dps_list' }, rows.map(v => {
        const isProtected = guarded.has(v.name)
        return h('div', { key: v.name, className: 'dps_row', 'data-selected': selection.has(v.name) },
          h('label', { className: 'dps_check dps_space', title: v.description },
            h('input', { type: 'checkbox', checked: selection.has(v.name), disabled: locked,
              onChange: e => toggle([v.name], e.target.checked) }),
            h('span', { className: 'dps_name' }, v.title, v.title !== v.name && h('small', null, v.name))),
          v.error && h('span', { className: 'dps_error' }, text('broken')),
          hint(text(v.official ? 'officialTag' : 'thirdPartyTag')),
          h('span', { className: v.enabled ? 'dps_on' : 'dps_hint' }, text(v.enabled ? 'enabledTag' : 'disabledTag')),
          h('button', {
            type: 'button',
            className: 'dps_plain dps_lock',
            'aria-pressed': isProtected,
            title: text(isProtected ? 'protectedTag' : 'protectHint'),
            disabled: pending,
            onClick: () => controller.setProtected(v.name, !isProtected),
          }, text(isProtected ? 'protectedShort' : 'protect')))
      }))

      const byName = new Map(bundles.map(v => [v.name, v.enabled]))
      const presetRows = presets.map(p => {
        const entries = Object.entries(p.states)
        const changes = entries.filter(([id, value]) => byName.has(id) && byName.get(id) !== value)
        const missing = entries.filter(([id]) => !byName.has(id)).length
        const add = changes.filter(([, value]) => value).length
        const off = changes.filter(([id, value]) => !value && !guarded.has(id)).length
        const applyKey = 'apply:' + JSON.stringify([p.id, changes])
        const applyPreset = () => controller.applyPreset(p.id)
        const diff = changes.length ? text('presetDiff', { on: add, off: changes.length - add }) : text('presetSame')
        return h('div', { className: 'dps_bar dps_rule', key: p.id },
          h('div', { className: 'dps_space', title: text('presetStats', { enabled: entries.filter(([, v]) => v).length,
            total: entries.length, time: formatTime(p.updatedAt, lang) }) }, p.name,
            h('small', null, diff + (missing ? text('presetMissingDiff', { n: missing }) : ''))),
          confirm === p.id ? prompt(text('deleteConfirm'), text('confirmDelete'), () => controller.deletePreset(p.id)) :
          confirm === applyKey ? prompt(text('confirmOff', { n: off }), text('apply'), applyPreset) :
            bar(button(text('apply'), () => off > 0 ? ask(applyKey) : execute(applyPreset), locked || !changes.length && !missing),
              button(text('updateWithCurrent'), () => controller.updatePreset(p.id), locked, 'dps_plain'),
              button(text('remove'), () => ask(p.id), false, 'dps_plain')))
      })
      const saved = h('details', { className: 'dps_rule', onToggle: () => ask(null) },
        h('summary', null, text('presetsTitle'), presets.length > 0 && hint(` (${presets.length})`)),
        state.presetsError ? error(text('presetsLoadError', { detail: state.presetsError })) :
        state.presetsLoading || !state.presetsLoaded ? hint(text('presetsLoading')) : h(React.Fragment, null,
          hint(text('presetsHint')),
          h('form', { className: 'dps_bar', onSubmit: async e => {
            e.preventDefault()
            if (!locked && name.trim() && await controller.saveCurrent(name)) rename('')
          } }, h('input', { type: 'text', maxLength: 80, value: name, disabled: pending,
            placeholder: text('namePlaceholder'), 'aria-label': text('namePlaceholder'), onChange: e => rename(e.target.value) }),
          h('button', { type: 'submit', disabled: locked || !name.trim() }, text(state.saving ? 'presetsBusy' : 'saveCurrent'))),
          presetRows))
      const isolation = h('details', { className: 'dps_rule', onToggle: () => ask(null) },
        h('summary', null, text('isolationTitle')),
        !targets.length ? hint(text('isolationNothing')) : confirm === isolateKey
          ? prompt(text('isolationConfirm', { count: targets.length }), text('isolationConfirmButton'), () => controller.isolate())
          : bar(hint(text('isolationHint')), button(text('isolationButton'), () => ask(isolateKey), locked, 'dps_danger')))

      const results = state.resultsOpen && resultSummary && h('div', { className: 'dps_feedback' },
        bar(h('span', { role: 'status', className: 'dps_space' }, state.resultLabel, ' · ',
          Object.entries(resultSummary).filter(([, n]) => n).map(([key, n]) => text('count', { label: text(OUTCOME_KEY[key]), n })).join(' · ')),
          button(text('close'), () => controller.dismissResults(), false, 'dps_plain')),
        resultSummary.restart > 0 && text('restartNotice', { count: resultSummary.restart }),
        h('details', { key: state.resultLabel, open: resultSummary.failed > 0 || undefined },
          h('summary', null, text('details')),
          h('div', { className: 'dps_list' }, state.results.map(r => h('div', { key: r.name, className: 'dps_bar' },
            r.title, text(r.desired ? 'enabledWord' : 'disabledWord'), text(OUTCOME_KEY[r.outcome]),
            r.skipReason ? text(r.skipReason) : r.detail && error(r.detail))))))
      return h('div', { className: 'dps_page' },
        bar(h('input', { type: 'search', value: query, placeholder: text('searchPlaceholder'), 'aria-label': text('searchPlaceholder'),
          onChange: e => { search(e.target.value); ask(null) } }), button(text('refresh'), () => controller.refresh())),
        state.bundlesError && error(text('loadError', { detail: state.bundlesError })),
        chips,
        progress ? h('div', { role: 'status' }, progress.label, ' · ', text('busyProgress', progress), ' ', progress.current,
          h('progress', { max: progress.total, value: progress.done })) : toolbar,
        undoBar,
        results,
        !state.bundlesLoaded ? state.bundlesLoading && hint(text('loading')) : rows.length ? list : hint(text('manualEmpty')),
        notice && h('div', { role: 'status', className: notice.kind === 'error' ? 'dps_error' : 'dps_hint' }, text(notice.key, notice.params)),
        saved, isolation)
    }

    const CSS = `
.dps_page {display:grid;grid-template-columns:minmax(0,1fr);gap:12px;font-size:13px;line-height:1.5;padding:16px 0 28px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dps_bar,.dps_row,.dps_check {display:flex;align-items:center;gap:10px}
.dps_bar {flex-wrap:wrap}
.dps_space {flex:1;min-width:0}
.dps_page small,.dps_hint,.dps_plain {color:var(--dsw-alias-label-secondary);font-size:12px}
.dps_page small {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dps_page :is(button,input:not([type=checkbox])) {border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm);background:transparent;color:inherit;font:inherit;padding:0 11px;min-height:32px;cursor:pointer}
.dps_page input:not([type=checkbox]) {flex:1;min-width:96px;cursor:text}
.dps_page input[type=checkbox],.dps_page progress {accent-color:var(--dsw-alias-brand-primary)}
.dps_page progress {display:block;width:100%}
.dps_page input[type=checkbox] {flex:none;width:15px;height:15px;margin:0;cursor:pointer}
.dps_page button.dps_plain {padding:0 4px;border-color:transparent;color:var(--dsw-alias-label-secondary)}
.dps_page button:disabled {opacity:.45;cursor:not-allowed}
.dps_page button:enabled:hover,.dps_row:hover {background:var(--dsw-alias-interactive-bg-hover)}
.dps_page button.dps_primary {background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
.dps_page button.dps_primary:enabled:hover {background:var(--dsw-alias-button-primary-hover)}
.dps_page button.dps_danger,.dps_error {color:var(--dsw-alias-state-error-primary)}
.dps_chips {gap:6px}
.dps_page button.dps_chip {min-height:28px;padding:0 10px;border-radius:999px}
.dps_page button.dps_chip_on {background:var(--dsw-alias-interactive-bg-active);border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}
.dps_chip_count {color:var(--dsw-alias-label-secondary);margin-left:4px;font-size:12px}
.dps_on {color:var(--dsw-alias-state-success-primary);font-size:12px}
.dps_list {max-height:min(52vh,540px);overflow:auto;overscroll-behavior:contain}
.dps_row,.dps_rule {border-top:1px solid var(--dsw-alias-border-l1)}
.dps_row {padding:10px 6px 10px 0;min-height:28px}
.dps_row[data-selected=true] {background:var(--dsw-alias-interactive-bg-active)}
.dps_row,.dps_check,.dps_page summary {cursor:pointer}
.dps_row .dps_check {cursor:pointer;flex:1;min-width:0}
.dps_name {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dps_page button.dps_lock[aria-pressed=true] {color:var(--dsw-alias-brand-primary)}
.dps_undo {display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1)}
.dps_undo .dps_space {flex:1}
.dps_page summary {padding:8px 0;font-weight:550;list-style:revert}
.dps_rule .dps_bar,.dps_feedback {padding:8px 0}
.dps_rule .dps_bar .dps_bar {padding:0}
.dps_feedback {background:var(--dsw-alias-bg-layer-1);padding:8px 12px;border-radius:var(--dsw-radius-sm)}
.dps_feedback .dps_list {max-height:140px}
.dps_page :focus-visible {outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
`
    function installStyles() {
      const el = document.createElement('style')
      el.textContent = CSS
      document.head.appendChild(el)
      return () => el.remove()
    }

    // ------------------------------------------------------------------
    // 插件入口
    // ------------------------------------------------------------------
    function apply(ctx) {
      ctx.effect(() => installStyles(), 'plugin-sets: styles')
      ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'plugin-sets: dictionaries')

      const controller = new Controller(ctx)

      ctx.effect(() => () => controller.dispose(), 'plugin-sets: controller teardown')

      // 官方插件管理器变更或连接重置时刷新列表；事件存在时才订阅。
      const invalidate = () => controller.scheduleInvalidation()
      try {
        if (ctx.remote && typeof ctx.remote.$on === 'function') {
          ctx.effect(() => ctx.remote.$on('plugin-manager/changed', invalidate), 'plugin-sets: manager event')
        }
      } catch {
        // 事件不可用时不影响手动刷新
      }
      try {
        if (typeof ctx.on === 'function') {
          ctx.on('connection/reset', invalidate)
        }
      } catch {
        // 事件不可用时不影响手动刷新
      }

      ctx.slots.inject('plugins.tab', () => ctx.slots.register(
        {
          name: 'plugins.tab',
          id: SELF,
          order: 40,
          label: () => ctx.locale.bind(NS)('title'),
          locale: NS,
          inject: () => ({
            controller,
            hooks: {
              locale: ctx.locale,
            },
          }),
        },
        PluginSetsSection,
      ))
    }

    exports.apply = apply
    exports.inject = inject
    exports.NS = NS
    // 供单元测试直接验证纯逻辑（浏览器端不会读取这个字段）。
    exports.__test = {
      FILTERS,
      SELF,
      Controller,
      initialState,
      dictionaries: { zh: ZH, en: EN },
      isManageableBundle,
      isIsolationTarget,
      matchesFilter,
      matchesTerm,
      filterBundles,
      countFilters,
      planSelection,
      planPreset,
      planUndo,
      summarizeResults,
    }
    return module.exports
  },
})
