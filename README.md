# 批量开关 · dsh-plugin-switch

勾选多个插件批量开启或关闭，常用组合存成预设一键切换，还能撤销上一次操作。某个第三方插件把界面搞坏时，用「故障隔离」安全地停掉它们。

所有开关都调用官方 `pluginManager.setBundleEnabled`，不直接改 profile 文件。

![插件页里的「批量开关」标签：搜索、快速筛选计数、全选与批量开关](docs/screenshots/plugin-switch.png)

## 功能

- **预设**：保存当前可管理插件的开关状态（`dsh-plugin-switch.json`，存在 profile 目录），之后一键切换回来。
- **批量启停**：勾选插件后批量开启/关闭。已符合目标状态的会被跳过，操作严格串行。
- **撤销上一次**：批量结束后可一键还原这次改动的插件；撤销点会保存，刷新页面仍然可用。
- **保护名单**：给任意插件点「保护」，此后的批量关闭、预设应用和撤销都会跳过它（仍可手动开启）。
- **故障隔离**：确认后一次性停用全部已启用的第三方插件。
- **快速筛选**：全部 / 已开启 / 已关闭 / 第三方 + 搜索。切换搜索保留已选项。
- **自动刷新**：监听 `plugin-manager/changed` 与 `connection/reset`，其它界面或 CLI 改动后自动重读列表。

## 使用

1. 打开 DSH 的「插件」页，切到「批量开关」标签。
2. 勾选插件，或直接全选搜索结果；切换搜索词不会丢掉已选项。
3. 点「批量开启」或「批量关闭」，关闭前会确认数量。
4. 批量结束后顶部出现「撤销上一次」，点它即可还原这次改动。
5. 「预设」区可保存/应用预设；「故障隔离」可一键停用第三方插件。

需要重启才生效的插件会在结果里标注「需重启生效」，并提示重启 DSH。

## 安装

在 DSH 里用 `plugin_manager` 安装（可装本地目录，也可装 npm 包）：

```
plugin_manager action=install_bundle target=<插件的绝对路径或包名>
plugin_manager action=set_bundle target=dsh-plugin-switch enabled=true
```

安装后「插件」页会出现「批量开关」标签页。

## 结构

- `lib/index.js` — Host 入口：注册 `/api/dsh-plugin-switch/presets`（GET/PUT），读写 profile 目录下的 `dsh-plugin-switch.json`。
- `lib/client.js` — Client 入口：向 `plugins.tab` 注册「批量开关」标签页与控制器。
- `locale/{en,zh}.json` — 插件名称、简介与详情页入口。
- `docs/DETAIL*.md` — 市场详情页正文。
- `cordis.patch.yml` — bundle patch。
- `test/` — Host 路由测试 + 客户端纯函数与批量流程测试（`node --test`）。

## 数据格式

`dsh-plugin-switch.json`（version 2）：

```json
{
  "version": 2,
  "presets": [{ "id": "p-…", "name": "写作模式", "note": "", "states": { "dsh-a": true } }],
  "protected": ["dsh-b"],
  "lastChange": { "label": "批量关闭", "at": 1730000000000, "states": { "dsh-a": true } }
}
```

v1（只有 `presets`）的文件会被自动兼容读取。

## 限制

- 预设只记录保存时已安装且可管理的插件；之后卸载的插件在套用预设时显示「已跳过」，新装插件不会被旧预设强制开关。
- 撤销点只保留最近一次批量操作。
- 受系统锁定、不可编辑的插件不会出现在列表里。

## License

MIT
