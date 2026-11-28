// 通信メッセージの形（DESIGN §6.3）。JSON 文字列で送る。ここは「形」の検査だけを受け持つ。
// 中身の範囲（狙い・リリース・指紋など）の検査は pitch-session が行う（違反は invalid で中断）。
//
// 受け取った文字列が壊れている・大きすぎる・種類が未知・項目の型が違う → parse は { ok:false } を返す
// （呼び出し側は黙って捨てる。状態は変えない）。未知の項目は取り除く。
//
// 共通項目は設計どおり `v`（山車押しは st.v とぶつかるため pv にしたが、こちらは st を使わない）。

export const PROTO_V = 1;
export const MAX_MSG_BYTES = 4096;

/** 時間の決まり（ms）。DESIGN §6.6。 */
export const TIMEOUTS = Object.freeze({
  JOIN: 30000,          // T_JOIN: 相手が部屋に来るまで
  HELLO: 10000,         // T_HELLO: 入室から hello / start / ack / 時計あわせがそろうまで
  HEARTBEAT: 2000,      // T_HEARTBEAT: ping の間隔
  SILENCE: 6000,        // 3回ぶん音沙汰なしで「切れた」と見なす
  RESUME: 25000,        // T_RESUME: 切れたあと戻ってくるのを待つ
  PITCH: 12000,         // T_PITCH: 投手が wind / 自動ボールを出すまで（主に play 側）
  RELEASE: 2200,        // T_RELEASE: wind から throw まで（主に play 側）
  RESOLVE: 5000,        // T_RESOLVE: throw のあと swing または再送
  GO_LEAD: 280,         // T_GO_LEAD: at / begin.at の最短の余裕
  FIN_WAIT: 8000,       // T_FIN_WAIT: 最終球の res の突き合わせ
  LATE_THROW: 50,       // throw が at からこの時間を過ぎて着いたらやり直し
  SYNC_WAIT: 3000,      // host が、時計あわせの 8 回を待つ上限（3 回以上そろっていれば進める）
});

export const KINDS = Object.freeze([
  "hello", "start", "ack", "cs", "cr", "begin", "wind", "throw", "swing", "res",
  "ping", "pong", "sync", "rematch", "bye",
]);

export const BYE_REASONS = Object.freeze(["left", "desync", "invalid", "version", "timeout"]);

export const WAIT_KINDS = Object.freeze(["", "begin", "wind", "throw", "swing", "res"]);

export function byteLength(str) {
  // UTF-8 のバイト数（TextEncoder がなくても数えられる）
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c < 0xdc00) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

