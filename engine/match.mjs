/** 試合の進行（状態機械）。60Hz 固定。DESIGN §2・§3.4・§4.1・§6。 */
import { K, DT, AI_LEVELS } from "./constants.mjs";
import { makeRng, dailySeed, windFromSeed } from "./rng.mjs";
import { plateFromThrow, releaseQ, sweetAt, flightTime } from "./pitch.mjs";
import { resolvePitch, fingerprint } from "./rules.mjs";
import { clampAim } from "./pitch.mjs";
import { batterPointer } from "./input-batter.mjs";
import { pitcherPointer } from "./input-pitcher.mjs";
import { viewOf, roleOf, batSeatOf, pitSeatOf } from "./view.mjs";
import { createBatterBrain } from "./ai-batter.mjs";
import { createPitcherBrain } from "./ai-pitcher.mjs";

const EPS = 1e-9;
const r1000 = (v) => Math.round(v * 1000);
const newStats = () => ({ h: 0, hr: 0, so: 0, bb: 0, hbp: 0, runs: 0 });
const newUI = (swap = false) => ({ swap, fingers: new Map(), cx: 0.5, cy: 0.5, ax: 0.5, ay: 0.5, typ: 0 });

/**
 * opts: { seed, matchId?, home: "player"|"host"|"opponent"|"guest", level?, mode, leadSec?, wind?, only?: "away", playIndex?, swap?, t0?, aiLevels? }
 * mode: "solo"（席1 が AI）| "bots"（両席を外から操作）| "net"（席1 が通信相手）| "practice-bat" | "practice-pitch"
 */
export function createMatch(opts = {}) {
  const seed = opts.seed ?? dailySeed();
  const mode = opts.mode ?? "solo";
  const localHome = !(opts.home === "opponent" || opts.home === "guest" || opts.home === false);
  const practice = mode === "practice-bat" || mode === "practice-pitch";
  const s = {
    opts, seed, mode, practice,
    matchId: String(opts.matchId ?? `${seed}:m${opts.playIndex ?? 0}`),
    wind: opts.wind ?? windFromSeed(seed),
    lead: opts.leadSec ?? 0,
    tick: 0, t: 0, ext0: opts.t0 ?? 0, offset: 0, lastExt: null,
    homeSeat: localHome ? 0 : 1, awaySeat: localHome ? 1 : 0,
    inning: 1, half: 0, outs: 0, balls: 0, strikes: 0, bases: [false, false, false],
    scoreHome: 0, scoreAway: 0,
    line: [{ away: 0, home: null }],
    phase: practice ? "ready" : "intro",
    tReady: 0, pitActAt: null, n: 0, pitch: null, windup: null, res: null, resultEnd: 0, sideEnd: 0,
    nextHalf: 0, nextInning: 1,
    ui: [newUI(!!opts.swap), newUI(false)],
    stats: { home: newStats(), away: newStats() },
    hist: [], log: [], outbox: [],
    portrait: false, quitAt: null, practiceN: 0,
    over: null, tEnd: null, only: opts.only ?? null,
    brains: null, aiSeat: null, machine: null,
  };
  if (mode === "practice-bat") {
    s.homeSeat = 1; s.awaySeat = 0;
    s.machine = { rng: makeRng(`${s.matchId}:machine`) };
  } else if (mode === "practice-pitch") {
    s.homeSeat = 0; s.awaySeat = 1;
  }
  if (mode === "solo") {
    s.aiSeat = 1;
    const name = opts.level ?? "mid";
    const lv = (opts.aiLevels ?? AI_LEVELS)[name];
    const pi = opts.playIndex ?? 0;
    const base = `${seed}:ai:${name}:`;
    s.brains = { bat: createBatterBrain(lv.bat, `${base}bat:${pi}`), pit: createPitcherBrain(lv.pit, `${base}pit:${pi}`) };
  }
  return s;
}

// ---------- 時計 ----------

