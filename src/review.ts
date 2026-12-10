export function sample<T>(
  items: readonly T[],
  limit: number,
  random: () => number = Math.random,
): T[] {
  const values = [...items];
  for (let index = values.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [values[index], values[other]] = [values[other]!, values[index]!];
  }
  return values.slice(0, Math.max(0, Math.floor(limit)));
}

export class PracticeSession {
  index = 0;
  revealed = false;
  constructor(readonly paths: readonly string[]) {}
  get current(): string | undefined {
    return this.paths[this.index];
  }
  get done(): boolean {
    return this.index >= this.paths.length;
  }
  reveal(): void {
    if (!this.done) this.revealed = true;
  }
  next(): void {
    if (this.done || !this.revealed) return;
    this.index++;
    this.revealed = false;
  }
  skipMissing(existing: ReadonlySet<string>): void {
    while (this.current && !existing.has(this.current)) {
      this.index++;
      this.revealed = false;
    }
  }
}
