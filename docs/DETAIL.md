![The 插件集 tab in the Plugins page: search box, All / On / Off / Third-party filters with counts, select-all and the batch on/off buttons](screenshots/plugin-sets.png)

The **插件集 / Plugin Sets** tab lives in **Plugins**. It never edits the profile files directly: every switch goes through the official `pluginManager.setBundleEnabled`, one plugin at a time.

### What you can do

- **Presets** — Save the current on/off state of every manageable plugin, then apply it later with one click. Presets live in the profile folder (`dsh-plugin-sets.json`) and survive restarts.
- **Batch on / off** — Tick the plugins, then press **Turn on selected** or **Turn off selected**. Plugins that already are in the target state are skipped, and each operation is applied serially so the plugin manager never sees two writes at once.
- **Undo** — After a batch, a bar offers **Undo last batch** with the exact number of plugins the last batch changed. Protected plugins are never touched by an undo either.
- **Isolate** — Turn off every enabled third-party plugin in one confirmed pass. This is the escape hatch when a plugin breaks the UI.
- **Quick filters** — All / On / Off / Third-party, plus a search box. Selection survives search changes, and a batch covers selected plugins hidden by the current filter.

### Safety

- The plugin itself (`dsh-plugin-sets`) and plugins locked by the system are never turned off.
- You can mark any plugin as **Protected** in the list; a guarded plugin is skipped by batch-off, presets and undo, but can still be turned on.
- The last batch's previous states are stored next to the presets, so the undo point survives a page reload. Starting a new batch replaces it.
- A plugin that fails, is cancelled, needs a restart or is missing from disk is reported in the result list; it never stops the remaining plugins.

### Requirements

- DSH `>= 0.3.0-rc.1` with the official plugin manager (the **Plugins** page).
- Some plugins only take effect after a DSH restart; those are marked **needs restart** in the results.
- Presets only record plugins that were installed and manageable when saved. A plugin that has since been uninstalled shows up as **skipped** when the preset is applied.