/** t は外部の時計（秒）。60Hz で刻む。縦向きのあいだ、ひとりは止まる。 */
export function advance(s, tExt) {
  if (s.lastExt == null) s.lastExt = tExt;
  if (s.portrait && s.mode !== "net") {
    s.offset += tExt - s.lastExt;
    s.lastExt = tExt;
    return;
  }
  s.lastExt = tExt;
  advanceTo(s, tExt - s.ext0 - s.offset);
}

function advanceTo(s, tm) {
  while (s.phase !== "closed" && (s.tick + 1) * DT <= tm + EPS) {
    s.tick += 1;
    s.t = s.tick * DT;
    step(s);
  }
}

export function setPortrait(s, portrait, tExt) {
  if (tExt != null) advance(s, tExt);
  if (portrait && !s.portrait) for (const u of s.ui) u.fingers.clear();
  s.portrait = !!portrait;
}

export function setSwap(s, seat, swap) {
  s.ui[seat].swap = !!swap;
  s.ui[seat].fingers.clear();
}

/** 「やめる」: 1回目で false（もう一度に変わる）、2.2秒以内の2回目で true。 */
export function requestQuit(s, tExt) {
  const tm = tExt - s.ext0 - s.offset;
  if (s.quitAt != null && tm - s.quitAt <= K.QUIT_CONFIRM + EPS) {
    s.quitAt = null;
    return true;
  }
  s.quitAt = tm;
  return false;
}

// ---------- ポインタ ----------

export function pointer(s, ev, seat = 0) {
  if (s.phase === "closed") return;
  if (s.portrait) {
    if (ev.type === "up" || ev.type === "cancel") s.ui[seat].fingers.delete(ev.id);
    return;
  }
  let tm = s.t;
  if (Number.isFinite(ev.t)) {
    if (s.lastExt == null) s.lastExt = ev.t;
    tm = ev.t - s.ext0 - s.offset;
    if (tm > s.t + EPS) advanceTo(s, tm);
  }
  seatPointer(s, seat, ev, tm);
}

function seatPointer(s, seat, ev, t) {
  if (!Number.isFinite(ev.x) || !Number.isFinite(ev.y) || (seat !== 0 && seat !== 1)) return;
  const ui = s.ui[seat];
  const up = ev.type === "up" || ev.type === "cancel";
  if (s.phase === "intro" || s.phase === "over" || s.phase === "closed") {
    if (up) ui.fingers.delete(ev.id);
    return;
  }
  if (s.mode === "net" && seat === 1) return; // 相手の席は通信から
  if (s.practice && seat !== 0) return;
  const role = roleOf(s, seat);
  if (role === "pitcher" && s.phase === "ready" && (ev.type === "down" || ev.type === "move") && s.pitActAt == null) {
    s.pitActAt = t;
  }
  if (role === "batter") {
    batterPointer(ui, ev, t, { trySwing: (tt, cx, cy) => trySwing(s, tt, cx, cy) });
  } else {
    if (s.mode === "practice-pitch") {
      // 打者は振らない
    }
    pitcherPointer(ui, ev, t, {
      canAct: () => s.phase === "ready",
      startWindup: (tt, id) => startWindup(s, seat, tt, id),
      release: (tt, id) => {
        if (s.phase === "windup" && s.windup && s.windup.id === id && !s.windup.remote) releaseNow(s, tt, false);
      },
    });
  }
}

// ---------- 1球の流れ ----------

function startWindup(s, seat, t, id, extra = {}) {
  if (s.phase !== "ready") return;
  const ui = s.ui[seat];
  const a = clampAim(ui.ax, ui.ay);
  s.windup = { seat, id, t0: t, typ: ui.typ, ax1000: r1000(a.x), ay1000: r1000(a.y), remote: false, ...extra };
  s.phase = "windup";
  s.outbox.push({ k: "windup", n: s.n, tSec: t, typ: s.windup.typ, ax1000: s.windup.ax1000, ay1000: s.windup.ay1000 });
}

function releaseNow(s, t, forceZero) {
  const w = s.windup;
  const e = t - (w.t0 + sweetAt());
  const q = forceZero ? 0 : releaseQ(e);
  setThrow(s, { typ: w.typ, ax1000: w.ax1000, ay1000: w.ay1000, q1000: r1000(q), at: t + s.lead, tWind0: w.t0, tRel: t, local: true, e });
}

