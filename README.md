# KnowledgeCards

Obsidian 桌面插件：把文章提炼为普通 Markdown 卡片，在右侧网格查看关联卡片，在全局浏览页搜索、随机浏览和练习回忆。

## 安装试用

支持下限设为 Obsidian **1.8.10**，首版仅桌面端。当前真实验收环境为 macOS / Obsidian 1.8.10；Windows、Linux 尚未实机验收。

项目已生成 `dist/knowledge-cards/`。将该文件夹复制到你的仓库：

```text
你的仓库/.obsidian/plugins/knowledge-cards/
├── manifest.json
├── main.js
└── styles.css
```

重新加载 Obsidian，在“设置 → 第三方插件”启用 KnowledgeCards。插件未发布到社区商店；安装不需要本地运行 Node.js 或数据库服务。

## 使用

- 左侧 KnowledgeCards 图标打开全部卡片；右侧面板显示当前文章的卡片。
- 在文章侧栏新建卡片时默认关联该文章；弹窗支持添加多篇来源、主题子目录和 Markdown 内容。
- 默认点击卡片打开详情弹窗，也可直接打开 `.md`。在插件设置中切换默认点击行为。
- 卡片默认位于 `KnowledgeCards/`，文件名是问题，正文是答案。
- 浏览页的搜索与目录范围共同生效；随机每批最多 5 张，回忆练习每轮最多 10 张。
- 关闭侧栏后，可通过命令面板执行“KnowledgeCards: 打开文章卡片侧栏”。
- 文章重命名和移动时维护来源关系；删除文章保留卡片。失效来源可在编辑弹窗中更换。

停用插件后，卡片仍是普通笔记，可在文件列表和原生搜索中使用。插件停用期间若来源移动且 Obsidian 未更新链接，重新启用后会显示来源失效，不猜测重绑。

## 开发

已在 Node.js 22.23.2 / npm 10.9.8 验证。依赖版本由锁文件固定。

```sh
npm ci
npm run check
npm run package
```

- `npm run dev`：持续构建。
- `npm run test`：纯逻辑与文件适配测试。
- `npm run format`：统一源代码、测试和脚本格式。
- `npm run package`：构建并生成可安装目录 `dist/knowledge-cards/`。

开发入口：[AGENTS.md](AGENTS.md) → [PRD](docs/PRD.md) → [DESIGN](docs/DESIGN.md) → [TASKS](docs/TASKS.md)。

真实宿主验收结果及复现方式见 [VERIFICATION.md](docs/VERIFICATION.md)。
