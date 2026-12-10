import { App, TFile, TFolder, parseYaml, stringifyYaml } from "obsidian";
import { sourceLinks, YamlCodec } from "./model";
import { FilePort } from "./repository";

export const hostYaml: YamlCodec = {
  parse: parseYaml,
  stringify: stringifyYaml,
};

export class ObsidianFiles implements FilePort {
  constructor(private app: App) {}
  file(path: string): TFile {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error(`文件不存在：${path}`);
    return file;
  }
  list(): string[] {
    return this.app.vault.getMarkdownFiles().map((file) => file.path);
  }
  exists(path: string): boolean {
    return !!this.app.vault.getAbstractFileByPath(path);
  }
  read(path: string): Promise<string> {
    return this.app.vault.read(this.file(path));
  }
  async create(path: string, text: string): Promise<void> {
    await this.app.vault.create(path, text);
  }
  async process(
    path: string,
    update: (current: string) => string,
  ): Promise<void> {
    await this.app.vault.process(this.file(path), update);
  }
  async mkdir(path: string): Promise<void> {
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFolder) return;
    if (existing) throw new Error(`主题路径被文件占用：${path}`);
    await this.app.vault.createFolder(path);
  }
  async rename(path: string, next: string): Promise<void> {
    await this.app.fileManager.renameFile(this.file(path), next);
  }
  async trash(path: string): Promise<void> {
    await this.app.fileManager.trashFile(this.file(path));
  }
  resolve(linkpath: string, source: string): string | null {
    // Plugin-created links contain an explicit vault path and extension. Never
    // silently rebind a deleted explicit target to another same-name note.
    if (linkpath.endsWith(".md") && !linkpath.startsWith(".")) {
      return this.app.vault.getAbstractFileByPath(linkpath) instanceof TFile
        ? linkpath
        : null;
    }
    return (
      this.app.metadataCache.getFirstLinkpathDest(linkpath, source)?.path ??
      null
    );
  }
  async patchSources(
    path: string,
    update: (current: string[]) => string[],
  ): Promise<void> {
    const file = this.file(path);
    // processFrontMatter keeps the body untouched and rereads attributes at write time.
    await this.app.fileManager.processFrontMatter(file, (meta) => {
      if (meta.type !== "knowledge-card")
        throw new Error("目标已不再是知识卡片");
      const links = sourceLinks(meta.sources);
      const next = update(links);
      if (JSON.stringify(links) !== JSON.stringify(next)) meta.sources = next;
    });
  }
}
