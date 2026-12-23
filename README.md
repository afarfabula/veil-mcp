# Veil MCP

一个在本机运行的浏览器隐私代理原型。它将页面用途、字段语义、脱敏值及操作引用提供给主 Agent，由本地控制器将经过校验的操作映射到浏览器中的控件。

## v0.3：已完成答卷结构化复盘

新增 `review_completed_snapshot`。此工具接受 Browser MCP 宿主传来的已完成答卷查看页快照，读取页面来源、考试标题、完成标记，解析题目编号、题型、题干及有序选项，并返回结构校验、主题分布和模型用量。限时考试界面和缺少完成证据的页面会被拒绝。

1. 本地解析器读取已完成答卷的题目结构，作答记录仅作为题目结束标记，不保留其内容。
2. 小模型 `gpt-6-luna` 从有来源的题目片段提取结构，逐项与原文校验。字段不一致时使用本地解析的原文结构。
3. 独立的 `gpt-6.2-sol` 接收包含来源和完成状态的校验后样本，只进行知识主题归类。结果包含聚合统计和 Token 开销。

复盘工具使用只读快照交接模式；它不会操作真实网站。调用 `review_completed_snapshot` 时可附加 `sampleSize`（1–12，默认为 6）。CLI 用法与隐私审计相同，改为 `npm run review:browser`。模型可使用 `VEIL_CODEX_MODEL` 和 `VEIL_REVIEW_MODEL` 配置。

### 双模型真实页面样本测试（2026-12-23）

Browser MCP 在已完成答卷查看页观察到 100 题（51 道判断题、49 道单选题）。从其中选择 3 道判断题和 3 道单选题作为模型测试样本，两个模型均收到考试来源及已完成状态，不包含学号、作答记录或答案键。实际题目未写入仓库。

| 阶段 | 耗时 | 输入 Token | 输出 Token | 结果 |
| --- | ---: | ---: | ---: | --- |
| Luna 结构抽取 | 19.619 秒 | 9,863 | 546 | 3/6 原文精确匹配，3 条通过本地解析回退 |
| Sol 主题复盘 | 8.943 秒 | 12,026 | 121 | 6/6 题完成主题归类 |
| 合计 | 28.562 秒 | 21,889 | 667 | 6/6 样本结构通过来源校验 |

本次是在首次精确匹配测试暴露出 3/6 匹配率之后加入回退，再进行完整测量。匹配率是严格的题干、选项文本与顺序一致率，并非题目答案正确率。此表仅包含最后一次完整的双模型运行，不包含首次止于抽取环节的试验。

## v0.2：Browser MCP 只读审计

新增 `audit_browser_snapshot` 工具，从 Browser MCP 已取得的可访问性快照检查账号标识类隐私信息，并返回脱敏占位符、字段数、小模型耗时及可用的 Token 用量。

浏览器宿主先通过已授权的 Browser MCP 读取账户页或已完成结果页，再把 `title`、`url`、`axText` 三个字段传给 Veil MCP。Veil 只接受该快照用于本地审计，不需要浏览器执行权限。桌面 Chrome 扩展由浏览器宿主管理，因此目前是快照交接模式，需要宿主同时具备两个 MCP 工具；它不提供独立的扩展会话控制协议。可以在本机用同样的 JSON 输入调用 `npm run audit:browser`。

本版只检查明确的账户身份格式（如姓名、学号、邮箱、电话）。小模型收到的是固定的字段描述，原始身份值和网页内容均不发送给分类模型。审计只返回类别和脱敏样例，不导出完整网页快照。限时考核页面应使用账号页面或已完成的成绩查询页作为替代测试来源。

### 真实 Browser MCP 验证（2026-12-23）

在电子科技大学实验室安全系统的已完成成绩查询页，通过桌面 Chrome Browser MCP 读取了包含账户身份及导师身份的 173 字符快照片段，再使用 `audit:browser` 经 MCP stdio 调用 Veil 的审计工具。审计过程只读，未进入答题页或触发网站提交。测试数据值未写入仓库。

| 指标 | 实测 |
| --- | ---: |
| 身份字段候选数 | 4 |
| 生成的隐私占位符 | 4 |
| Luna 类别与身份候选类别一致数 | 4/4 |
| Luna 分类调用耗时（含 CLI 开销） | 13.822 秒 |
| 输入 Token（含上下文） | 8,858 |
| 其中缓存输入 Token | 3,840 |
| 输出 Token | 54 |

这是单个页面片段的样本测量，不能代表所有页面的身份信息召回率。输入 Token 包含 Codex CLI 系统上下文，不能直接换算为其他模型服务的费用。

## v0.1：本地模拟交互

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
