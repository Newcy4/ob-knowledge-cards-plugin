import {
  CardRecord,
  YamlCodec,
  cardPath,
  createDocument,
  editDocument,
  parseLink,
  readCard,
  sourceLinks,
  validateName,
} from "./model";

export interface FilePort {
  list(): string[];
  exists(path: string): boolean;
  read(path: string): Promise<string>;
  create(path: string, text: string): Promise<void>;
  process(path: string, update: (current: string) => string): Promise<void>;
  mkdir(path: string): Promise<void>;
  rename(path: string, next: string): Promise<void>;
  trash(path: string): Promise<void>;
  resolve(linkpath: string, source: string): string | null;
  patchSources(
    path: string,
    update: (current: string[]) => string[],
  ): Promise<void>;
}

export interface CardInput {
  title: string;
  body: string;
  sources: string[];
  topic?: string;
}

export class CardRepository {
  constructor(
    readonly files: FilePort,
    readonly codec: YamlCodec,
  ) {}

  async read(path: string): Promise<CardRecord | null> {
    return readCard(
      path,
      await this.files.read(path),
      this.codec,
      (link, source) => this.files.resolve(link, source),
    );
  }

  async create(input: CardInput): Promise<string> {
    const path = cardPath(input.title, input.topic);
    const text = createDocument(input.body, input.sources, this.codec);
    if (this.files.exists(path))
      throw new Error("同名卡片已存在，请修改标题或主题目录");
    const parts = path.split("/").slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      if (!this.files.exists(folder)) await this.files.mkdir(folder);
    }
    await this.files.create(path, text);
    return path;
  }

  async update(original: CardRecord, input: CardInput): Promise<string> {
    const folder = original.path.includes("/")
      ? original.path.slice(0, original.path.lastIndexOf("/") + 1)
      : "";
    const next = `${folder}${validateName(input.title)}.md`;
    sourceLinks(input.sources);
    if (next !== original.path && this.files.exists(next))
      throw new Error("同名文件已存在，请修改标题");
    await this.files.process(original.path, (current) => {
      const card = readCard(original.path, current, this.codec, () => null);
      if (
        !card ||
        card.body !== original.body ||
        JSON.stringify(card.sources.map((x) => x.link)) !==
          JSON.stringify(original.sources.map((x) => x.link))
      ) {
        throw new Error("文件已在其他位置修改，请先保留草稿并重新打开卡片");
      }
      return editDocument(current, input.body, input.sources, this.codec);
    });
    if (next !== original.path) {
      try {
        await this.files.rename(original.path, next);
      } catch (error) {
        throw new Error(
          `正文已保存，但重命名失败；文件仍在 ${original.path}。${String(error)}`,
        );
      }
    }
    return next;
  }

  async remove(path: string): Promise<void> {
    if (!(await this.read(path))) throw new Error("目标已不再是卡片，未删除");
    await this.files.trash(path);
  }

  async repairSources(
    path: string,
    replacements: Map<string, string>,
  ): Promise<void> {
    await this.files.patchSources(path, (current) =>
      current.map((link) => {
        const target = replacements.get(link);
        const parsed = parseLink(link);
        return target && parsed ? `[[${target}${parsed.suffix}]]` : link;
      }),
    );
  }
}

export interface Preferences {
  clickAction: "modal" | "file";
  sidebarOpened: boolean;
}
export function preferences(value: unknown): Preferences {
  const data =
    value && typeof value === "object" ? (value as Partial<Preferences>) : {};
  return {
    clickAction: data.clickAction === "file" ? "file" : "modal",
    sidebarOpened: data.sidebarOpened === true,
  };
}
