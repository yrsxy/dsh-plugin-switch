![The 批量开关 tab in the Plugins page: search box, All / On / Off / Third-party filters with counts, select-all and the batch on/off buttons](screenshots/plugin-switch.png)

**批量开关 / Batch Switch** adds a tab to **Plugins**: filter by state and origin, tick the plugins you want, and turn them on or off in one batch. Save a mix as a preset and restore it later; every batch can be undone in one click.

### What you can do

- **Batch on / off** — Tick plugins, then press **Turn on** or **Turn off**. Operations run one at a time, and a failure never stops the rest; the result lists what applied, failed, or was skipped.
- **Presets** — Save the on/off state of every manageable plugin to a preset (stored in `dsh-plugin-switch.json` in the profile folder) and apply it later. One plugin can belong to several presets.
- **Undo** — Every batch, presets included, records an undo point that survives a page reload. If an undo still has failures, the point is kept so you can retry.
- **Filters** — All / On / Off / Third-party with counts, plus search. Selection survives search changes, and a batch covers selected plugins hidden by the current filter.
- **Protected list** — Mark a plugin as protected and no batch, preset or undo will turn it off; you can still turn it on by hand.
- **Isolate** — Turn off every enabled third-party plugin in one confirmed pass, for when a plugin breaks the UI.

### Safety

- Every switch goes through the official `pluginManager.setBundleEnabled`, serially; the profile files are never edited directly.
- The plugin itself (`dsh-plugin-switch`) and plugins locked by the system are never turned off.
- A plugin that fails, is cancelled, needs a restart or is missing from disk is reported item by item and never interrupts the others.
- Starting a new batch replaces the undo point; presets and the undo point live together in the profile folder.

### Requirements

- DSH `>= 0.3.0-rc.1` with the official plugin manager (the **Plugins** page).
- Some plugins only take effect after a DSH restart; those are marked **needs restart** in the results.
- Presets only record plugins that were installed and manageable when saved. A plugin that has since been uninstalled shows up as **skipped** when the preset is applied.