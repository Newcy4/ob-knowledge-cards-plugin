import { load, dump } from "js-yaml";
import { FilePort } from "../src/repository";
import {
  editDocument,
  properties,
  sourceLinks,
  splitDocument,
} from "../src/model";

export const codec = { parse: load, stringify: dump };
export class MemoryFiles implements FilePort {
  data = new Map<string, string>();
  folders = new Set<string>();
  failures = new Set<string>();
  list() {
    return [...this.data.keys()];
  }
  exists(path: string) {
    return this.data.has(path) || this.folders.has(path);
  }
  async read(path: string) {
    if (!this.data.has(path)) throw new Error("missing");
    return this.data.get(path)!;
  }
  async create(path: string, text: string) {
    if (this.exists(path)) throw new Error("exists");
    this.write(path, text);
  }
  async process(path: string, update: (current: string) => string) {
    this.write(path, update(await this.read(path)));
  }
  async mkdir(path: string) {
    this.folders.add(path);
  }
  async rename(path: string, next: string) {
    if (this.exists(next)) throw new Error("exists");
    this.write(next, await this.read(path));
    this.data.delete(path);
  }
  async trash(path: string) {
    this.data.delete(path);
  }
  resolve(path: string) {
    return this.data.has(path) ? path : null;
  }
  async patchSources(path: string, update: (current: string[]) => string[]) {
    await this.process(path, (text) => {
      const { yaml, body } = splitDocument(text);
      const meta = properties(yaml!, codec);
      return editDocument(text, body, update(sourceLinks(meta.sources)), codec);
    });
  }
  private write(path: string, text: string) {
    if (this.failures.has(path)) throw new Error("disk full");
    this.data.set(path, text);
  }
}
