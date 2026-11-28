/** 共有文と記録（localStorage）。文字だけ。個人情報は保存しない。通信・れんしゅうは記録しない。 */
import { S, shareText, windText } from "./strings.mjs";

const PREFIX = "yakyu-taisen:";
export const STORAGE_MUTED = PREFIX + "muted";
export const STORAGE_LEFTY = PREFIX + "lefty";
export const STORAGE_LEVEL = PREFIX + "level";
export const STORAGE_HOME = PREFIX + "home";
export const STORAGE_SOLO = PREFIX + "solo:";
const KEEP_DAYS = 14;

export function getJstDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const pick = (t) => Number(parts.find((p) => p.type === t)?.value);
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    year,
    month,
    day,
    iso,
    label: `${month}月${day}日`,
    seed: `${PREFIX}${iso}`,
  };
}

export function hash01(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function windFromSeed(seed) {
  const u = hash01(`${seed}:wind`);
  return (u * 2 - 1) * 0.8;
}

export function windKind(w) {
  if (w > 0.25) return "tail";
  if (w < -0.25) return "head";
  return "calm";
}

export function todayWind(now) {
  const d = getJstDate(now);
  const w = windFromSeed(d.seed);
  const kind = windKind(w);
  return { ...d, wind: w, kind, text: windText(kind) };
}

export function sharePageUrl(loc = globalThis.location) {
  if (!loc || loc.protocol === "file:" || !loc.origin || loc.origin === "null") return "";
  let path = String(loc.pathname || "/").replace(/\/index\.html$/i, "/");
  if (!path) path = "/";
  return `${loc.origin}${path}`;
}

export function tweetShareUrl({ text, url = "" }) {
  const p = new URLSearchParams();
  if (text) p.set("text", text);
  if (url) p.set("url", url);
  return `https://twitter.com/intent/tweet?${p.toString()}`;
}

export function lineShareUrl({ text, url = "" }) {
  return `https://line.me/R/share?text=${encodeURIComponent([text, url].filter(Boolean).join("\n"))}`;
}

export function makeShareMessage(opts) {
  return shareText(opts);
}

function safe(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function storageAvailable(storage = globalThis.localStorage) {
  return safe(() => {
    if (!storage) return false;
    const k = PREFIX + "probe";
    storage.setItem(k, "1");
    storage.removeItem(k);
    return true;
  }, false);
}

export function loadMuted(storage = globalThis.localStorage) {
  return safe(() => storage.getItem(STORAGE_MUTED) === "1", false);
}
export function saveMuted(v, storage = globalThis.localStorage) {
  safe(() => storage.setItem(STORAGE_MUTED, v ? "1" : "0"));
}
export function loadLefty(storage = globalThis.localStorage) {
  return safe(() => storage.getItem(STORAGE_LEFTY) === "1", false);
}
export function saveLefty(v, storage = globalThis.localStorage) {
  safe(() => storage.setItem(STORAGE_LEFTY, v ? "1" : "0"));
}
export function loadAiLevel(storage = globalThis.localStorage) {
  const v = safe(() => storage.getItem(STORAGE_LEVEL), null);
  return v === "novice" || v === "mid" || v === "skilled" ? v : "mid";
}
export function saveAiLevel(v, storage = globalThis.localStorage) {
  safe(() => storage.setItem(STORAGE_LEVEL, v));
}
export function loadHomePref(storage = globalThis.localStorage) {
  const v = safe(() => storage.getItem(STORAGE_HOME), null);
  return v === "away" ? "away" : "home";
}
export function saveHomePref(v, storage = globalThis.localStorage) {
  safe(() => storage.setItem(STORAGE_HOME, v === "away" ? "away" : "home"));
}

function emptySolo() {
  return { w: 0, maxMargin: 0, days: {} };
}

export function loadSolo(level, storage = globalThis.localStorage) {
  const raw = safe(() => storage.getItem(STORAGE_SOLO + level), null);
  const d = safe(() => JSON.parse(raw), null);
  if (!d || typeof d !== "object") return emptySolo();
  const n = (x) => (Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  const days = {};
  if (d.days && typeof d.days === "object") {
    for (const [k, v] of Object.entries(d.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object") continue;
      days[k] = { w: n(v.w), score: n(v.score) };
    }
  }
  return { w: n(d.w), maxMargin: n(d.maxMargin), days };
}

function trimDays(days, todayIso) {
  const keys = Object.keys(days).sort();
  const today = Date.parse(todayIso + "T00:00:00+09:00");
  for (const k of keys) {
    const t = Date.parse(k + "T00:00:00+09:00");
    if (!Number.isFinite(today) || !Number.isFinite(t) || today - t > KEEP_DAYS * 86400000) delete days[k];
  }
  const left = Object.keys(days).sort();
  while (left.length > KEEP_DAYS) delete days[left.shift()];
  return days;
}

/**
 * ひとりの試合だけ記録する。通信・れんしゅうは呼ばないこと。
 * verdict: "win"|"lose"|"draw"。mine は自分の得点、margin は勝ちの点差。
 * dateKey は終了時の日付 YYYY-MM-DD。
 */
export function saveSolo(level, { verdict, mine, margin, dateKey }, storage = globalThis.localStorage) {
  const cur = loadSolo(level, storage);
  if (verdict === "win") {
    cur.w++;
    const m = Number.isFinite(margin) ? Math.max(0, Math.floor(margin)) : 0;
    if (m > cur.maxMargin) cur.maxMargin = m;
  }
  const key = dateKey || getJstDate().iso;
  const rec = cur.days[key] || { w: 0, score: 0 };
  if (verdict === "win") rec.w++;
  const sc = Number.isFinite(mine) ? Math.max(0, Math.floor(mine)) : 0;
  if (sc > rec.score) rec.score = sc;
  cur.days[key] = rec;
  trimDays(cur.days, key);
  safe(() => storage.setItem(STORAGE_SOLO + level, JSON.stringify(cur)));
  return cur;
}

export { S, shareText };
