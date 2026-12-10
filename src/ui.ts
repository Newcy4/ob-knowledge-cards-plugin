import {
  Component,
  FuzzySuggestModal,
  ItemView,
  MarkdownRenderer,
  Modal,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import type KnowledgeCardsPlugin from "./main";
import { CardRecord, parseLink, wikiLink } from "./model";
import { PracticeSession, sample } from "./review";

export const BROWSER_VIEW = "knowledge-cards-browser";
export const ARTICLE_VIEW = "knowledge-cards-article";

export function button(
  parent: HTMLElement,
  label: string,
  action: () => void | Promise<void>,
  primary = false,
): HTMLButtonElement {
  const element = parent.createEl("button", {
    text: label,
    cls: primary ? "mod-cta" : "",
  });
  element.type = "button";
  element.addEventListener("click", () => {
    void Promise.resolve()
      .then(action)
      .catch((error) => {
        const issue = parent.createDiv({
          cls: "kc-error",
          text: String(error),
        });
        issue.setAttribute("role", "alert");
      });
  });
  return element;
}

class SourcePicker extends FuzzySuggestModal<TFile> {
  constructor(
    private plugin: KnowledgeCardsPlugin,
    private select: (file: TFile) => void,
  ) {
    super(plugin.app);
    plugin.modals.add(this);
    this.setPlaceholder("搜索来源文章");
  }
  getItems(): TFile[] {
    return this.app.vault
      .getMarkdownFiles()
      .filter((file) => !this.plugin.service.cards.has(file.path));
  }
  getItemText(file: TFile): string {
    return file.path;
  }
  onChooseItem(file: TFile): void {
    this.select(file);
  }
  onClose(): void {
    super.onClose();
    this.plugin.modals.delete(this);
  }
}

class TrackedModal extends Modal {
  constructor(protected plugin: KnowledgeCardsPlugin) {
    super(plugin.app);
    plugin.modals.add(this);
    this.modalEl.addClass("kc-modal");
  }
  onClose(): void {
    this.plugin.modals.delete(this);
    this.contentEl.empty();
  }
}

class ConfirmModal extends TrackedModal {
  constructor(
    plugin: KnowledgeCardsPlugin,
    private message: string,
    private accept: () => void | Promise<void>,
  ) {
    super(plugin);
  }
  onOpen(): void {
    this.titleEl.setText("请确认");
    this.contentEl.createEl("p", { text: this.message });
    const actions = this.contentEl.createDiv({ cls: "kc-actions" });
    button(actions, "取消", () => this.close());
    button(
      actions,
      "确认",
      async () => {
        await this.accept();
        this.close();
      },
      true,
    );
  }
}

export class CardEditor extends TrackedModal {
  private titleInput!: HTMLInputElement;
  private bodyInput!: HTMLTextAreaElement;
  private topicInput?: HTMLInputElement;
  private sourceBox!: HTMLElement;
  private links: string[];
  private errorEl!: HTMLElement;
  private busy = false;
  private discard = false;
  private preview = new Component();
  private initial: string;

  constructor(
    plugin: KnowledgeCardsPlugin,
    private card?: CardRecord,
    source?: string,
  ) {
    super(plugin);
    this.links =
      card?.sources.map((ref) => ref.link) ??
      (source ? [wikiLink(source)] : []);
    this.initial = JSON.stringify([
      card?.title ?? "",
      card?.body ?? "",
      this.links,
      "",
    ]);
  }
  onOpen(): void {
    this.titleEl.setText(this.card ? "编辑知识卡片" : "新建知识卡片");
    this.preview.load();
    const form = this.contentEl.createEl("form", { cls: "kc-editor" });
    const label = (text: string) =>
      form.createEl("label", { text, cls: "kc-field" });
    this.titleInput = label("标题").createEl("input", {
      type: "text",
      value: this.card?.title ?? "",
    });
    this.titleInput.setAttribute("aria-label", "卡片标题");
    this.titleInput.required = true;
    if (!this.card) {
      this.topicInput = label("主题子目录（可选）").createEl("input", {
        type: "text",
        placeholder: "例如：后端/JWT",
      });
      this.topicInput.setAttribute("aria-label", "主题子目录");
    }
    this.bodyInput = label("内容（Markdown）").createEl("textarea");
    this.bodyInput.value = this.card?.body ?? "";
    this.bodyInput.rows = 10;
    this.bodyInput.setAttribute("aria-label", "卡片正文");
    form.createEl("div", { text: "来源文章", cls: "kc-label" });
    this.sourceBox = form.createDiv({ cls: "kc-sources" });
    this.renderSources();
    button(form, "添加来源", () =>
      new SourcePicker(this.plugin, (file) => {
        const link = wikiLink(file.path);
        if (!this.links.includes(link)) this.links.push(link);
        this.renderSources();
      }).open(),
    );
    this.errorEl = form.createDiv({ cls: "kc-error" });
    this.errorEl.setAttribute("role", "alert");
    const previewEl = form.createDiv({ cls: "kc-preview markdown-rendered" });
    previewEl.hidden = true;
    const actions = form.createDiv({ cls: "kc-actions" });
    button(actions, "预览", async () => {
      previewEl.hidden = !previewEl.hidden;
      previewEl.empty();
      this.preview.unload();
      this.preview = new Component();
      this.preview.load();
      if (!previewEl.hidden)
        await MarkdownRenderer.render(
          this.app,
          this.bodyInput.value,
          previewEl,
          this.card?.path ?? "KnowledgeCards/新卡片.md",
          this.preview,
        );
    });
    button(actions, "取消", () => this.close());
    actions.createEl("button", {
      text: "保存卡片",
      cls: "mod-cta",
      type: "submit",
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (this.busy) return;
      this.busy = true;
      this.errorEl.empty();
      const input = {
        title: this.titleInput.value,
        body: this.bodyInput.value,
        sources: [...this.links],
        topic: this.topicInput?.value,
      };
      const controls = Array.from(
        form.querySelectorAll<
          HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement
        >("input,textarea,button"),
      );
      controls.forEach((control) => {
        control.disabled = true;
      });
      void (async () => {
        const path = this.card
          ? await this.plugin.repository.update(this.card, input)
          : await this.plugin.repository.create(input);
        await this.plugin.service.refresh(path);
        this.discard = true;
        this.busy = false;
        this.close();
      })()
        .catch((error) => {
          this.errorEl.setText(String(error));
        })
        .finally(() => {
          this.busy = false;
          controls.forEach((control) => {
            control.disabled = false;
          });
        });
    });
  }
  private renderSources(): void {
    this.sourceBox.empty();
    if (!this.links.length)
      this.sourceBox.createDiv({ text: "零散卡片（无来源）", cls: "kc-muted" });
    this.links.forEach((link, index) => {
      const row = this.sourceBox.createDiv({ cls: "kc-source-row" });
      const parsed = parseLink(link);
      const target = parsed
        ? this.plugin.files.resolve(
            parsed.path,
            this.card?.path ?? "KnowledgeCards/新卡片.md",
          )
        : null;
      row.createSpan({
        text: `${target ? "" : "来源失效 · "}${link}`,
        cls: target ? "" : "kc-error",
      });
      button(row, "更换", () =>
        new SourcePicker(this.plugin, (file) => {
          this.links[index] = wikiLink(file.path);
          this.renderSources();
        }).open(),
      );
      button(row, "移除", () => {
        this.links.splice(index, 1);
        this.renderSources();
      });
    });
  }
  close(): void {
    if (this.busy) return;
    const current = this.titleInput
      ? JSON.stringify([
          this.titleInput.value,
          this.bodyInput.value,
          this.links,
          this.topicInput?.value ?? "",
        ])
      : this.initial;
    if (!this.discard && current !== this.initial) {
      new ConfirmModal(this.plugin, "草稿尚未保存，放弃修改？", () => {
        this.discard = true;
        this.close();
      }).open();
      return;
    }
    super.close();
  }
  forceClose(): void {
    this.discard = true;
    this.busy = false;
    super.close();
  }
  onClose(): void {
    this.preview.unload();
    super.onClose();
  }
}

export class CardDetail extends TrackedModal {
  private markdown = new Component();
  private unsubscribe?: () => void;
  constructor(
    plugin: KnowledgeCardsPlugin,
    private card: CardRecord,
  ) {
    super(plugin);
  }
  onOpen(): void {
    this.unsubscribe = this.plugin.service.subscribe(() => {
      void this.render();
    });
    void this.render();
  }
  private async render(): Promise<void> {
    this.markdown.unload();
    this.markdown = new Component();
    this.markdown.load();
    this.contentEl.empty();
    const current = this.plugin.service.cards.get(this.card.path);
    if (!current) {
      this.titleEl.setText("卡片已移动或删除");
      return;
    }
    this.card = current;
    this.titleEl.setText(current.title);
    const sources = this.contentEl.createDiv({ cls: "kc-sources" });
    for (const source of current.sources) {
      if (source.target)
        button(sources, `来源：${source.target}`, () =>
          this.plugin.openPath(source.target!),
        );
      else
        sources.createDiv({
          text: `来源失效：${source.link}`,
          cls: "kc-error",
        });
    }
    const body = this.contentEl.createDiv({
      cls: "kc-detail-body markdown-rendered",
    });
    const actions = this.contentEl.createDiv({ cls: "kc-actions" });
    button(
      actions,
      "编辑",
      () => {
        this.close();
        new CardEditor(this.plugin, current).open();
      },
      true,
    );
    button(actions, "打开 Markdown", () => this.plugin.openPath(current.path));
    button(actions, "删除", () =>
      new ConfirmModal(
        this.plugin,
        "删除这张卡片？来源文章会保留。",
        async () => {
          await this.plugin.repository.remove(current.path);
          await this.plugin.service.deleted(current.path);
          this.close();
        },
      ).open(),
    );
    try {
      await MarkdownRenderer.render(
        this.app,
        current.body,
        body,
        current.path,
        this.markdown,
      );
    } catch (error) {
      body.setText(String(error));
    }
  }
  onClose(): void {
    this.unsubscribe?.();
    this.markdown.unload();
    super.onClose();
  }
}

export function renderGrid(
  parent: HTMLElement,
  cards: CardRecord[],
  plugin: KnowledgeCardsPlugin,
): void {
  const grid = parent.createDiv({ cls: "kc-grid" });
  for (const card of cards) {
    const tile = grid.createDiv({ cls: "kc-tile" });
    tile.dataset.path = card.path;
    const open = tile.createEl("button", { cls: "kc-card-open" });
    open.setAttribute("aria-label", `查看卡片：${card.title}`);
    open.createEl("h3", { text: card.title });
    open.createDiv({ text: card.body || "暂无内容", cls: "kc-summary" });
    open.createDiv({
      text: card.sources.length ? `${card.sources.length} 篇来源` : "零散卡片",
      cls: "kc-muted",
    });
    open.addEventListener("click", () => {
      if (plugin.preferences.clickAction === "file")
        void plugin.openPath(card.path).catch((e) => plugin.report(e));
      else new CardDetail(plugin, card).open();
    });
    button(tile, "打开 Markdown", () => plugin.openPath(card.path)).addClass(
      "kc-file-action",
    );
  }
}

export class CardsView extends ItemView {
  private text = "";
  private directory = "";
  private listEl!: HTMLElement;
  private headingEl!: HTMLElement;
  private folders?: HTMLSelectElement;
  private off?: () => void;
  private mode: "all" | "random" | "practice" = "all";
  private batch: string[] | null = null;
  private practice: PracticeSession | null = null;
  private renderer = new Component();
  private modeButtons = new Map<string, HTMLButtonElement>();
  constructor(
    leaf: WorkspaceLeaf,
    private plugin: KnowledgeCardsPlugin,
  ) {
    super(leaf);
  }
  get sidebar(): boolean {
    return false;
  }
  getViewType(): string {
    return this.sidebar ? ARTICLE_VIEW : BROWSER_VIEW;
  }
  getDisplayText(): string {
    return this.sidebar ? "文章知识卡片" : "知识卡片";
  }
  getIcon(): string {
    return "layers";
  }
  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("kc-view");
    this.headingEl = this.contentEl.createEl("h2");
    const toolbar = this.contentEl.createDiv({ cls: "kc-toolbar" });
    button(
      toolbar,
      "新建卡片",
      () =>
        new CardEditor(
          this.plugin,
          undefined,
          this.sidebar ? (this.plugin.currentArticle ?? undefined) : undefined,
        ).open(),
      true,
    );
    if (!this.sidebar) {
      const search = toolbar.createEl("input", {
        type: "search",
        placeholder: "搜索卡片标题或正文",
      });
      search.setAttribute("aria-label", "搜索卡片");
      search.addEventListener("input", () => {
        this.text = search.value;
        this.resetRound();
        this.render();
      });
      this.folders = toolbar.createEl("select");
      this.folders.setAttribute("aria-label", "目录范围");
      this.folders.addEventListener("change", () => {
        this.directory = this.folders!.value;
        this.resetRound();
        this.render();
      });
      button(toolbar, "清空筛选", () => {
        this.text = "";
        this.directory = "";
        search.value = "";
        this.resetRound();
        this.render();
      });
      const modes = this.contentEl.createDiv({ cls: "kc-modes" });
      for (const [mode, label] of [
        ["all", "全部卡片"],
        ["random", "随机看几张"],
        ["practice", "回忆练习"],
      ] as const) {
        this.modeButtons.set(
          mode,
          button(modes, label, () => {
            this.mode = mode;
            this.resetRound();
            this.render();
          }),
        );
      }
    }
    this.listEl = this.contentEl.createDiv();
    this.off = this.plugin.service.subscribe(() => this.render());
    this.render();
  }
  render(): void {
    if (!this.listEl) return;
    this.renderer.unload();
    this.renderer = new Component();
    this.renderer.load();
    for (const [mode, element] of this.modeButtons) {
      element.toggleClass("mod-cta", mode === this.mode);
      element.setAttribute("aria-pressed", String(mode === this.mode));
    }
    this.headingEl.setText(
      this.sidebar
        ? (this.plugin.currentArticle?.replace(/\.md$/, "") ?? "文章知识卡片")
        : "全部知识卡片",
    );
    if (this.folders) {
      const dirs = new Set<string>();
      for (const card of this.plugin.service.cards.values()) {
        const pieces = card.path.split("/").slice(0, -1);
        for (let i = 1; i <= pieces.length; i++)
          dirs.add(pieces.slice(0, i).join("/"));
      }
      this.folders.empty();
      this.folders.createEl("option", { value: "", text: "全部目录" });
      for (const dir of [...dirs].sort())
        this.folders.createEl("option", { value: dir, text: dir });
      if (this.directory && !dirs.has(this.directory)) {
        this.directory = "";
        this.resetRound();
      }
      this.folders.value = this.directory;
    }
    this.listEl.empty();
    if (this.plugin.service.issues.size) {
      const issues = this.listEl.createEl("details", { cls: "kc-issues" });
      issues.createEl("summary", {
        text: `${this.plugin.service.issues.size} 个文件需要处理`,
      });
      for (const [path, error] of this.plugin.service.issues)
        issues.createDiv({ text: `${path}：${error}`, cls: "kc-error" });
      button(issues, "重试来源更新", () => this.plugin.service.retry());
      button(issues, "重新读取文件", () => this.plugin.service.rebuild());
    }
    if (!this.plugin.service.ready) {
      this.listEl.createEl("p", { text: "正在读取卡片…" });
      return;
    }
    if (this.sidebar && !this.plugin.currentArticle) {
      this.listEl.createEl("p", {
        text: "打开一篇文章，查看它的知识卡片。",
        cls: "kc-muted",
      });
      return;
    }
    const cards = this.plugin.service.query({
      text: this.text,
      directory: this.directory,
      source: this.sidebar
        ? (this.plugin.currentArticle ?? undefined)
        : undefined,
    });
    this.listEl.createDiv({ text: `${cards.length} 张卡片`, cls: "kc-count" });
    if (!cards.length) {
      this.listEl.createEl("p", {
        text: this.sidebar
          ? "为本文创建第一张卡片。"
          : "没有匹配的卡片。新建一张卡片，或调整筛选条件。",
        cls: "kc-empty",
      });
      return;
    }
    if (this.mode === "random") {
      if (!this.batch) this.batch = sample(cards, 5).map((card) => card.path);
      const paths = new Set(cards.map((card) => card.path));
      const batch = this.batch
        .filter((path) => paths.has(path))
        .map((path) => this.plugin.service.cards.get(path)!);
      const tools = this.listEl.createDiv({ cls: "kc-actions" });
      tools.createSpan({ text: `本批 ${batch.length} 张`, cls: "kc-muted" });
      button(tools, "换一批", () => {
        this.resetRound();
        this.render();
      });
      renderGrid(this.listEl, batch, this.plugin);
    } else if (this.mode === "practice") {
      if (!this.practice)
        this.practice = new PracticeSession(
          sample(cards, 10).map((card) => card.path),
        );
      this.practice.skipMissing(new Set(cards.map((card) => card.path)));
      const round = this.practice;
      if (round.done) {
        this.listEl.createEl("h3", { text: "本轮完成" });
        button(
          this.listEl,
          "开始新一轮",
          () => {
            this.resetRound();
            this.render();
          },
          true,
        );
        return;
      }
      const card = this.plugin.service.cards.get(round.current!)!;
      const exercise = this.listEl.createDiv({ cls: "kc-practice" });
      exercise.createDiv({
        text: `第 ${round.index + 1} / ${round.paths.length} 张`,
        cls: "kc-muted",
      });
      exercise.createEl("h3", { text: card.title });
      if (round.revealed) {
        const body = exercise.createDiv({ cls: "kc-answer markdown-rendered" });
        void MarkdownRenderer.render(
          this.app,
          card.body,
          body,
          card.path,
          this.renderer,
        ).catch((error) => body.setText(String(error)));
        button(
          exercise,
          round.index + 1 === round.paths.length ? "完成本轮" : "下一张",
          () => {
            round.next();
            this.render();
          },
          true,
        );
      } else {
        exercise.createEl("p", {
          text: "先在脑海里回忆，再查看答案。",
          cls: "kc-muted",
        });
        button(
          exercise,
          "显示答案",
          () => {
            round.reveal();
            this.render();
          },
          true,
        );
      }
    } else renderGrid(this.listEl, cards, this.plugin);
  }
  private resetRound(): void {
    this.batch = null;
    this.practice = null;
  }
  async onClose(): Promise<void> {
    this.off?.();
    this.renderer.unload();
    this.contentEl.empty();
  }
}

// Obsidian queries getViewType during the base View constructor, before instance
// fields are assigned. A prototype getter keeps the view identity stable then.
export class ArticleCardsView extends CardsView {
  get sidebar(): boolean {
    return true;
  }
}
