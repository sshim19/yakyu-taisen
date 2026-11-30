// 1球ごとのセッション（DESIGN §6, §12 の契約）。1つの対戦相手との1試合ずつの進行を受け持つ。
// エンジンには依存しない（resolve / fingerprint は play 側が呼ぶ）。
//
//   const s = createPitchSession({ transport, role: "host"|"guest", now, setTimer, clearTimer, ver, random });
//
// 流れ（§6.4）: start → ack → cs×8 / cr → begin(at) → 1球ごと wind(commit) → throw(reveal) → swing → res。
// throw が at+50ms を過ぎて着いたら同じ n をやり直す（最大 2 回）。切れても勝ちは出さない。

import { PROTO_V, TIMEOUTS, parse, encode } from "./protocol.mjs";
import { createClockSync, hostToGuest, SYNC_SAMPLES, SYNC_INTERVAL_MS } from "./clock-sync.mjs";
import { pitchCommit, pitchVerify } from "./sha256.mjs";

const STATES = ["connecting", "waiting", "ready", "playing", "lost", "closed"];
const MIN_SYNC_SAMPLES = 3;
const MAX_RETRIES = 2;

// 範囲（§6.7）。ax,ay は拡張ゾーン（×1000）。q は [0,1]。cx,cy は [-0.6, 1.6]。t は [-200, T+300]。
const AX_LO = -500, AX_HI = 1500;
const AY_LO = -500, AY_HI = 1500;
const Q_LO = 0, Q_HI = 1000;
const C_LO = -600, C_HI = 1600;
const T_LO = -200, T_HI = 2200; // 最長の飛行（カーブ 1.476s）+ SWING_GRACE 0.245s + 余裕。P5 で T を延ばしたあとも見逃しの tMs が通るように
const TYP_OK = new Set([0, 1, 2, 3, 9]);

function defaultRandom() {
  const g = globalThis.crypto;
  if (g && g.getRandomValues) {
    const a = new Uint32Array(1);
    g.getRandomValues(a);
    return a[0] / 0x100000000;
  }
  return Math.random();
}

const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function makeNonce(random) {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALNUM[Math.floor(random() * ALNUM.length) % ALNUM.length];
  return s;
}

function emptyPitch(n) {
  return {
    n,
    retries: 0,
    wind: null,          // { h, atHost, mine }
    thr: null,           // { typ, ax, ay, q, nonce, atHost, mine, timely }
    swing: null,         // { t, cx, cy, sw, mine }
    myD: null,
    theirD: null,
    resolved: false,
    retryArmed: false,
    pendingThrow: null,
  };
}

