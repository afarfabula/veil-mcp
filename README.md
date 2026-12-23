# Veil MCP

一个在本机运行的浏览器隐私代理原型。它将页面用途、字段语义、脱敏值及操作引用提供给主 Agent，由本地控制器将经过校验的操作映射到浏览器中的控件。

## v0.1

- 通过 Codex CLI 调用 `gpt-6-luna` 分类字段隐私类别。低成本模型只收到固定模拟表单的字段名称、类型和 ID，不收到实际值，也不会接触浏览器。
- 校验分类结果的结构及字段 ID。模型失败时隐藏字段值并禁止编辑。
- 保留页面用途、操作后果及字段标签。真实值保存在本机浏览器内。
- Playwright 操作独立的 Chrome 窗口，MCP 客户端可以使用 `open_demo`、`observe`、`act`、`close_demo`。
- 每个操作使用当前快照引用。快照过期、非法操作、字段状态变化都会导致拒绝。

第一版的操作范围是内置的合成工单，保存按钮仅更新该页面的本地状态。它没有外部站点导航、任意 JavaScript 执行、真实网站数据写入或自动提交功能。生产环境的接入需要另外设计站点授权、数据使用规则和操作权限。

## 运行

需要 Node.js、Chrome 以及已经登录的 Codex CLI。

```powershell
npm ci
npm run build
npm test
npm run test:model
```

`npm test` 使用注入式测试分类器，在无头 Chrome 中执行真实浏览器操作。`npm run test:model` 消耗一次 Luna 分类调用，通过 MCP stdio 完成全流程测试，使用合成数据。

启动 MCP 服务器：

```powershell
node dist/src/server.js
```

MCP 客户端配置示例（将路径替换为实际仓库路径）：

```json
{
  "mcpServers": {
    "veil-mcp": {
      "command": "node",
      "args": ["C:/path/to/veil-mcp/dist/src/server.js"]
    }
  }
}
```

默认使用 Chrome 有界面窗口，`VEIL_HEADLESS=1` 启用无头模式。默认分类模型为 `gpt-6-luna`，可通过 `VEIL_CODEX_MODEL` 修改。Windows 如无法自动定位 Codex 可执行文件，设置 `VEIL_CODEX_EXECUTABLE` 为 `codex.exe` 的完整路径。

## 设计

```
Synthetic DOM -> Field descriptor -> Luna classifier -> Validated privacy labels
      |                                                    |
      +-> Local values / element registry -----------------+-> Sanitized MCP observation
                                                               |
Main Agent -> snapshot-scoped action -> Policy check -> Chrome control
```

小模型只做分类建议。映射、隐私保护约束、页面来源、操作权限和快照校验由代码控制器确定。