function setThrow(s, p) {
  const pitchSeed = `${s.matchId}:p:${s.n}`;
  const ax = p.ax1000 / 1000;
  const ay = p.ay1000 / 1000;
  const q = p.q1000 / 1000;
  const plate = plateFromThrow({ ax, ay, q, pitchSeed });
  const localPitcher = p.local && s.mode === "net";
  s.pitch = {
    n: s.n, typ: p.typ, ax, ay, q, q1000: p.q1000, ax1000: p.ax1000, ay1000: p.ay1000,
    xPlate: plate.x, yPlate: plate.y, T: flightTime(p.typ), at: p.at, tWind0: p.tWind0 ?? null, tRel: p.tRel ?? null,
    seed: pitchSeed, swing: null, auto: false, awaitSwing: localPitcher, resolvedT: null, e: p.e ?? null, tReady: s.tReady,
  };
  s.phase = "released";
  if (p.local) s.outbox.push({ k: "throw", n: s.n, typ: p.typ, ax1000: p.ax1000, ay1000: p.ay1000, q1000: p.q1000, atSec: p.at });
}

function trySwing(s, t, cx, cy) {
  const p = s.pitch;
  if (!p || p.at == null || p.swing) return;
  if (s.phase !== "flight" && s.phase !== "released") return;
  if (t < p.at || t > p.at + p.T + K.SWING_GRACE + EPS) return;
  const tMs = r1000(t - p.at);
  p.swing = { sw: 1, tMs, cx1000: r1000(cx), cy1000: r1000(cy) };
  s.outbox.push({ k: "swing", n: p.n, tMs, cx1000: p.swing.cx1000, cy1000: p.swing.cy1000, sw: 1 });
}

/**
 * 投手が T_PITCH まで投げなかったとき（入力がなければ ready から 12 秒、入力を始めてから止まったときはその時点から 12 秒）: ゾーン中央へまっすぐの甘い球（q=0）を自動で投げる。
 * ボールにはしない（四球だけで半回が終わらなくなるのを防ぐ）。通信では throw(typ=9) が「自動の球」の印。
 */
function idleThrow(s, { at, local }) {
  const net = s.mode === "net";
  s.pitch = {
    n: s.n, typ: 0, ax: 0.5, ay: 0.5, q: 0, q1000: 0, ax1000: 500, ay1000: 500, xPlate: 0.5, yPlate: 0.5, T: flightTime(0), at,
    tWind0: null, tRel: null, seed: `${s.matchId}:p:${s.n}`, swing: null, auto: false, idle: true, awaitSwing: local && net, resolvedT: null, tReady: s.tReady,
  };
  s.windup = null;
  s.phase = "released";
  if (local && net) s.outbox.push({ k: "throw", n: s.n, typ: 9, ax1000: 0, ay1000: 0, q1000: 0, atSec: at });
}

function autoBall(s) {
  idleThrow(s, { at: s.t + s.lead, local: true });
}

function resolveNow(s) {
  const p = s.pitch;
  const sw = p.swing;
  const swung = !!(sw && sw.sw === 1);
  const input = {
    typ: p.typ, xPlate: p.xPlate, yPlate: p.yPlate, q: p.q, T: p.T,
    swung, tSwing: swung ? sw.tMs / 1000 : 0, cx: swung ? sw.cx1000 / 1000 : 0, cy: swung ? sw.cy1000 / 1000 : 0,
    balls: s.balls, strikes: s.strikes, outs: s.outs, bases: s.bases,
    inning: s.inning, half: s.half, scoreHome: s.scoreHome, scoreAway: s.scoreAway, wind: s.wind, pitchSeed: p.seed, auto: false,
  };
  const r = resolvePitch(input);
  r.n = s.n;
  r.d = fingerprint(r);
  applyResult(s, r);
}