const isInt = (x, lo, hi) => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
const isNum = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const MATCH_ID = /^\d{8}$/;
const VER = /^[0-9A-Za-z._+:-]{1,64}$/;
const SEED = /^[0-9A-Za-z:_-]{1,40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const NONCE = /^[0-9A-Za-z]{8}$/;
const DIGEST = /^[0-9A-Za-z|_:-]{3,80}$/;
const BIG = 0x7fffffff;
const CLOCK_MAX = 1e15;

function parseHave(h) {
  if (!isObj(h)) return null;
  if (!isInt(h.n, -1, BIG)) return null;
  if (typeof h.w !== "string" || !WAIT_KINDS.includes(h.w)) return null;
  if (h.re !== undefined && h.re !== 0 && h.re !== 1) return null;
  return { n: h.n, w: h.w, re: h.re === 1 ? 1 : 0 };
}

// 各種類の検査。戻り値は「取り出した項目」か null。m の扱いは m で決める。
const SCHEMAS = {
  hello: { m: "opt", f: (o) => (typeof o.ver === "string" && VER.test(o.ver) ? { ver: o.ver } : null) },
  start: {
    m: "req",
    f: (o) => {
      if (typeof o.seed !== "string" || !SEED.test(o.seed)) return null;
      if (o.home !== "host") return null;
      if (typeof o.match !== "string" || !MATCH_ID.test(o.match)) return null;
      return { seed: o.seed, home: "host", match: o.match };
    },
  },
  ack: { m: "req", f: () => ({}) },
  cs: { m: "req", f: (o) => (isInt(o.i, 0, 63) && isNum(o.t0, 0, CLOCK_MAX) ? { i: o.i, t0: o.t0 } : null) },
  cr: { m: "req", f: (o) => (isInt(o.i, 0, 63) && isNum(o.t0, 0, CLOCK_MAX) && isNum(o.t1, 0, CLOCK_MAX) ? { i: o.i, t0: o.t0, t1: o.t1 } : null) },
  begin: { m: "req", f: (o) => (isNum(o.at, 0, CLOCK_MAX) ? { at: o.at } : null) },
  wind: {
    m: "req",
    f: (o) => (isInt(o.n, 0, BIG) && isNum(o.at, 0, CLOCK_MAX) && typeof o.h === "string" && HEX64.test(o.h)
      ? { n: o.n, at: o.at, h: o.h } : null),
  },
  throw: {
    m: "req",
    f: (o) => {
      if (!isInt(o.n, 0, BIG) || !isInt(o.typ, -9, 9)) return null;
      if (!isInt(o.ax, -10000, 10000) || !isInt(o.ay, -10000, 10000) || !isInt(o.q, -10000, 10000)) return null;
      if (typeof o.nonce !== "string" || !NONCE.test(o.nonce)) return null;
      if (!isNum(o.at, 0, CLOCK_MAX)) return null;
      return { n: o.n, typ: o.typ, ax: o.ax, ay: o.ay, q: o.q, nonce: o.nonce, at: o.at };
    },
  },
  swing: {
    m: "req",
    f: (o) => {
      if (!isInt(o.n, 0, BIG) || !isInt(o.t, -100000, 100000)) return null;
      if (!isInt(o.cx, -10000, 10000) || !isInt(o.cy, -10000, 10000)) return null;
      if (o.sw !== 0 && o.sw !== 1) return null;
      return { n: o.n, t: o.t, cx: o.cx, cy: o.cy, sw: o.sw };
    },
  },
  res: { m: "req", f: (o) => (isInt(o.n, 0, BIG) && typeof o.d === "string" && DIGEST.test(o.d) ? { n: o.n, d: o.d } : null) },
  ping: { m: "opt", f: (o) => (isInt(o.n, 0, BIG) ? { n: o.n } : null) },
  pong: { m: "opt", f: (o) => (isInt(o.n, 0, BIG) ? { n: o.n } : null) },
  sync: { m: "opt", f: (o) => { const h = parseHave(o.have); return h ? { have: h } : null; } },
  rematch: { m: "req", f: (o) => (typeof o.want === "boolean" ? { want: o.want } : null) },
  bye: { m: "opt", f: (o) => (BYE_REASONS.includes(o.why) ? { why: o.why } : null) },
};

/** 受信した文字列を検査する。{ ok:true, msg } か { ok:false, why }。例外は投げない。 */
export function parse(raw) {
  try {
    if (typeof raw !== "string") return { ok: false, why: "type" };
    if (raw.length > MAX_MSG_BYTES || byteLength(raw) > MAX_MSG_BYTES) return { ok: false, why: "size" };
    let o;
    try { o = JSON.parse(raw); } catch { return { ok: false, why: "json" }; }
    if (!isObj(o)) return { ok: false, why: "shape" };
    const k = o.k;
    if (typeof k !== "string" || !Object.prototype.hasOwnProperty.call(SCHEMAS, k)) return { ok: false, why: "kind" };
    // hello だけは版が違っても読む（バージョン違いを知らせるため）。ほかは版が合わなければ捨てる。
    if (k === "hello") {
      if (!isInt(o.v, 0, 9999)) return { ok: false, why: "v" };
    } else if (o.v !== PROTO_V) return { ok: false, why: "v" };
    const sc = SCHEMAS[k];
    let m = "";
    if (o.m === undefined || o.m === "") {
      if (sc.m === "req") return { ok: false, why: "m" };
    } else if (typeof o.m === "string" && MATCH_ID.test(o.m)) m = o.m;
    else return { ok: false, why: "m" };
    const body = sc.f(o);
    if (!body) return { ok: false, why: "fields" };
    return { ok: true, msg: { v: o.v, k, m, ...body } };
  } catch {
    return { ok: false, why: "error" };
  }
}

/** 送る文字列を作る。 */
export function encode(k, m, body = {}) {
  const o = { v: PROTO_V, k };
  if (m) o.m = m;
  return JSON.stringify({ ...o, ...body });
}
