# 首版验证记录

日期：2026-12-10。仅在独立 `.test-vault` 中测试，没有将插件安装到用户现有笔记仓库。

## 环境与边界

- macOS，Obsidian 1.8.10，独立配置目录 `/tmp/knowledgecards-obsidian-profile`。
- Node.js 22.23.2、npm 10.9.8；精确工具版本见 `package-lock.json`。
- 默认主题深浅模式、Minimal **7.7.18** 深浅模式；该主题最低宿主版本为 1.6.1。未使用要求更高宿主版本的最新版 Minimal。
- Windows、Linux 和其他 Obsidian 版本没有实机验收；移动端不在首版范围。

## 自动验证与真实宿主证据

| 检查 | 结果 | 对应验收 |
| --- | --- | --- |
| 严格类型检查、格式检查、构建 | 通过 | 工程门槛 |
| 模型、仓储、查询、来源队列、复习状态测试 | 19 项通过 | AC-01／02／03／06／07／08／10 的逻辑与错误边界 |
| `scripts/lifecycle-host.mjs` | 加载／卸载／重载后入口数量为 1／0／1 | 生命周期 |
| `scripts/data-host.mjs` | 原生自动更新链接开、关两组：文章改名、跨目录移动、父目录改名及跨目录移动均通过；正文、自定义属性及其他来源保留；偏好与重建通过 | AC-02／08／10 |
| `scripts/ui-host.mjs` | 真实控件创建、多来源选择、详情渲染、编辑、搜索及目录筛选、原生打开、侧栏上下文通过；无页面脚本错误 | AC-02／03／04／05 |
| `scripts/acceptance-host.mjs` | 随机 5 张，10 张完整练习与新轮重置，空范围，草稿保护，删除保留来源，点击打开文件；两种视图 220／300／480px 对应 1／2／3 列且无溢出 | AC-05／06／07 |
| 同一综合脚本的主题切换 | 4 组主题颜色随宿主变化；网格及详情截图已目视检查 | AC-09 |
| 同一综合脚本的停用验证 | 停用后原生搜索找到本轮剩余 11 张卡片，文件正文仍可读 | AC-01 |
| `scripts/edge-host.mjs` | 重名／写入失败时草稿保留，重试保存，外部编辑冲突保护，损坏 YAML 可见，卸载关闭选择器和编辑器 | AC-02／10 |
| `scripts/recovery-host.mjs` | 非 Markdown 上下文保持；原生卡片改名／移动后集合正确；停用期间来源移动后保留失效链接；首次启用打开侧栏 | AC-04／08／10 |

JSON 结果与截图位于 `artifacts/`，为本机验收产物，不纳入 Git。版本库保留本记录与可复现脚本。逻辑测试不替代上表的真实宿主验证。

关键截图：`default-light.png`、`default-dark.png`、`minimal-light.png`、`minimal-dark.png` 及对应 `*-detail.png`。主题颜色计算示例：默认浅色卡片背景 `rgb(246, 246, 246)`、深色 `rgb(38, 38, 38)`；Minimal 浅色 `rgb(245, 245, 245)`、深色 `rgb(33, 33, 33)`。

## 本地复现宿主验收

这些脚本操作测试数据，只接受项目下 `.test-vault` 的宿主实例；不能连接个人笔记仓库。脚本中的宿主内部接口仅用于验收，生产插件使用公开 API。

```sh
npm run test:host:prepare
/Applications/Obsidian.app/Contents/MacOS/Obsidian \
  --user-data-dir=/tmp/knowledgecards-obsidian-profile \
  --remote-debugging-port=9227
```

在另一个终端按需要运行对应脚本：

```sh
NO_PROXY=127.0.0.1,localhost node scripts/lifecycle-host.mjs
NO_PROXY=127.0.0.1,localhost node scripts/data-host.mjs
NO_PROXY=127.0.0.1,localhost node scripts/ui-host.mjs
NO_PROXY=127.0.0.1,localhost node scripts/acceptance-host.mjs
NO_PROXY=127.0.0.1,localhost node scripts/edge-host.mjs
NO_PROXY=127.0.0.1,localhost node scripts/recovery-host.mjs
```

先运行生命周期脚本，会在独立测试仓库启用社区插件。综合主题脚本要求测试仓库 `.obsidian/themes/Minimal/` 已安装 Minimal 7.7.18 的 `manifest.json` 和 `theme.css`；可从 [该版本官方源文件](https://github.com/kepano/obsidian-minimal/tree/7.7.18)取得。其余脚本不依赖社区主题。

本轮遇到并解决的验收问题：

- 新测试仓库默认限制模式导致插件未加载，启用测试仓库社区插件后完成生命周期验证。
- 宿主在视图基类构造时读取类型，改用原型 getter 保证侧栏与全局页类型稳定。
- 关闭原生自动更新时宿主会询问是否更新链接；数据脚本选择 Do not update，检验插件自身维护能力。
- 原生搜索异步返回结果，综合脚本等待完整匹配数，不再在首条出现时提前计数。
