export class OrderedBuffer<T extends { seq: number }> {
  private pending = new Map<number, T>();
  received = 0;
  get hasGap(){return this.pending.size>0}

  accept(frame: T): T[] {
    if (frame.seq <= this.received || this.pending.has(frame.seq)) return [];
    this.pending.set(frame.seq, frame);
    const batch: T[] = [];
    while (this.pending.has(this.received + 1)) {
      this.received++;
      batch.push(this.pending.get(this.received)!);
      this.pending.delete(this.received);
    }
    return batch;
  }
}

export function diffKind(value: unknown, previous: unknown) {
  if (value === undefined) return "removed";
  if (previous === undefined) return "added";
  if ((value === null || typeof value !== "object") && value !== previous)
    return "changed";
  return "";
}