function applyResult(s, r) {
  const p = s.pitch;
  const bat = s.half === 0 ? "away" : "home";
  const st = s.stats[bat];
  if (r.hit) st.h += 1;
  if (r.kind === "hr") st.hr += 1;
  if (r.pa === "so") st.so += 1;
  if (r.pa === "bb") st.bb += 1;
  if (r.pa === "hbp") st.hbp += 1;
  st.runs += r.runs;
  const L = s.line[s.inning - 1];
  L[bat] = (L[bat] ?? 0) + r.runs;
  s.hist.push({ n: r.n, kind: r.kind, pa: r.pa, swung: r.swung, contact: r.contact, inZone: r.inZone, typ: p.typ, xPlate: p.xPlate, yPlate: p.yPlate, pitSeat: pitSeatOf(s) });
  if (s.hist.length > 12) s.hist.shift();
  s.log.push({
    n: r.n, inning: s.inning, half: s.half, bat, kind: r.kind, pa: r.pa, swung: r.swung, contact: r.contact, inZone: r.inZone, hit: r.hit,
    runs: r.runs, ev: r.ev, r: r.r, dt: r.dt, typ: p.typ, xPlate: p.xPlate, yPlate: p.yPlate, cx: p.swing && p.swing.sw ? p.swing.cx1000 / 1000 : null, cy: p.swing && p.swing.sw ? p.swing.cy1000 / 1000 : null, auto: !!p.idle, q: p.q, tReady: p.tReady, tWind0: p.tWind0, at: p.at, tRes: s.t,
    outsBefore: s.outs, ballsBefore: s.balls, strikesBefore: s.strikes, basesBefore: s.bases.slice(),
  });
  p.resolvedT = s.t;
  // 相手の投手が投げずに自動の球になった回数（連続）。中断のとき、理由を伝えるのに使う
  if (p.idle && s.mode === "net" && !p.awaitSwing) s.idleRun = (s.idleRun || 0) + 1;
  else s.idleRun = 0;
  s.res = r;
  s.outbox.push({ k: "res", n: r.n, d: r.d });
  s.n += 1;
  s.balls = r.balls;
  s.strikes = r.strikes;
  s.outs = r.outs;
  s.bases = r.bases.slice();
  s.scoreHome = r.scoreHome;
  s.scoreAway = r.scoreAway;
  s.windup = null;
  if (s.practice) {
    s.practiceN += 1;
    s.outs = 0;
    s.bases = [false, false, false];
    s.scoreHome = 0;
    s.scoreAway = 0;
    r.sideOver = false;
    r.gameOver = false;
  }
  // 「もう一度」の確認は球ごとにやり直し
  s.phase = "result";
  // 打席が終わる球（三振・四球・打球）は結果を少し長く、ストライク・ボール・ファウルは短く
  s.resultEnd = s.t + (r.gameOver ? K.T_FINISH : r.pa != null ? K.T_PLAY : K.T_BETWEEN);
}

function finishMatch(s, extra = {}) {
  s.phase = "over";
  s.tEnd = s.t;
  const r = s.res;
  s.over = { winner: r && r.winner && !s.practice ? r.winner : null, scoreHome: s.scoreHome, scoreAway: s.scoreAway, walkoff: !!(r && r.walkoff), ...extra };
  if (s.only) s.over.winner = null;
  s.outbox.push({ k: "over", winner: s.over.winner });
}

/** 通信の中断など。勝ち負けは出さない。 */
export function abortMatch(s, reason) {
  s.phase = "over";
  s.tEnd = s.t;
  s.over = { winner: null, aborted: true, reason, oppIdle: (s.idleRun || 0) >= 1, scoreHome: s.scoreHome, scoreAway: s.scoreAway };
}

function startHalf(s, inning, half) {
  s.inning = inning;
  s.half = half;
  s.outs = 0;
  s.balls = 0;
  s.strikes = 0;
  s.bases = [false, K.EXTRA_RUNNER > 0 && inning > K.REG_INNINGS && !s.practice, false]; // 延長は二塁に走者を置いて始める
  if (half === 0) s.line[inning - 1] = { away: 0, home: null };
  else s.line[inning - 1].home = 0;
  for (const u of s.ui) {
    u.fingers.clear();
    u.cx = 0.5; u.cy = 0.5; u.ax = 0.5; u.ay = 0.5;
  }
  s.phase = "ready";
  s.tReady = s.t;
  s.pitActAt = null;
  s.windup = null;
}

