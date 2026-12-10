export interface YamlCodec {
  parse(text: string): unknown;
  stringify(value: Record<string, unknown>): string;
}

export interface SourceReference {
  link: string;
  target: string | null;
}

export interface CardRecord {
  path: string;
  title: string;
  body: string;
  sources: SourceReference[];
}

export type ResolveLink = (linkpath: string, cardPath: string) => string | null;

export function splitDocument(text: string): {
  yaml: string | null;
  body: string;
} {
  const opening = /^(?:\uFEFF)?---\r?\n/.exec(text);
  if (!opening) return { yaml: null, body: text };
  const end = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(
    text.slice(opening[0].length),
  );
  if (!end) throw new Error("YAML 属性缺少结束分隔线");
  return {
    yaml: text.slice(opening[0].length, opening[0].length + end.index),
    body: text.slice(opening[0].length + end.index + end[0].length),
  };
}

export function properties(
  yaml: string,
  codec: YamlCodec,
): Record<string, unknown> {
  const value = codec.parse(yaml);
  if (value == null) return {};
  if (typeof value !== "object" || Array.isArray(value))
    throw new Error("YAML 属性必须为键值映射");
  return value as Record<string, unknown>;
}

export function parseLink(
  link: string,
): { path: string; suffix: string } | null {
  const match = /^\[\[([^\[\]\r\n]+)\]\]$/.exec(link);
  if (!match) return null;
  const inner = match[1]!;
  const boundary = inner.search(/[#|]/);
  const path = (boundary < 0 ? inner : inner.slice(0, boundary)).trim();
  if (!path) return null;
  return { path, suffix: boundary < 0 ? "" : inner.slice(boundary) };
}

export function sourceLinks(value: unknown): string[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.some((link) => typeof link !== "string" || !parseLink(link))
  ) {
    throw new Error("sources 必须是 [[文章链接]] 字符串列表");
  }
  return [...new Set(value as string[])];
}

export function readCard(
  path: string,
  text: string,
  codec: YamlCodec,
  resolve: ResolveLink,
): CardRecord | null {
  const { yaml, body } = splitDocument(text);
  if (yaml === null) return null;
  const meta = properties(yaml, codec);
  if (meta.type !== "knowledge-card") return null;
  return {
    path,
    title: path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, ""),
    body,
    sources: sourceLinks(meta.sources).map((link) => ({
      link,
      target: resolve(parseLink(link)!.path, path),
    })),
  };
}

export function validateName(name: string): string {
  const title = name.trim();
  if (
    !title ||
    /[\\/:*?"<>|#\[\]^\u0000-\u001f]/.test(title) ||
    /[. ]$/.test(title) ||
    /^\./.test(title) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(title)
  ) {
    throw new Error("名称不能为空，不能包含路径、链接特殊字符或系统保留名称");
  }
  if (title.length > 160) throw new Error("名称过长，请缩短至 160 个字符以内");
  return title;
}

export function cardPath(title: string, topic = ""): string {
  const segments = topic.trim()
    ? topic.trim().split("/").map(validateName)
    : [];
  return ["KnowledgeCards", ...segments, `${validateName(title)}.md`].join("/");
}

export function wikiLink(path: string, suffix = ""): string {
  return `[[${path}${suffix}]]`;
}

export function createDocument(
  body: string,
  sources: string[],
  codec: YamlCodec,
): string {
  return `---\n${codec.stringify({ type: "knowledge-card", sources: sourceLinks(sources) }).trimEnd()}\n---\n${body}`;
}

export function editDocument(
  text: string,
  body: string,
  sources: string[],
  codec: YamlCodec,
): string {
  const doc = splitDocument(text);
  if (doc.yaml === null) throw new Error("卡片属性已被移除，请重新打开文件");
  const meta = properties(doc.yaml, codec);
  if (meta.type !== "knowledge-card") throw new Error("此文件已不再是知识卡片");
  meta.sources = sourceLinks(sources);
  return `---\n${codec.stringify(meta).trimEnd()}\n---\n${body}`;
}

export function within(path: string, directory: string): boolean {
  return path === directory || path.startsWith(`${directory}/`);
}

export function movedPath(path: string, from: string, to: string): string {
  return within(path, from) ? to + path.slice(from.length) : path;
}
