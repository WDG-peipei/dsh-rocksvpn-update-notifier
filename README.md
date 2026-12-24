# 小火箭更新提醒（dsh-rocksvpn-update-notifier）

DeepSeek Harness 插件：监控 Windows 端小火箭（RocksVPN）客户端版本，更新后在 DSH 页面弹窗提醒。

## 行为
- 托管端（Host）每 60 秒检查 `C:\Program Files (x86)\rocksvpn\rocksvpn.exe` 的版本信息（仅在文件大小/修改时间变化时才调用 PowerShell 读取版本）。
- 首次运行把当前 `ProductVersion` 记录为基线，不弹窗。
- 版本变化时生成提醒（含新版本、旧版本、检测时间）并持久化到 `%USERPROFILE%\.dsh\rocksvpn-update-notifier.json`，直到用户确认。
- 页面端（Client）在 `shell.overlay` 渲染全局模态弹窗，显示旧版本 → 新版本与检测时间；点击“我知道了”（或按 Esc）调用确认接口并关闭。
- 接口（挂载在 DSH Web 服务，需页面同源访问）：`GET /api/rocksvpn-update/status`、`POST /api/rocksvpn-update/check`、`POST /api/rocksvpn-update/ack`（body `{ "id": "<alert.id>" }`）。插件不发起任何外部网络请求。

## 配置
可在 profile 的 `cordis.patch.yml` 里按 id 覆盖该插件的 `config`（`rocksvpn-update-notifier` 由插件的 bundle patch 插入，无需再写 `insert`）：
```yaml
- id: rocksvpn-update-notifier
  name: dsh-rocksvpn-update-notifier
  config:
    exePath: 'C:\Program Files (x86)\rocksvpn\rocksvpn.exe'
    intervalMs: 60000
```
`intervalMs` 下限为 5000。

## 状态文件
`%USERPROFILE%\.dsh\rocksvpn-update-notifier.json` 关键字段：`current`、`baselineVersion`、`previous`、`alert`、`lastChecked`、`ackedAt`。删除该文件后重启插件会重新记录基线。

## 验证方法（无需真实更新小火箭）
1. 在 DSH 中启用插件后，确认状态文件里 `available: true`、`current` 为当前版本、`alert: null`。
2. 关闭测试：停止插件 → 把状态文件里的 `baselineVersion` 改成任意旧版本（如 `2.10.0+21000`）→ 重新启用插件；下一次轮询会把当前真实版本与旧基线比较并生成 `alert`，DSH 页面应弹出“小火箭已更新”。
3. 点击弹窗中的“我知道了”，状态文件 `alert` 变为 `null` 且 `ackedAt` 更新，弹窗消失。
4. 测试完成后把状态文件恢复为干净基线（`baselineVersion`=`current`，`alert: null`）并重新启用插件。

## 卸载/禁用
- 在 DSH 的插件管理中禁用/卸载 `dsh-rocksvpn-update-notifier`；或调用 `plugin_manager remove_bundle target=dsh-rocksvpn-update-notifier`。