function afterResult(s) {
  const r = s.res;
  if (s.practice) {
    if (s.practiceN >= K.PRACTICE_N) finishMatch(s, { practice: true });
    else {
      s.phase = "ready";
      s.tReady = s.t;
      s.pitActAt = null;
    }
    return;
  }
  if (r.gameOver) return finishMatch(s);
  if (r.sideOver) {
    if (s.only === "away") {
      if (s.inning >= K.REG_INNINGS) return finishMatch(s);
      s.nextHalf = 0;
      s.nextInning = s.inning + 1;
    } else if (s.half === 0) {
      s.nextHalf = 1;
      s.nextInning = s.inning;
    } else {
      s.nextHalf = 0;
      s.nextInning = s.inning + 1;
    }
    s.phase = "side";
    s.sideEnd = s.t + K.T_SIDE;
    return;
  }
  s.phase = "ready";
  s.tReady = s.t;
  s.pitActAt = null;
}

// ---------- AI・マシン ----------

function aiStep(s) {
  const seat = s.aiSeat;
  if (s.phase === "intro" || s.phase === "over") return;
  const role = roleOf(s, seat);
  const brain = role === "batter" ? s.brains.bat : s.brains.pit;
  const evs = brain.step(viewOf(s, seat), s.t);
  for (let i = 0; i < evs.length; i++) seatPointer(s, seat, evs[i], s.t);
}

function machineStep(s) {
  const m = s.machine;
  if (s.phase === "ready" && s.t - s.tReady >= 1.0 - EPS) {
    const rng = m.rng;
    const typ = rng.pick([0, 0, 1, 2, 3]);
    const inZone = rng() < 0.7;
    const ax = inZone ? rng.range(0.1, 0.9) : rng.range(-0.2, 1.2);
    const ay = inZone ? rng.range(0.1, 0.9) : rng.range(-0.15, 1.15);
    const e = rng.gauss() * (rng() < 0.85 ? 0.022 : 0.07);
    s.windup = { seat: 1, id: "machine", t0: s.t, typ, ax1000: r1000(ax), ay1000: r1000(ay), remote: false, machineE: e };
    s.phase = "windup";
  } else if (s.phase === "windup" && s.windup && s.windup.machineE != null) {
    const w = s.windup;
    const tr = w.t0 + sweetAt() + w.machineE;
    if (s.t >= tr - EPS) releaseNow(s, Math.max(tr, w.t0), false);
  }
}

// ---------- 1ティック ----------

function step(s) {
  const t = s.t;
  if (s.brains) aiStep(s);
  if (s.machine) machineStep(s);
  switch (s.phase) {
    case "intro":
      if (t >= K.T_INTRO - EPS) {
        s.phase = "ready";
        s.tReady = t;
        s.pitActAt = null;
      }
      break;
    case "ready":
      // 入力がなければ 12 秒で自動の甘い直球。すでに球種・狙い・投げるに触れていれば、その瞬間からさらに 12 秒待つ（9.5 秒待ってから普通に投げても打ち切らない）。
      const idleFrom = s.pitActAt ?? s.tReady;
      if (!s.machine && t - idleFrom >= K.T_PITCH - EPS && localPitcher(s)) autoBall(s);
      break;
    case "windup":
      if (s.windup && !s.windup.remote && s.windup.machineE == null && t >= s.windup.t0 + K.HOLD_MAX - EPS) releaseNow(s, s.windup.t0 + K.HOLD_MAX, true);
      break;
    case "released":
      if (t >= s.pitch.at - EPS) {
        s.phase = "flight";
        flightStep(s);
      }
      break;
    case "flight":
      flightStep(s);
      break;
    case "result":
      if (t >= s.resultEnd - EPS) afterResult(s);
      break;
    case "side":
      if (t >= s.sideEnd - EPS) startHalf(s, s.nextInning, s.nextHalf);
      break;
    default:
      break;
  }
}

