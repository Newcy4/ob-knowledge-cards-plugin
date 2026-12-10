import { CardRecord, movedPath, parseLink, wikiLink, within } from "./model";
import { CardRepository } from "./repository";

export interface CardQuery {
  text?: string;
  directory?: string;
  source?: string;
}

export class CardService {
  readonly cards = new Map<string, CardRecord>();
  readonly issues = new Map<string, string>();
  readonly reverse = new Map<string, Set<string>>();
  private pending = new Map<string, Map<string, string>>();
  private listeners = new Set<() => void>();
  private tail: Promise<void> = Promise.resolve();
  private stopped = false;
  ready = false;

  constructor(readonly repository: CardRepository) {}
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  dispose(): void {
    this.stopped = true;
    this.listeners.clear();
  }
  idle(): Promise<void> {
    return this.tail;
  }
  private emit(): void {
    for (const listener of this.listeners) listener();
  }
  private enqueue(operation: () => Promise<void>): Promise<void> {
    const task = this.tail.then(async () => {
      if (!this.stopped) await operation();
    });
    this.tail = task.catch((error) => {
      this.issues.set("索引", String(error));
      this.emit();
    });
    return this.tail;
  }
  private reindex(): void {
    this.reverse.clear();
    for (const card of this.cards.values())
      for (const source of card.sources) {
        if (source.target) {
          const set = this.reverse.get(source.target) ?? new Set<string>();
          set.add(card.path);
          this.reverse.set(source.target, set);
        }
      }
  }
  private async read(path: string): Promise<void> {
    if (!this.repository.files.exists(path)) {
      this.cards.delete(path);
      this.issues.delete(path);
      this.pending.delete(path);
      return;
    }
    try {
      const card = await this.repository.read(path);
      if (this.stopped) return;
      if (card) {
        const rules = this.pending.get(path);
        // Preserve known target identity while a queued or failed repair still exists.
        for (const source of card.sources) {
          const known = rules?.get(source.link);
          if (known)
            source.target = this.repository.files.exists(known) ? known : null;
        }
        this.cards.set(path, card);
      } else this.cards.delete(path);
      if (!this.pending.has(path)) this.issues.delete(path);
    } catch (error) {
      this.cards.delete(path);
      this.issues.set(path, String(error));
    }
  }
  rebuild(): Promise<void> {
    return this.enqueue(async () => {
      const paths = this.repository.files.list();
      for (const path of this.cards.keys())
        if (!paths.includes(path)) this.cards.delete(path);
      for (const path of paths) await this.read(path);
      this.ready = true;
      this.reindex();
      this.emit();
    });
  }
  refresh(path: string): Promise<void> {
    return this.enqueue(async () => {
      await this.read(path);
      this.reindex();
      this.emit();
    });
  }
  refreshLinks(): Promise<void> {
    return this.enqueue(async () => {
      for (const card of this.cards.values())
        for (const source of card.sources) {
          const known = this.pending.get(card.path)?.get(source.link);
          source.target = known
            ? this.repository.files.exists(known)
              ? known
              : null
            : this.repository.files.resolve(
                parseLink(source.link)!.path,
                card.path,
              );
        }
      this.reindex();
      this.emit();
    });
  }
  deleted(path: string): Promise<void> {
    for (const key of this.cards.keys())
      if (within(key, path)) this.cards.delete(key);
    for (const key of this.pending.keys())
      if (within(key, path)) this.pending.delete(key);
    for (const key of this.issues.keys())
      if (within(key, path)) this.issues.delete(key);
    return this.refreshLinks();
  }
  renamed(from: string, to: string): Promise<void> {
    // Capture synchronously, before async metadata refresh can erase old identities.
    const pending = new Map<string, Map<string, string>>();
    for (const [path, rules] of this.pending) {
      const next = new Map<string, string>();
      for (const [link, target] of rules) {
        const moved = movedPath(target, from, to);
        next.set(link, moved);
        next.set(wikiLink(target, parseLink(link)?.suffix), moved);
      }
      pending.set(movedPath(path, from, to), next);
    }
    this.pending = pending;
    const cards = [...this.cards.values()];
    this.cards.clear();
    for (const card of cards) {
      const oldPath = card.path;
      card.path = movedPath(card.path, from, to);
      for (const source of card.sources) {
        if (!source.target) continue;
        const oldTarget = source.target;
        source.target = movedPath(oldTarget, from, to);
        if (source.target !== oldTarget || card.path !== oldPath) {
          const rules =
            this.pending.get(card.path) ?? new Map<string, string>();
          rules.set(source.link, source.target);
          rules.set(
            wikiLink(oldTarget, parseLink(source.link)?.suffix),
            source.target,
          );
          this.pending.set(card.path, rules);
        }
      }
      this.cards.set(card.path, card);
    }
    for (const [path, issue] of [...this.issues]) {
      const next = movedPath(path, from, to);
      if (next !== path) {
        this.issues.delete(path);
        this.issues.set(next, issue);
      }
    }
    this.reindex();
    this.emit();
    return this.retry();
  }
  retry(): Promise<void> {
    return this.enqueue(async () => {
      for (const path of [...this.pending.keys()]) {
        if (this.stopped) return;
        const snapshot = new Map(this.pending.get(path));
        try {
          const actual = await this.repository.read(path);
          if (this.stopped) return;
          if (
            actual?.sources.some((source) => {
              const target = snapshot.get(source.link);
              return (
                target &&
                wikiLink(target, parseLink(source.link)?.suffix) !== source.link
              );
            })
          )
            await this.repository.repairSources(path, snapshot);
          const current = this.pending.get(path);
          for (const [link, target] of snapshot)
            if (current?.get(link) === target) current.delete(link);
          if (current?.size === 0) this.pending.delete(path);
          this.issues.delete(path);
          await this.read(path);
        } catch (error) {
          this.issues.set(path, `来源更新失败，可重试：${String(error)}`);
        }
      }
      this.reindex();
      this.emit();
    });
  }
  query(query: CardQuery = {}): CardRecord[] {
    const term = query.text?.trim().toLocaleLowerCase() ?? "";
    return [...this.cards.values()]
      .filter(
        (card) =>
          (!term ||
            `${card.title}\n${card.body}`.toLocaleLowerCase().includes(term)) &&
          (!query.directory || within(card.path, query.directory)) &&
          (!query.source || this.reverse.get(query.source)?.has(card.path)),
      )
      .sort(
        (a, b) =>
          a.title.localeCompare(b.title, "zh-CN") ||
          a.path.localeCompare(b.path),
      );
  }
}
