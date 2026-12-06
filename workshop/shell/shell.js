const NS = "onesie:";

export const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(NS + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(NS + key, JSON.stringify(value));
    } catch {
      // Storage can be full or blocked (private mode); the app keeps working in memory.
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(NS + key);
    } catch {}
  },
};

export async function loadGift() {
  try {
    const res = await fetch(new URL("../gift.json", import.meta.url));
    return await res.json();
  } catch {
    return { title: "A small gift", recipient: "", from: "", accent: "#c2410c", summary: "" };
  }
}

function contrastInk(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.45 ? "#1c1915" : "#ffffff";
}

export const gift = await loadGift();

document.title = gift.title || "A small gift";
if (/^#[0-9a-f]{6}$/i.test(gift.accent || "")) {
  document.documentElement.style.setProperty("--accent", gift.accent);
  document.documentElement.style.setProperty("--accent-ink", contrastInk(gift.accent));
}

const header = document.getElementById("gift-header");
if (header) {
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = gift.recipient ? `Made for ${gift.recipient}` : "Made for you";
  const from = document.createElement("span");
  from.textContent = gift.from ? `with love, ${gift.from}` : "";
  header.replaceChildren(tag, from);
}