function localPitcher(s) {
  if (s.mode === "net") return roleOf(s, 0) === "pitcher";
  return true;
}

function flightStep(s) {
  const p = s.pitch;
  const plate = p.at + p.T;
  if (!p.swing && !p.awaitSwing && s.t >= plate + K.SWING_GRACE - EPS) {
    p.swing = { sw: 0, tMs: r1000(p.T + K.SWING_GRACE), cx1000: 0, cy1000: 0 };
    s.outbox.push({ k: "swing", n: p.n, tMs: p.swing.tMs, cx1000: 0, cy1000: 0, sw: 0 });
  }
  if (!p.swing) return;
  const tRes = Math.max(plate, p.at + p.swing.tMs / 1000);
  if (s.t >= tRes - EPS) resolveNow(s);
}

// ---------- 通信の入口（結合担当が使う） ----------

export function drainOutbox(s) {
  const o = s.outbox;
  s.outbox = [];
  return o;
}

/** 相手の投手が構えた（中身は知らない）。 */
export function netWind(s, { tSec }) {
  if (s.phase !== "ready") return false;
  s.windup = { seat: 1, id: "remote", t0: tSec ?? s.t, remote: true };
  s.phase = "windup";
  return true;
}

/** 相手の throw を受けた。typ=9 は自動ボール。 */
export function netThrow(s, { n, typ, ax1000, ay1000, q1000, atSec }) {
  if (n !== s.n || (s.phase !== "ready" && s.phase !== "windup")) return false;
  if (typ === 9) {
    idleThrow(s, { at: atSec ?? s.t, local: false });
    return true;
  }
  if (!(typ >= 0 && typ <= 3)) return false;
  setThrow(s, { typ, ax1000, ay1000, q1000, at: atSec, local: false });
  return true;
}

/** 相手の打者の swing（sw=0 は見逃し）。 */
export function netSwing(s, { n, tMs, cx1000, cy1000, sw }) {
  const p = s.pitch;
  if (!p || p.n !== n || p.swing) return false;
  const T = p.T;
  const ok = sw === 1 && Number.isFinite(tMs) && tMs >= 0 && tMs <= (T + K.SWING_GRACE) * 1000 + 1;
  p.swing = ok ? { sw: 1, tMs: Math.round(tMs), cx1000: Math.round(cx1000), cy1000: Math.round(cy1000) } : { sw: 0, tMs: r1000(T + K.SWING_GRACE), cx1000: 0, cy1000: 0 };
  return true;
}

/**
 * 同じ n のやり直し（遅い throw）。DESIGN §6.4。カウントは動かさない。
 * 投手側（mine=true, atSec あり）: 新しい at で飛び始めをやり直す。打者側: いまの球を捨てて、次の throw を待つ。
 */
export function netRetry(s, { n, atSec = null, mine = false }) {
  if (n !== s.n || s.mode !== "net") return false;
  if (!["ready", "windup", "released", "flight"].includes(s.phase)) return false;
  const p = s.pitch;
  if (mine && p && p.n === n && atSec != null) {
    p.at = atSec;
    p.swing = null;
    p.awaitSwing = true;
    s.phase = "released";
    s.outbox = s.outbox.filter((m) => !(m.k === "swing" && m.n === n));
    return true;
  }
  if (!mine) {
    if (p && p.n === n && !p.resolvedT) {
      s.pitch = null;
      s.outbox = s.outbox.filter((m) => !(m.k === "swing" && m.n === n));
      s.windup = { seat: 1, id: "remote", t0: s.t, remote: true };
      s.phase = "windup";
    }
    return true;
  }
  return false;
}

/** 相手が T_PITCH を過ぎても構えない（自動ボール）。 */
export function netAutoBall(s) {
  if (s.phase === "ready") autoBall(s);
}

export { viewOf as view, roleOf, batSeatOf, pitSeatOf };