export function createPitchSession(opts) {
  const { transport, role, now: nowRaw, setTimer, clearTimer } = opts;
  if (role !== "host" && role !== "guest") throw new Error("role must be host or guest");
  const isHost = role === "host";
  const now = () => Math.round(nowRaw());
  const ver = opts.ver ?? "dev";
  const random = opts.random ?? defaultRandom;
  const T = { ...TIMEOUTS, ...(opts.timeouts || {}) };

  // ---- 小さなイベント発信 ----
  const handlers = {};
  const handlerErrors = [];
  // begin / wind / throw（と start）は「いまの分」を覚え、あとから on した側にも1回渡す
  const sticky = { start: null, begin: null, wind: null, throw: null };
  const on = (ev, fn) => {
    (handlers[ev] ||= new Set()).add(fn);
    if (ev in sticky && sticky[ev]) {
      const payload = sticky[ev];
      queueMicrotask(() => {
        if (handlers[ev].has(fn) && sticky[ev] === payload) {
          try { fn(payload); } catch (e) { handlerErrors.push(e); }
        }
      });
    }
    return () => handlers[ev].delete(fn);
  };
  const emit = (ev, payload) => {
    if (ev === "start") { sticky.start = payload; sticky.begin = null; sticky.wind = null; sticky.throw = null; }
    else if (ev === "begin") sticky.begin = payload;
    else if (ev === "wind") { sticky.wind = payload; sticky.throw = null; }
    else if (ev === "throw") sticky.throw = payload;
    else if (ev === "resolved") { sticky.wind = null; sticky.throw = null; }
    for (const fn of [...(handlers[ev] || [])]) {
      try { fn(payload); } catch (e) { handlerErrors.push(e); }
    }
  };

  // ---- 状態 ----
  let state = isHost ? "waiting" : "connecting";
  let closed = false;
  let peerId = null;
  const knownPeers = new Set();
  const helloSentTo = new Set();
  let lastHeard = now();
  let silent = false;
  let linkGone = false;
  let needSync = false;
  let pingN = 0;
  const pingSent = new Map();
  const rtts = [];

  let matchId = null;
  let seed = "";
  let ackReceived = false;
  let startSentAt = 0;
  let csSeen = new Set();
  let beginSent = false;
  let beginAt = null;             // host 時計
  let beginLocal = null;
  let pendingBegin = null;
  let csSentAt = [];
  let csGot = new Set();
  const sync = createClockSync();
  let lastResolved = -1;
  let cur = emptyPitch(0);
  let ended = false;
  let myRematch = false;
  let theirRematch = false;
  let gameOver = false;

  const resetMatch = () => {
    cancelAll();
    sticky.start = null; sticky.begin = null; sticky.wind = null; sticky.throw = null;
    matchId = null; seed = ""; ackReceived = false; csSeen = new Set();
    beginSent = false; beginAt = null; beginLocal = null; pendingBegin = null;
    csSentAt = []; csGot = new Set(); sync.reset();
    lastResolved = -1; cur = emptyPitch(0);
    ended = false; myRematch = false; theirRematch = false; gameOver = false;
  };

  // ---- タイマー ----
  const timers = new Map();
  const waits = new Map();
  const arm = (name, ms, fn) => {
    disarm(name);
    timers.set(name, setTimer(() => { timers.delete(name); if (!closed) fn(); }, Math.max(0, ms)));
  };
  const disarm = (name) => {
    if (timers.has(name)) { clearTimer(timers.get(name)); timers.delete(name); }
  };
  const armWait = (name, ms, fn) => {
    waits.set(name, { ms, fn });
    if (!linkGone) arm(name, ms, () => { waits.delete(name); fn(); });
  };
  const disarmWait = (name) => { waits.delete(name); disarm(name); };
  const suspendWaits = () => { for (const n of waits.keys()) disarm(n); };
  const resumeWaits = () => {
    for (const [n, w] of waits) arm(n, w.ms, () => { waits.delete(n); w.fn(); });
  };
  const MATCH_TIMERS = [
    "start-ack", "sync-total", "sync-wait", "await-start", "await-begin", "begin-resolve", "cs",
    "late-throw", "await-swing", "await-res", "retry-wind",
  ];
  function cancelAll() {
    for (const n of MATCH_TIMERS) disarmWait(n);
    disarm("late-throw");
  }
  function cancelPitchTimers() {
    disarmWait("late-throw"); disarm("late-throw");
    disarmWait("await-swing"); disarmWait("await-res"); disarmWait("retry-wind");
  }

  // ---- 送信 ----
  const sendRaw = (str) => {
    if (closed) return;
    try { transport.send(str); } catch { /* 送れなくても進行は止めない（再接続の sync で取り戻す） */ }
  };
  const send = (k, body, withM = true) => {
    if (peerId === null && k !== "hello") return;
    sendRaw(encode(k, withM ? matchId : "", body));
  };
  const sendHello = () => {
    sendRaw(JSON.stringify({ v: PROTO_V, k: "hello", ver, ...(matchId ? { m: matchId } : {}) }));
  };

  // ---- 時計 ----
  function noteRtt(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    rtts.push(ms);
    if (rtts.length > 8) rtts.shift();
  }
  const minRtt = () => (rtts.length ? Math.min(...rtts) : null);
  const theta = () => (isHost ? 0 : (sync.best() ? sync.best().theta : null));
  function toHost(localMs) {
    if (isHost) return localMs;
    const th = theta();
    return th == null ? localMs : Math.round(localMs + th);
  }
  function toLocal(hostMs) {
    if (isHost) return hostMs;
    const th = theta();
    return th == null ? hostMs : Math.round(hostToGuest(hostMs, th));
  }

  // ---- 状態の切り替え ----
  const setState = (s) => {
    if (state === s) return;
    state = s;
    emit("state", s);
  };
  const idleState = () => (closed ? "closed" : matchId && !ended ? "playing" : "ready");

  function closeSession(reason, { notify } = {}) {
    if (closed) return;
    if (notify && peerId !== null) {
      try { transport.send(encode("bye", "", { why: notify })); } catch { /* 無視 */ }
    }
    closed = true;
    sticky.start = null; sticky.begin = null; sticky.wind = null; sticky.throw = null;
    for (const id of timers.values()) clearTimer(id);
    timers.clear();
    waits.clear();
    state = "closed";
    emit("state", "closed");
    if (reason) emit("abort", { reason });
    try { transport.close(); } catch { /* 無視 */ }
  }
  const abort = (reason) => closeSession(reason, { notify: reason === "left" ? undefined : reason });

  // ---- 相手との結びつき ----
  function connected() {
    disarm("join");
    disarm("hello");
    const resumed = linkGone || silent || state === "lost";
    linkGone = false;
    silent = false;
    disarm("resume");
    if (matchId) {
      needSync = true;
      sendSync();
      resumeWaits();
      if (!isHost && beginLocal === null && pendingBegin === null) {
        send("ack", {});
        startSampling();
      }
      maybeRetryStaleThrow();
      if (resumed) { setState(idleState()); emit("resumed"); }
      else setState(idleState());
    } else {
      setState("ready");
      if (!isHost) {
        armWait("await-start", T.HELLO, () => abort("timeout"));
        send("sync", { have: buildHave() }, false);
      }
    }
  }

  function enterLost(sinceMs, byLeave) {
    if (closed) return;
    if (byLeave) { linkGone = true; suspendWaits(); }
    if (state !== "lost") {
      if (matchId || state === "ready") {
        setState("lost");
        emit("lost", { sinceMs });
      }
    }
    arm("resume", Math.max(0, T.RESUME - sinceMs), () => abort("timeout"));
  }

  function onPeerJoin(pid) {
    knownPeers.add(pid);
    helloSentTo.add(pid);
    sendHello();
    if (peerId === null && !matchId) arm("hello", T.HELLO, () => abort("timeout"));
  }

  function onPeerLeave(pid) {
    knownPeers.delete(pid);
    helloSentTo.delete(pid);
    if (pid !== peerId) return;
    peerId = null;
    if (closed) return;
    if (matchId) {
      enterLost(0, true);
    } else {
      silent = false;
      disarmWait("await-start");
      disarm("hello");
      setState(isHost ? "waiting" : "connecting");
      arm("join", T.JOIN, () => abort("timeout"));
    }
  }

  function handleHello(pid, msg) {
    if (closed) return;
    if (peerId !== null && pid !== peerId) {
      if (!(silent && matchId && msg.m === matchId)) return; // 3人目は無視
    }
    if (peerId === null && matchId && msg.m !== matchId) {
      if (!(isHost && !ackReceived && msg.m === "")) return;
    }
    if (msg.v !== PROTO_V || msg.ver !== ver) { abort("version"); return; }
    const first = peerId !== pid;
    peerId = pid;
    lastHeard = now();
    if (!helloSentTo.has(pid)) { helloSentTo.add(pid); sendHello(); }
    if (first) connected();
    else if (silent) recovered();
  }

  function recovered() {
    silent = false;
    disarm("resume");
    if (state === "lost") { setState(idleState()); emit("resumed"); }
  }

  function onMessage(raw, pid) {
    if (closed) return;
    const p = parse(raw);
    if (!p.ok) return;
    const msg = p.msg;
    if (msg.k === "hello") { handleHello(pid, msg); return; }
    if (pid !== peerId || peerId === null) return;
    lastHeard = now();
    if (silent) recovered();
    dispatch(msg);
  }

  function dispatch(msg) {
    switch (msg.k) {
      case "ping": send("pong", { n: msg.n }, false); return;
      case "pong": {
        const at = pingSent.get(msg.n);
        if (at !== undefined) { pingSent.delete(msg.n); noteRtt(now() - at); }
        return;
      }
      case "bye": closeSession(msg.why === "left" ? "left" : msg.why); return;
      case "start": return onStart(msg);
      case "sync": return onSync(msg);
      default: break;
    }
    if (!matchId || msg.m !== matchId) return;
    switch (msg.k) {
      case "ack": return onAck();
      case "cs": return onCs(msg);
      case "cr": return onCr(msg);
      case "begin": return onBegin(msg);
      case "wind": return onWind(msg);
      case "throw": return onThrow(msg);
      case "swing": return onSwing(msg);
      case "res": return onRes(msg);
      case "rematch": return onRematchMsg(msg);
      default: return;
    }
  }

  // ---- 試合の開始 ----
  function startMatch(cfg) {
    if (!isHost || closed || state !== "ready" || matchId) return false;
    const s = cfg && cfg.seed;
    if (typeof s !== "string" || !/^[0-9A-Za-z:_-]{1,40}$/.test(s)) throw new Error("seed must be a short string");
    resetMatch();
    matchId = String(Math.floor(random() * 1e8)).padStart(8, "0");
    seed = s;
    setState("playing");
    emit("start", { matchId, seed, home: "host" });
    startSentAt = now();
    send("start", { seed, home: "host", match: matchId });
    armWait("start-ack", T.HELLO, () => abort("timeout"));
    return true;
  }

  function onStart(msg) {
    if (isHost) return;
    if (matchId && msg.m === matchId) { send("ack", {}); return; }
    if (matchId && !ended) return;
    resetMatch();
    matchId = msg.m; seed = msg.seed;
    disarmWait("await-start");
    setState("playing");
    emit("start", { matchId, seed, home: "host" });
    send("ack", {});
    armWait("await-begin", T.HELLO + T.SYNC_WAIT, () => abort("timeout"));
    startSampling();
  }

  function onAck() {
    if (!isHost || ackReceived) return;
    ackReceived = true;
    noteRtt(now() - startSentAt);
    disarmWait("start-ack");
    armWait("sync-total", T.HELLO, () => abort("timeout"));
    arm("sync-wait", T.SYNC_WAIT, () => { if (csSeen.size >= MIN_SYNC_SAMPLES) sendBegin(true); });
  }

  // ---- 時計あわせ ----
  function startSampling() {
    if (isHost || closed) return;
    sync.reset(); csSentAt = []; csGot = new Set();
    let i = 0;
    const step = () => {
      if (closed || beginLocal !== null || peerId === null) return;
      if (i >= SYNC_SAMPLES) return;
      const t0 = now();
      csSentAt[i] = t0;
      send("cs", { i, t0 });
      i++;
      if (i < SYNC_SAMPLES) arm("cs", SYNC_INTERVAL_MS, step);
    };
    step();
  }

  function onCs(msg) {
    if (!isHost) return;
    if (!ackReceived) onAck();
    send("cr", { i: msg.i, t0: msg.t0, t1: now() });
    if (msg.i < SYNC_SAMPLES) csSeen.add(msg.i);
    if (!beginSent && csSeen.size >= SYNC_SAMPLES) sendBegin(false);
  }

  function onCr(msg) {
    if (isHost) return;
    if (csSentAt[msg.i] !== msg.t0 || csGot.has(msg.i)) return;
    csGot.add(msg.i);
    const t3 = now();
    const s = sync.add(msg.t0, msg.t1, t3);
    if (s) noteRtt(s.rtt);
    if (pendingBegin !== null) resolveBegin();
  }

  // ---- begin ----
  function leadMs(extended) {
    const rtt = minRtt() ?? 300;
    return Math.max(T.GO_LEAD, rtt * 2.5 + 80) + (extended ? 400 : 0);
  }

  function sendBegin(extended) {
    if (!isHost || beginSent || closed || !matchId) return;
    beginSent = true;
    beginAt = now() + Math.round(leadMs(extended));
    disarmWait("sync-total");
    disarm("sync-wait");
    send("begin", { at: beginAt });
    fireBegin(beginAt);
  }

  function onBegin(msg) {
    if (isHost || beginLocal !== null || pendingBegin !== null) return;
    pendingBegin = msg.at;
    resolveBegin();
  }

  function resolveBegin() {
    if (pendingBegin === null || beginLocal !== null) return;
    const best = sync.best();
    if (!best) { arm("begin-resolve", T.HELLO, () => abort("timeout")); return; }
    disarm("begin-resolve");
    disarmWait("await-begin");
    disarm("cs");
    const at = Math.round(hostToGuest(pendingBegin, best.theta));
    beginAt = pendingBegin;
    pendingBegin = null;
    beginSent = true;
    fireBegin(at);
  }

  function fireBegin(atLocal) {
    beginLocal = atLocal;
    emit("begin", { atLocalMs: atLocal });
  }

  // ---- 範囲 ----
  function checkThrowFields(msg) {
    if (!TYP_OK.has(msg.typ)) return false;
    if (msg.typ === 9) {
      return msg.ax === 0 && msg.ay === 0 && msg.q === 0;
    }
    if (msg.ax < AX_LO || msg.ax > AX_HI || msg.ay < AY_LO || msg.ay > AY_HI) return false;
    if (msg.q < Q_LO || msg.q > Q_HI) return false;
    return true;
  }
  function checkSwingFields(msg) {
    if (msg.cx < C_LO || msg.cx > C_HI || msg.cy < C_LO || msg.cy > C_HI) return false;
    if (msg.t < T_LO || msg.t > T_HI) return false;
    return true;
  }

  function waitingKind() {
    if (!matchId) return "";
    if (beginLocal === null && pendingBegin === null && !beginSent) return "begin";
    if (cur.resolved || ended) return "";
    if (!cur.thr || !cur.thr.timely) {
      if (!cur.wind) return "wind";
      return "throw";
    }
    if (!cur.swing) return "swing";
    if (cur.theirD === null) return "res";
    return "";
  }

  // ---- wind / throw / swing / res ----
  function ensurePitch(n) {
    if (n === cur.n) return true;
    if (n === lastResolved + 1 && cur.resolved) {
      cur = emptyPitch(n);
      return true;
    }
    return n === cur.n;
  }

  function sendWind({ n, atMs, h }) {
    if (closed || !matchId || ended || peerId === null) return false;
    if (!Number.isInteger(n) || n < 0) return false;
    if (n < lastResolved + 1) return false;
    if (n > lastResolved + 1 && !(cur.n === n)) return false;
    if (typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h)) return false;
    if (!Number.isFinite(atMs)) return false;
    if (n === lastResolved + 1 && (cur.resolved || cur.n !== n)) cur = emptyPitch(n);
    if (cur.n !== n) return false;
    const atHost = toHost(Math.round(atMs));
    cur.wind = { h, atHost, mine: true };
    cur.thr = null; cur.swing = null; cur.myD = null; cur.theirD = null; cur.resolved = false; cur.retryArmed = false;
    send("wind", { n, at: atHost, h });
    emit("wind", { n, atLocalMs: Math.round(atMs) });
    armLateCheck(atHost);
    return true;
  }

  function onWind(msg) {
    if (ended) return;
    if (msg.n <= lastResolved) return;
    if (msg.n > lastResolved + 1 && msg.n !== cur.n) { abort("invalid"); return; }
    if (msg.n === lastResolved + 1 && (cur.resolved || cur.n !== msg.n)) cur = emptyPitch(msg.n);
    if (cur.n !== msg.n) { abort("invalid"); return; }
    // 同じ n の新しい wind（やり直し、または未着の再送）
    const same = cur.wind && cur.wind.h === msg.h && cur.wind.atHost === msg.at;
    if (same) return;
    // 古い wind（やり直し前の遅延）は捨てる
    if (cur.wind && msg.at < cur.wind.atHost) return;
    // すでに有効な throw がある球へ、より新しい at の wind が来たときだけやり直しとして受け入れる
    if (cur.thr && cur.thr.timely && cur.wind && msg.at !== cur.wind.atHost) {
      cur.swing = null; cur.myD = null; cur.theirD = null;
    }
    cur.wind = { h: msg.h, atHost: msg.at, mine: false };
    if (!(cur.thr && cur.thr.atHost === msg.at && cur.thr.timely)) {
      cur.thr = null;
    }
    cur.resolved = false; cur.retryArmed = false;
    emit("wind", { n: msg.n, atLocalMs: toLocal(msg.at) });
    armLateCheck(msg.at);
    if (cur.pendingThrow && cur.pendingThrow.n === msg.n) {
      const held = cur.pendingThrow;
      cur.pendingThrow = null;
      onThrow(held);
    }
  }

  function armLateCheck(atHost) {
    const atLocal = toLocal(atHost);
    const due = atLocal + T.LATE_THROW - now();
    arm("late-throw", due, () => {
      if (closed || cur.resolved) return;
      if (cur.thr && cur.thr.timely) return;
      // 未着のまま at+50 を過ぎた → やり直し（投手なら新しい wind を出す）
      requestRetry();
    });
  }

  function sendThrow({ n, typ, ax, ay, q, nonce, atMs }) {
    if (closed || !matchId || ended || peerId === null) return false;
    // 自動ボール（typ=9）は wind なしで次の球へ進む（直前の球が確定していること）
    if (typ === 9 && Number.isInteger(n) && n === lastResolved + 1 && cur.n !== n && (cur.resolved || cur.n === lastResolved)) cur = emptyPitch(n);
    if (!Number.isInteger(n) || n !== cur.n) return false;
    const body = {
      n,
      typ: typ | 0,
      ax: Math.round(ax),
      ay: Math.round(ay),
      q: Math.round(q),
      nonce: String(nonce),
      at: toHost(Math.round(atMs ?? (cur.wind ? toLocal(cur.wind.atHost) : now()))),
    };
    if (!checkThrowFields(body)) return false;
    if (body.typ !== 9) {
      if (!cur.wind || !pitchVerify(cur.wind.h, body.typ, body.ax, body.ay, body.nonce)) return false;
    }
    cur.thr = { ...body, atHost: body.at, mine: true, timely: true };
    send("throw", body);
    emit("throw", { n, typ: body.typ, ax: body.ax, ay: body.ay, q: body.q, atLocalMs: toLocal(body.at) });
    // 自動の球（typ=9）も打者が振れる。swing（見逃しを含む）を待つ
    armWait("await-swing", T.RESOLVE, () => onSwingTimeout());
    return true;
  }

  function onThrow(msg) {
    if (ended) return;
    if (msg.n <= lastResolved) return;
    if (msg.n !== cur.n && msg.n !== lastResolved + 1) { abort("invalid"); return; }
    if (msg.n === lastResolved + 1 && cur.n !== msg.n) {
      if (cur.resolved || cur.n === lastResolved) cur = emptyPitch(msg.n);
    }
    if (msg.n !== cur.n) { abort("invalid"); return; }
    if (!checkThrowFields(msg)) { abort("invalid"); return; }
    if (cur.thr && cur.thr.nonce === msg.nonce && cur.thr.typ === msg.typ) return; // 重複
    if (msg.typ !== 9) {
      if (!cur.wind) {
        // wind より先に届いた throw は保留し、wind が来てから照合する（入れ替わり配送）。
        cur.pendingThrow = msg;
        return;
      }
      if (cur.wind.atHost !== msg.at && Math.abs(cur.wind.atHost - msg.at) > 1) {
        // 古い throw（やり直し前）は捨てる
        return;
      }
      if (!pitchVerify(cur.wind.h, msg.typ, msg.ax, msg.ay, msg.nonce)) { abort("invalid"); return; }
    }
    const atLocal = toLocal(msg.at);
    const late = now() > atLocal + T.LATE_THROW;
    if (late) {
      cur.thr = { typ: msg.typ, ax: msg.ax, ay: msg.ay, q: msg.q, nonce: msg.nonce, atHost: msg.at, mine: false, timely: false };
      requestRetry();
      return;
    }
    cur.thr = { typ: msg.typ, ax: msg.ax, ay: msg.ay, q: msg.q, nonce: msg.nonce, atHost: msg.at, mine: false, timely: true };
    disarm("late-throw");
    emit("throw", { n: msg.n, typ: msg.typ, ax: msg.ax, ay: msg.ay, q: msg.q, atLocalMs: atLocal });
  }

  function onSwingTimeout() {
    if (closed || cur.resolved || !cur.thr) return;
    // 打者は見逃しを決めているはず。再送を求め、それでも無ければ切断へ。
    sendSync();
    armWait("await-swing", T.RESOLVE, () => abort("timeout"));
  }

  function requestRetry() {
    if (closed || cur.resolved || ended) return;
    if (cur.retryArmed) return; // 同じ球で二重に数えない
    if (cur.retries >= MAX_RETRIES) { abort("timeout"); return; }
    // 投手側（wind を出した側、または throw を出した側）が新しい wind を出す。
    const iAmPitcher = !!(cur.wind && cur.wind.mine) || !!(cur.thr && cur.thr.mine);
    cur.retryArmed = true;
    cur.retries += 1;
    const prev = cur.thr && cur.thr.timely !== false && cur.thr.typ != null ? cur.thr : (cur.thr || null);
    cur.wind = null;
    cur.thr = null;
    cur.swing = null;
    cur.myD = null;
    cur.theirD = null;
    cancelPitchTimers();
    emit("retry", { n: cur.n, attempt: cur.retries });
    sendSync(); // 打者側は「wind 待ち」を伝え、投手にやり直しを促す
    if (iAmPitcher && prev && prev.typ != null) {
      if (prev.typ === 9) {
        const atMs = now() + Math.round(Math.max(T.GO_LEAD, (minRtt() ?? 300) * 2.5 + 80));
        sendThrow({ n: cur.n, typ: 9, ax: 0, ay: 0, q: 0, nonce: makeNonce(random), atMs });
      } else autoRetryThrow(prev);
    }
  }

  function autoRetryThrow(prev) {
    const nonce = makeNonce(random);
    const h = pitchCommit(prev.typ, prev.ax, prev.ay, nonce);
    const atLocal = now() + Math.round(Math.max(T.GO_LEAD, (minRtt() ?? 300) * 2.5 + 80));
    sendWind({ n: cur.n, atMs: atLocal, h });
    // throw は at より前に出す（すぐ送ってよい）
    sendThrow({ n: cur.n, typ: prev.typ, ax: prev.ax, ay: prev.ay, q: prev.q, nonce, atMs: atLocal });
  }

  function sendSwing({ n, tMs, cx, cy, sw }) {
    if (closed || !matchId || ended || peerId === null) return false;
    if (!Number.isInteger(n) || n !== cur.n) return false;
    const body = { n, t: Math.round(tMs), cx: Math.round(cx), cy: Math.round(cy), sw: sw ? 1 : 0 };
    if (!checkSwingFields(body)) return false;
    if (!cur.thr || !cur.thr.timely) return false;
    cur.swing = { t: body.t, cx: body.cx, cy: body.cy, sw: body.sw, mine: true };
    send("swing", body);
    emit("swing", { n, tMs: body.t, cx: body.cx, cy: body.cy, sw: body.sw });
    return true;
  }

  function onSwing(msg) {
    if (ended) return;
    if (msg.n <= lastResolved) return;
    if (msg.n !== cur.n) return; // まだ throw 前の swing は無視（再送で取り返す）
    if (!checkSwingFields(msg)) { abort("invalid"); return; }
    if (cur.swing && cur.swing.t === msg.t && cur.swing.cx === msg.cx && cur.swing.cy === msg.cy && cur.swing.sw === msg.sw) return;
    if (!cur.thr || !cur.thr.timely) return; // まだ有効な throw がない
    cur.swing = { t: msg.t, cx: msg.cx, cy: msg.cy, sw: msg.sw, mine: false };
    disarmWait("await-swing");
    emit("swing", { n: msg.n, tMs: msg.t, cx: msg.cx, cy: msg.cy, sw: msg.sw });
  }

  function sendRes({ n, d }) {
    if (closed || !matchId || ended || peerId === null) return false;
    if (!Number.isInteger(n) || n !== cur.n) return false;
    if (typeof d !== "string" || !/^[0-9A-Za-z|_:-]{3,80}$/.test(d)) return false;
    cur.myD = d;
    send("res", { n, d });
    if (cur.theirD === null) armWait("await-res", T.FIN_WAIT, () => abort("timeout"));
    checkResolved();
    return true;
  }

  function onRes(msg) {
    if (ended) return;
    if (msg.n <= lastResolved) return;
    if (msg.n !== cur.n) return;
    if (cur.theirD !== null) {
      if (cur.theirD !== msg.d) abort("desync");
      return;
    }
    cur.theirD = msg.d;
    checkResolved();
  }

  function checkResolved() {
    if (cur.resolved || cur.myD === null || cur.theirD === null) return;
    if (cur.myD !== cur.theirD) { abort("desync"); return; }
    cur.resolved = true;
    lastResolved = cur.n;
    disarmWait("await-res");
    cancelPitchTimers();
    emit("resolved", { n: cur.n, d: cur.myD });
  }

  // 再開時: throw が未着のまま at を過ぎていた球はやり直し
  function maybeRetryStaleThrow() {
    if (!matchId || ended || cur.resolved) return;
    if (!cur.wind) return;
    const atLocal = toLocal(cur.wind.atHost);
    if (now() > atLocal + T.LATE_THROW && (!cur.thr || !cur.thr.timely)) requestRetry();
  }

  // ---- もう一度 ----
  function rematch() {
    if (closed || !matchId || myRematch) return false;
    myRematch = true;
    ended = true;
    send("rematch", { want: true });
    maybeRematch();
    return true;
  }
  function onRematchMsg(msg) {
    if (msg.want === false) { closeSession("left"); return; }
    theirRematch = true;
    ended = true;
    maybeRematch();
  }
  function maybeRematch() {
    if (!myRematch || !theirRematch) return;
    resetMatch();
    setState("ready");
    emit("rematch");
    if (!isHost) armWait("await-start", T.HELLO, () => abort("timeout"));
  }

  // ---- つなぎ直し（sync）----
  function buildHave(re = 0) {
    return { n: lastResolved, w: waitingKind(), re };
  }
  function sendSync(re = 0) { if (matchId && peerId !== null) send("sync", { have: buildHave(re) }); }

  function onSync(msg) {
    if (!matchId || (msg.m !== "" && msg.m !== matchId)) return;
    if (msg.m !== "") needSync = false;
    const have = msg.have;
    if (!have.re && msg.m !== "") sendSync(1);
    if (myRematch) send("rematch", { want: true });
    if (isHost) {
      if (have.w === "begin" || (have.n < 0 && !beginSent && have.w === "begin")) {
        /* start より前 */ 
      }
      if (!beginSent && have.w === "begin") { /* まだ */ }
      if (!ackReceived && have.n === -1) send("start", { seed, home: "host", match: matchId });
      // start を持っていない（n が -1 で begin 待ちでも start 未着）
      if (have.w === "begin" && beginSent) send("begin", { at: beginAt });
      if (!beginSent && seed) send("start", { seed, home: "host", match: matchId });
    } else if (have.w === "begin" || (matchId && !beginLocal)) {
      if (matchId) send("ack", {});
    }
    // 足りない球を再送
    resendFor(have);
  }

  function resendFor(have) {
    if (ended || !cur) return;
    // 相手の最後の確定がこちらより遅れているとき、確定済みは play が覚えているので、
    // いまの球だけ再送する。
    if (have.n > lastResolved) return;
    if (have.n < lastResolved) {
      // 相手が古い。いまの球（lastResolved）の res は既に cur が次に進んでいる可能性。
      // 直前の指紋は sticky に残していないので、相手が同じ入力から再計算するのを待つ。
    }
    if (cur.n !== lastResolved + 1 && !cur.resolved) return;
    const needWind = have.w === "wind" || (have.n === lastResolved && have.w === "wind");
    const needThrow = have.w === "throw";
    const needSwing = have.w === "swing";
    const needRes = have.w === "res";
    // 相手が wind 待ちで、こちらはすでに throw 済みで at が過ぎている → やり直し
    if (needWind && cur.thr && cur.wind && now() > toLocal(cur.wind.atHost) + T.LATE_THROW) {
      requestRetry();
      return;
    }
    if (needWind && cur.wind && cur.wind.mine) send("wind", { n: cur.n, at: cur.wind.atHost, h: cur.wind.h });
    if ((needThrow || needWind) && cur.thr && cur.thr.mine && cur.thr.timely) {
      const t = cur.thr;
      send("throw", { n: cur.n, typ: t.typ, ax: t.ax, ay: t.ay, q: t.q, nonce: t.nonce, at: t.atHost });
    }
    if (needSwing && cur.swing && cur.swing.mine) {
      send("swing", { n: cur.n, t: cur.swing.t, cx: cur.swing.cx, cy: cur.swing.cy, sw: cur.swing.sw });
    }
    if (needRes && cur.myD !== null) send("res", { n: cur.n, d: cur.myD });
    if (have.w === "begin" && beginSent && isHost) send("begin", { at: beginAt });
  }

  // ---- 心拍 ----
  function tick() {
    if (closed) return;
    arm("heartbeat", T.HEARTBEAT, tick);
    if (peerId !== null) {
      const n = pingN++ & 0x7fffffff;
      pingSent.set(n, now());
      if (pingSent.size > 16) pingSent.delete(pingSent.keys().next().value);
      send("ping", { n }, false);
      if (needSync) sendSync();
      if (!silent && now() - lastHeard >= T.SILENCE && !linkGone) {
        silent = true;
        enterLost(now() - lastHeard, false);
      }
    } else if (knownPeers.size > 0) {
      sendHello();
    }
  }

  function leave() {
    if (closed) return;
    closeSession(null, { notify: "left" });
  }

  function connect(params) {
    let p;
    try { p = Promise.resolve(transport.connect(params)); } catch (e) { p = Promise.reject(e); }
    return p.then(() => true, () => { closeSession("unavailable"); return false; });
  }

  transport.onPeerJoin((pid) => onPeerJoin(pid));
  transport.onPeerLeave((pid) => onPeerLeave(pid));
  transport.onMessage((raw, pid) => onMessage(raw, pid));
  if (transport.onError) {
    transport.onError((err) => {
      const code = err && err.code;
      if (code === "room-full") closeSession("room-full");
      else if (code === "unavailable") closeSession("unavailable");
    });
  }
  arm("join", T.JOIN, () => abort("timeout"));
  arm("heartbeat", T.HEARTBEAT, tick);

  return {
    on,
    startMatch,
    sendWind,
    sendThrow,
    sendSwing,
    sendRes,
    rematch,
    leave,
    connect,
    oneWayEstimateMs() { const r = minRtt(); return r === null ? 0 : Math.round(r / 2); },
    get state() { return state; },
    get role() { return role; },
    get matchId() { return matchId; },
    get seed() { return seed; },
    get beginLocalMs() { return beginLocal; },
    get lastResolved() { return lastResolved; },
    get ended() { return ended; },
    get handlerErrors() { return handlerErrors; },
    STATES,
  };
}
