import type { Active, Gift, Job } from "./types.ts";

let seq = 0;
const queueKey = (job: Omit<Job, "key">) =>
  `queue/${String(job.queuedAt).padStart(15, "0")}-${String(seq++ % 1e6).padStart(6, "0")}-${job.giftId}-${job.buildId}`;

/**
 * Persistence for gifts and the build queue. Blobs has no transactions, so every
 * piece of shared state is an append-only key or a claim made with `onlyIfNew`;
 * nothing here does read-modify-write on a shared key.
 */
export interface Store {
  getGift(id: string): Promise<Gift | null>;
  putGift(gift: Gift): Promise<void>;
  listGiftIds(): Promise<string[]>;

  enqueue(job: Omit<Job, "key">): Promise<Job>;
  queued(): Promise<Job[]>;
  dequeue(key: string): Promise<void>;

  /** Claim the single build slot. Returns false if another build holds it. */
  claimActive(active: Active): Promise<boolean>;
  getActive(): Promise<Active | null>;
  updateActive(active: Active): Promise<void>;
  releaseActive(): Promise<void>;

  /** Record credits spent by one finished agent session (idempotent per session). */
  recordSpend(month: string, sessionId: string, credits: number): Promise<void>;
  spent(month: string): Promise<number>;

  /** Returns true the first time a key is seen for the given day. */
  takeDailySlot(day: string, who: string): Promise<boolean>;
}

type BlobStore = {
  get(key: string, opts?: Record<string, unknown>): Promise<any>;
  setJSON(key: string, value: unknown, opts?: Record<string, unknown>): Promise<{ modified: boolean }>;
  delete(key: string): Promise<void>;
  list(opts?: Record<string, unknown>): Promise<{ blobs: { key: string; etag: string }[] }>;
};

export class BlobsStore implements Store {
  private s: BlobStore;

  constructor(s: BlobStore) {
    this.s = s;
  }

  static async open(name = "onesie"): Promise<BlobsStore> {
    const { getStore } = await import("@netlify/blobs");
    return new BlobsStore(getStore({ name, consistency: "strong" }) as unknown as BlobStore);
  }

  async getGift(id: string) {
    return ((await this.s.get(`gifts/${id}`, { type: "json" })) as Gift | null) ?? null;
  }
  async putGift(gift: Gift) {
    await this.s.setJSON(`gifts/${gift.id}`, gift);
  }
  async listGiftIds() {
    const { blobs } = await this.s.list({ prefix: "gifts/" });
    return blobs.map((b) => b.key.slice("gifts/".length));
  }

  async enqueue(job: Omit<Job, "key">) {
    const key = queueKey(job);
    const full = { ...job, key };
    await this.s.setJSON(key, full);
    return full;
  }
  async queued() {
    const { blobs } = await this.s.list({ prefix: "queue/" });
    const keys = blobs.map((b) => b.key).sort();
    const jobs = await Promise.all(keys.map((k) => this.s.get(k, { type: "json" }) as Promise<Job | null>));
    return jobs.filter((j): j is Job => j !== null);
  }
  async dequeue(key: string) {
    await this.s.delete(key);
  }

  async claimActive(active: Active) {
    const { modified } = await this.s.setJSON("active/current", active, { onlyIfNew: true });
    return modified;
  }
  async getActive() {
    return ((await this.s.get("active/current", { type: "json" })) as Active | null) ?? null;
  }
  async updateActive(active: Active) {
    await this.s.setJSON("active/current", active);
  }
  async releaseActive() {
    await this.s.delete("active/current");
  }

  async recordSpend(month: string, sessionId: string, credits: number) {
    await this.s.setJSON(`ledger/${month}/${sessionId}`, { credits }, { onlyIfNew: true });
  }
  async spent(month: string) {
    const { blobs } = await this.s.list({ prefix: `ledger/${month}/` });
    const rows = await Promise.all(blobs.map((b) => this.s.get(b.key, { type: "json" }) as Promise<{ credits: number } | null>));
    return rows.reduce((sum, r) => sum + (r?.credits ?? 0), 0);
  }

  async takeDailySlot(day: string, who: string) {
    const { modified } = await this.s.setJSON(`limits/${day}/${who}`, { at: Date.now() }, { onlyIfNew: true });
    return modified;
  }
}

export class MemoryStore implements Store {
  private gifts = new Map<string, Gift>();
  private jobs = new Map<string, Job>();
  private active: Active | null = null;
  private ledger = new Map<string, number>();
  private slots = new Set<string>();

  async getGift(id: string) {
    const g = this.gifts.get(id);
    return g ? structuredClone(g) : null;
  }
  async putGift(gift: Gift) {
    this.gifts.set(gift.id, structuredClone(gift));
  }
  async listGiftIds() {
    return [...this.gifts.keys()];
  }
  async enqueue(job: Omit<Job, "key">) {
    const key = queueKey(job);
    const full = { ...job, key };
    this.jobs.set(key, full);
    return full;
  }
  async queued() {
    return [...this.jobs.values()].sort((a, b) => a.key.localeCompare(b.key));
  }
  async dequeue(key: string) {
    this.jobs.delete(key);
  }
  async claimActive(active: Active) {
    if (this.active) return false;
    this.active = { ...active };
    return true;
  }
  async getActive() {
    return this.active ? { ...this.active } : null;
  }
  async updateActive(active: Active) {
    this.active = { ...active };
  }
  async releaseActive() {
    this.active = null;
  }
  async recordSpend(month: string, sessionId: string, credits: number) {
    const k = `${month}/${sessionId}`;
    if (!this.ledger.has(k)) this.ledger.set(k, credits);
  }
  async spent(month: string) {
    let sum = 0;
    for (const [k, v] of this.ledger) if (k.startsWith(`${month}/`)) sum += v;
    return sum;
  }
  async takeDailySlot(day: string, who: string) {
    const k = `${day}/${who}`;
    if (this.slots.has(k)) return false;
    this.slots.add(k);
    return true;
  }
}
