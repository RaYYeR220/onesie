import type { Answers, PublicGift, Spec } from "../server/types.ts";

export type { Answers, PublicGift, Spec };

export interface Status {
  open: boolean;
  reason: "budget" | "queue" | null;
  month: string;
  spent: number;
  cap: number;
  giftsLeft: number;
  queueLength: number;
  building: string | null;
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? "error", body.message ?? "Something went wrong.", res.status);
  return body as T;
}

export const api = {
  status: () => call<Status>("/api/status"),
  draft: (answers: Answers) =>
    call<{ ok: true; spec: Spec; signature: string } | { ok: false; message: string }>("/api/drafts", {
      method: "POST",
      body: JSON.stringify(answers),
    }),
  create: (answers: Answers, spec: Spec, signature: string, showInWindow: boolean) =>
    call<{ gift: PublicGift; giverToken: string; recipientKey: string }>("/api/gifts", {
      method: "POST",
      body: JSON.stringify({ answers, spec, signature, showInWindow }),
    }),
  gift: (id: string) => call<PublicGift>(`/api/gifts/${encodeURIComponent(id)}`),
  alter: (id: string, request: string, key: string) =>
    call<PublicGift>(`/api/gifts/${encodeURIComponent(id)}/alterations`, {
      method: "POST",
      body: JSON.stringify({ request, key }),
    }),
  window: () => call<PublicGift[]>("/api/window"),
};

/** The giver's own gifts, kept on this device so they can find the workshop page again. */
export const mine = {
  list(): { id: string; giverToken: string; recipientKey: string; recipient: string; at: number }[] {
    try {
      return JSON.parse(localStorage.getItem("onesie:mine") ?? "[]");
    } catch {
      return [];
    }
  },
  add(entry: { id: string; giverToken: string; recipientKey: string; recipient: string }) {
    const list = mine.list().filter((e) => e.id !== entry.id);
    list.unshift({ ...entry, at: Date.now() });
    localStorage.setItem("onesie:mine", JSON.stringify(list.slice(0, 20)));
  },
  get(id: string) {
    return mine.list().find((e) => e.id === id) ?? null;
  },
};

export function giftLink(id: string, recipientKey: string) {
  return `${location.origin}/g/${id}?k=${encodeURIComponent(recipientKey)}`;
}
