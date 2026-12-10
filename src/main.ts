import {
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
} from "obsidian";
import { movedPath, within } from "./model";
import { ObsidianFiles, hostYaml } from "./obsidian-files";
import { CardRepository, Preferences, preferences } from "./repository";
import { CardService } from "./service";
import {
  ARTICLE_VIEW,
  BROWSER_VIEW,
  ArticleCardsView,
  CardEditor,
  CardsView,
} from "./ui";

export default class KnowledgeCardsPlugin extends Plugin {
  files!: ObsidianFiles;
  repository!: CardRepository;
  service!: CardService;
  preferences!: Preferences;
  currentArticle: string | null = null;
  readonly modals = new Set<Modal>();
  private alive = false;
  private contextVersion = 0;

  async onload(): Promise<void> {
    this.alive = true;
    this.preferences = preferences(await this.loadData());
    this.files = new ObsidianFiles(this.app);
    this.repository = new CardRepository(this.files, hostYaml);
    this.service = new CardService(this.repository);
    this.registerView(BROWSER_VIEW, (leaf) => new CardsView(leaf, this));
    this.registerView(ARTICLE_VIEW, (leaf) => new ArticleCardsView(leaf, this));
    this.addRibbonIcon("layers", "KnowledgeCards", () => {
      void this.openView(false).catch((error) => this.report(error));
    });
    this.addCommand({
      id: "open-browser",
      name: "打开知识卡片浏览页",
      callback: () => {
        void this.openView(false).catch((error) => this.report(error));
      },
    });
    this.addCommand({
      id: "open-article-cards",
      name: "打开文章卡片侧栏",
      callback: () => {
        void this.openView(true).catch((error) => this.report(error));
      },
    });
    this.addCommand({
      id: "create-card",
      name: "新建知识卡片",
      callback: () => {
        new CardEditor(
          this,
          undefined,
          this.currentArticle ?? undefined,
        ).open();
      },
    });
    this.addSettingTab(new KnowledgeCardsSettings(this));
    this.app.workspace.onLayoutReady(() => {
      if (this.alive)
        void this.initialize().catch((error) => this.report(error));
    });
  }
  private async initialize(): Promise<void> {
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        if (file instanceof TFile && file.extension === "md")
          void this.service.refresh(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile && file.extension === "md")
          void this.service.refresh(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (this.currentArticle && within(this.currentArticle, file.path))
          this.currentArticle = null;
        void this.service.deleted(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, from) => {
        if (this.currentArticle)
          this.currentArticle = movedPath(this.currentArticle, from, file.path);
        void this.service.renamed(from, file.path);
        if (file instanceof TFile && file.extension === "md")
          void this.service.refresh(file.path);
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        void this.service.refreshLinks();
      }),
    );
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        void this.updateContext(file);
      }),
    );
    await this.service.rebuild();
    await this.updateContext(this.app.workspace.getActiveFile());
    if (this.alive && !this.preferences.sidebarOpened) {
      await this.openView(true);
      this.preferences.sidebarOpened = true;
      await this.savePreferences();
    }
  }
  private async updateContext(file: TFile | null): Promise<void> {
    const version = ++this.contextVersion;
    if (!file || file.extension !== "md") return;
    try {
      const card = await this.repository.read(file.path);
      if (this.alive && version === this.contextVersion && !card) {
        this.currentArticle = file.path;
        this.refreshViews();
      }
    } catch (error) {
      this.report(error);
    }
  }
  refreshViews(): void {
    for (const type of [BROWSER_VIEW, ARTICLE_VIEW])
      for (const leaf of this.app.workspace.getLeavesOfType(type)) {
        if (leaf.view instanceof CardsView) leaf.view.render();
      }
  }
  async openView(sidebar: boolean): Promise<void> {
    const type = sidebar ? ARTICLE_VIEW : BROWSER_VIEW;
    let leaf = this.app.workspace.getLeavesOfType(type)[0];
    if (!leaf) {
      leaf =
        (sidebar
          ? this.app.workspace.getRightLeaf(false)
          : this.app.workspace.getLeaf("tab")) ?? undefined;
      if (!leaf) throw new Error("无法创建卡片面板");
      await leaf.setViewState({ type, active: !sidebar });
    }
    await this.app.workspace.revealLeaf(leaf);
  }
  async savePreferences(): Promise<void> {
    await this.saveData(this.preferences);
  }
  async openPath(path: string): Promise<void> {
    await this.app.workspace.getLeaf("tab").openFile(this.files.file(path));
  }
  report(error: unknown): void {
    new Notice(String(error), 8000);
  }
  onunload(): void {
    this.alive = false;
    for (const modal of [...this.modals]) {
      if (modal instanceof CardEditor) modal.forceClose();
      else modal.close();
    }
    this.service?.dispose();
  }
}

class KnowledgeCardsSettings extends PluginSettingTab {
  constructor(private owner: KnowledgeCardsPlugin) {
    super(owner.app, owner);
  }
  display(): void {
    this.containerEl.empty();
    this.containerEl.createEl("h2", { text: "KnowledgeCards" });
    new Setting(this.containerEl)
      .setName("点击卡片时")
      .setDesc("选择弹窗查看或直接打开 Markdown 文件。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("modal", "弹窗查看")
          .addOption("file", "打开 Markdown")
          .setValue(this.owner.preferences.clickAction)
          .onChange(async (value) => {
            this.owner.preferences.clickAction =
              value === "file" ? "file" : "modal";
            try {
              await this.owner.savePreferences();
            } catch (error) {
              this.owner.report(error);
            }
          }),
      );
  }
}
