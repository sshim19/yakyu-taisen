/** 人間が画面で見ているものだけ（DESIGN §10 契約 view）。打者の view に球種・最終座標・q は入れない。 */
import { K } from "./constants.mjs";
import { apparent, sweetAt } from "./pitch.mjs";

export function batSeatOf(s) {
  return s.half === 0 ? s.awaySeat : s.homeSeat;
}
export function pitSeatOf(s) {
  return s.half === 0 ? s.homeSeat : s.awaySeat;
}
export function roleOf(s, seat) {
  return batSeatOf(s) === seat ? "batter" : "pitcher";
}

export function windSymbol(w) {
  if (Math.abs(w) < 0.25) return "calm";
  return w > 0 ? "tail" : "head";
}

/** 球の見かけ。飛んでいるあいだだけ。 */
export function ballView(s) {
  const p = s.pitch;
  if (!p || p.at == null || s.t < p.at) return null;
  if (s.phase !== "flight" && s.phase !== "result") return null;
  if (s.phase === "result" && !p.resolvedT) return null;
  const flightT = Math.max(0, s.t - p.at);
  const tau = Math.min(1, flightT / p.T);
  const a = apparent(p.typ, p.xPlate, p.yPlate, tau);
  return { x: a.x, y: a.y, size: a.size, flightT: Math.min(flightT, p.T + 0.3), passed: flightT >= p.T };
}

export function viewOf(s, seat = 0) {
  const role = roleOf(s, seat);
  const ui = s.ui[seat];
  const p = s.pitch;
  const homeIsMe = s.homeSeat === seat;
  const me = homeIsMe ? s.scoreHome : s.scoreAway;
  const opp = homeIsMe ? s.scoreAway : s.scoreHome;
  const v = {
    seat,
    role,
    mode: s.mode,
    phase: s.phase,
    t: s.t,
    n: s.n,
    readyAt: s.tReady,
    inning: s.inning,
    half: s.half === 0 ? "top" : "bottom",
    homeIsMe,
    scoreMe: me,
    scoreOpp: opp,
    scoreHome: s.scoreHome,
    scoreAway: s.scoreAway,
    balls: s.balls,
    strikes: s.strikes,
    outs: s.outs,
    bases: s.bases.slice(),
    wind: s.wind,
    windSym: windSymbol(s.wind),
    line: s.line.map((l) => ({ away: l.away, home: l.home })),
    portrait: !!s.portrait,
    ball: ballView(s),
    windup: null,
    quit: s.quitAt != null && s.t - s.quitAt <= K.QUIT_CONFIRM ? { confirming: true } : { confirming: false },
    result: null,
    practice: s.practice ? { n: s.practiceN, of: K.PRACTICE_N } : null,
    stats: s.stats,
    history: s.hist.slice(-6).map((h) => ({ kind: h.kind, pa: h.pa, swung: h.swung, contact: h.contact, inZone: h.inZone, mine: h.pitSeat === seat, ...(h.pitSeat === seat ? { typ: h.typ, x: h.xPlate, y: h.yPlate } : {}) })),
  };
  if (s.phase === "windup" && s.windup) {
    v.windup = { elapsed: Math.max(0, s.t - s.windup.t0), dur: K.WIND };
  }
  if (s.phase === "intro") v.intro = { left: Math.max(0, K.T_INTRO - s.t) };
  if (s.phase === "side") v.side = { nextRole: roleOf({ ...s, half: s.nextHalf, inning: s.nextInning }, seat), left: Math.max(0, s.sideEnd - s.t) };
  if (s.phase === "result" || s.phase === "side" || s.phase === "over") {
    const r = s.res;
    if (r) {
      v.result = {
        n: r.n, kind: r.kind, pa: r.pa, runs: r.runs, hit: r.hit, swung: r.swung, contact: r.contact, inZone: r.inZone,
        outs: r.outs, sideOver: r.sideOver, gameOver: r.gameOver, walkoff: r.walkoff, ev: r.ev,
        plate: { x: s.pitch.xPlate, y: s.pitch.yPlate },
        circle: r.swung ? { x: s.pitch.swing.cx, y: s.pitch.swing.cy } : null,
        q: role === "pitcher" ? s.pitch.q : undefined,
        tie: r.tie, lead: r.lead,
      };
    }
  }
  if (s.phase === "over") {
    const w = s.over && s.over.winner;
    v.over = { winner: w === "draw" ? "draw" : w == null ? null : (w === "home") === homeIsMe ? "me" : "opp", aborted: !!(s.over && s.over.aborted) };
  }
  if (role === "batter") {
    v.circle = { x: ui.cx, y: ui.cy };
    v.canSwing = !!(p && p.at != null && !p.swing && (s.phase === "flight" || s.phase === "released") && s.t >= p.at);
    v.swung = !!(p && p.swing && p.swing.sw);
    v.pitcherReady = s.phase === "ready" || s.phase === "windup" || s.phase === "released";
  } else {
    v.aim = { x: ui.ax, y: ui.ay };
    v.typ = ui.typ;
    v.canAct = s.phase === "ready";
    v.timeLeft = s.phase === "ready" ? Math.max(0, K.T_PITCH - (s.t - s.tReady)) : null;
    v.meter = {
      sweet: sweetAt(),
      wind: K.WIND,
      holdMax: K.HOLD_MAX,
      sigma: K.SIG_Q,
      active: s.phase === "windup" && !!s.windup,
      elapsed: s.phase === "windup" && s.windup ? Math.max(0, s.t - s.windup.t0) : 0,
    };
    if (p && p.q != null && (s.phase === "released" || s.phase === "flight" || s.phase === "result")) v.release = { q: p.q };
  }
  return v;
}
