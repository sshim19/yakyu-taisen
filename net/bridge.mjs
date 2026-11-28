// 通信試合の結線（DOM を持たない）。エンジンの outbox / net* と、pitch-session のイベントをつなぐ。
// play.mjs と、端から端までのテスト（tests/e2e-net.test.mjs）が同じものを使う。
//
// 時間: エンジンの時刻 t（秒）= (session の now() − begin の atLocalMs) / 1000。両端末で同じ瞬間が t=0。
// 1球: 投手は release のときに wind（h = commit）と throw を続けて送る（at = release + lead）。
//      打者は throw を受けて at から飛ばす。自動の球（投手が12秒投げない）は throw(typ=9) だけ。中央の甘い直球として飛ぶ。
import { pitchCommit } from "./sha256.mjs";

const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const PENDING_MAX_MS = 12000;

export function leadSecFor(oneWayMs) {
  const rtt = Math.max(0, oneWayMs || 0) * 2;
  return Math.max(0.28, (rtt * 2.5 + 80) / 1000);
}

/**
 * opts: { engine, session, role: "host"|"guest", now, seed?: ()=>string, matchOpts?: ()=>object, random?,
 *         onMatch(match), onAbort(reason), onRematch() }
 */
export function createBridge(opts) {
  const { engine, session, role } = opts;
  const now = opts.now ?? (() => Date.now());
  const random = opts.random ?? Math.random;
  const sweet = engine.K.SWEET * engine.K.WIND;

  const b = {
    match: null,
    beginLocal: null,
    pending: [],
    aborted: null,
    resolved: [],
    retries: 0,
    dropped: 0,
    sent: { wind: 0, throw: 0, swing: 0, res: 0, auto: 0 },
  };
  const offs = [];

  const makeNonce = () => {
    let s = "";
    for (let i = 0; i < 8; i++) s += ALNUM[Math.floor(random() * ALNUM.length) % ALNUM.length];
    return s;
  };
  const localRole = () => (b.match ? engine.view(b.match, 0).role : null);
  const toSec = (localMs) => (localMs - b.beginLocal) / 1000;

  /** 試合の時計（秒）。begin の前は -1。 */
  b.time = () => (b.beginLocal == null ? -1 : (now() - b.beginLocal) / 1000);

  b.catchUp = () => {
    if (!b.match || b.aborted) return;
    const t = b.time();
    if (t >= 0) engine.advance(b.match, t);
  };

  b.updateLead = () => {
    if (b.match) b.match.lead = leadSecFor(session.oneWayEstimateMs?.() ?? 0);
  };

  /** エンジンの outbox を session へ流す。 */
  b.pump = () => {
    if (!b.match || b.aborted) return;
    for (const m of engine.drainOutbox(b.match)) {
      if (m.k === "throw") sendPitch(m);
      else if (m.k === "swing") {
        if (session.sendSwing({ n: m.n, tMs: m.tMs, cx: m.cx1000, cy: m.cy1000, sw: m.sw })) b.sent.swing++;
      } else if (m.k === "res") {
        if (session.sendRes({ n: m.n, d: m.d })) b.sent.res++;
      }
    }
  };

  function sendPitch(m) {
    const leadMs = Math.round(leadSecFor(session.oneWayEstimateMs?.() ?? 0) * 1000);
    const nonce = makeNonce();
    if (m.typ === 9) {
      // 自動の球: wind なし、ハッシュ検証なし。at は未来にしておく（打者側の「遅い throw」判定を避ける）。
      const atMs = Math.round(now() + leadMs);
      if (session.sendThrow({ n: m.n, typ: 9, ax: 0, ay: 0, q: 0, nonce, atMs })) b.sent.auto++;
      const p = b.match.pitch;
      if (p && p.n === m.n && p.idle) p.at = toSec(atMs); // 打者と at をそろえる
      return;
    }
    let atMs = Math.round(b.beginLocal + m.atSec * 1000);
    if (atMs < now() + 30) atMs = Math.round(now() + 30);
    const h = pitchCommit(m.typ, m.ax1000, m.ay1000, nonce);
    if (session.sendWind({ n: m.n, atMs, h })) b.sent.wind++;
    if (session.sendThrow({ n: m.n, typ: m.typ, ax: m.ax1000, ay: m.ay1000, q: m.q1000, nonce, atMs })) b.sent.throw++;
    // 両端末の at をミリ秒までそろえる
    const p = b.match.pitch;
    if (p && p.n === m.n) p.at = toSec(atMs);
  }

  /** 受け取った相手の手を、エンジンが受けられる局面になるまで待たせて渡す。 */
  b.flush = () => {
    if (!b.match || b.aborted || !b.pending.length) return;
    const s = b.match;
    const keep = [];
    for (const it of b.pending) {
      if (it.n < s.n) { b.dropped++; continue; }
      if (now() - it.born > PENDING_MAX_MS) { b.dropped++; continue; }
      let done = false;
      if (it.k === "wind") {
        if (it.n === s.n && s.phase === "ready") { engine.netWind(s, { tSec: it.tSec }); done = true; }
        else if (it.n === s.n && ["windup", "released", "flight"].includes(s.phase)) done = true;
      } else if (it.k === "throw") {
        if (it.n === s.n && (s.phase === "ready" || s.phase === "windup")) done = engine.netThrow(s, it) || false;
        else if (it.n === s.n && (s.phase === "released" || s.phase === "flight")) done = true; // 同じ球の二重配送
      } else if (it.k === "swing") {
        if (it.n === s.n && s.pitch && s.pitch.n === it.n) { engine.netSwing(s, it); done = true; }
      }
      if (done) continue;
      keep.push(it);
    }
    b.pending = keep;
  };

  /** 1フレーム: 時計を進めて、受け取ったものを渡し、送るものを送る。 */
  b.step = () => {
    if (!b.match || b.aborted) return;
    b.updateLead();
    b.catchUp();
    b.flush();
    b.pump();
  };

  const enqueue = (it) => {
    b.catchUp();
    b.pending.push({ ...it, born: now() });
    b.flush();
    b.pump();
  };

  offs.push(session.on("start", ({ matchId, seed }) => {
    b.beginLocal = null;
    b.pending = [];
    b.aborted = null;
    b.resolved = [];
    b.match = engine.createMatch({
      seed, matchId, home: role === "host" ? "host" : "guest", mode: "net", leadSec: 0.28, ...(opts.matchOpts ? opts.matchOpts() : {}),
    });
    opts.onMatch?.(b.match);
  }));
  offs.push(session.on("begin", ({ atLocalMs }) => { b.beginLocal = atLocalMs; }));
  offs.push(session.on("wind", ({ n, atLocalMs }) => {
    if (!b.match || b.beginLocal == null || localRole() === "pitcher") return; // 自分の wind のこだま
    enqueue({ k: "wind", n, tSec: toSec(atLocalMs) - sweet });
  }));
  offs.push(session.on("throw", ({ n, typ, ax, ay, q, atLocalMs }) => {
    if (!b.match || b.beginLocal == null) return;
    const atSec = toSec(atLocalMs);
    if (localRole() === "pitcher") {
      // こだま。やり直し（新しい at）だけ反映する
      const p = b.match.pitch;
      if (p && p.n === n && Math.abs(atSec - p.at) > 0.0015) engine.netRetry(b.match, { n, atSec, mine: true });
      return;
    }
    enqueue({ k: "throw", n, typ, ax1000: ax, ay1000: ay, q1000: q, atSec });
  }));
  offs.push(session.on("swing", ({ n, tMs, cx, cy, sw }) => {
    if (!b.match || localRole() === "batter") return; // 自分の swing のこだま
    enqueue({ k: "swing", n, tMs, cx1000: cx, cy1000: cy, sw });
  }));
  offs.push(session.on("retry", ({ n }) => {
    b.retries++;
    if (!b.match) return;
    b.pending = b.pending.filter((it) => it.n !== n);
    if (localRole() === "batter") engine.netRetry(b.match, { n, mine: false });
  }));
  offs.push(session.on("resolved", ({ n, d }) => { b.resolved.push({ n, d }); }));
  offs.push(session.on("lost", () => { if (b.match) b.match.reconnecting = true; }));
  offs.push(session.on("resumed", () => { if (b.match) b.match.reconnecting = false; }));
  offs.push(session.on("state", (st) => { if (st === "playing" && b.match) b.match.reconnecting = false; }));
  offs.push(session.on("abort", ({ reason }) => {
    b.aborted = reason || "lost";
    const finished = !!(b.match && b.match.phase === "over" && !b.match.over?.aborted);
    if (b.match && !finished) engine.abortMatch(b.match, b.aborted);
    opts.onAbort?.(b.aborted, { finished });
  }));
  offs.push(session.on("rematch", () => {
    if (role === "host") session.startMatch?.({ seed: opts.seed ? opts.seed() : session.seed });
    opts.onRematch?.();
  }));

  /** host は onMatchReady から 10 秒以内に呼ぶ。 */
  b.startAsHost = (seed) => {
    if (role !== "host") return false;
    return session.startMatch({ seed });
  };
  b.dispose = () => { for (const off of offs) { try { off?.(); } catch { /* ignore */ } } offs.length = 0; };
  return b;
}
