/** 投手の頭脳。打者の丸は見ない。読むのは view()（カウント・走者・直前の結果・自分の狙いとメーター）だけ。 */
import { makeRng } from "./rng.mjs";
import { makeFinger } from "./finger.mjs";
import { LAYOUT, K } from "./constants.mjs";
import { aimToFinger } from "./input-pitcher.mjs";
import { sweetAt } from "./pitch.mjs";

const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** 狙い（最終位置）の候補。style 0 見習い / 1 一人前 / 2 名人。 */
function plan(v, P, rng, mem) {
  const { balls, strikes } = v;
  let typ = 0;
  let ax = 0.5, ay = 0.5;
  const pick = (w) => {
    let u = rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) {
      u -= w[i];
      if (u < 0) return i;
    }
    return 0;
  };
  const corner = () => [rng() < 0.5 ? 0.14 : 0.86, rng() < 0.5 ? 0.14 : 0.86];
  if (P.style === 0) {
    if (rng() < P.centerRate) {
      typ = 0;
      ax = 0.5 + (rng() - 0.5) * 0.2;
      ay = 0.5 + (rng() - 0.5) * 0.2;
    } else {
      typ = pick([0.4, 0.2, 0.2, 0.2]);
      if (rng() < (P.waste ?? 0.2)) { ax = rng.range(-0.35, 1.35); ay = rng.range(-0.3, 1.3); }
      else { ax = rng.range(0.08, 0.92); ay = rng.range(0.08, 0.92); }
    }
  } else {
    // 同じ球種を3回続けない
    const w = [0.35, 0.25, 0.2, 0.2];
    const last = mem.last;
    if (last.length >= 2 && last[last.length - 1] === last[last.length - 2]) w[last[last.length - 1]] = 0;
    if (P.style === 1) {
      if (rng() < P.centerRate) { typ = 0; ax = 0.5; ay = 0.5; }
      else {
        typ = pick(w);
        const wst = P.waste ?? 0.3;
        const ball = rng() < (strikes === 2 ? wst + 0.15 : balls >= 3 ? wst * 0.15 : wst);
        if (ball) {
          const side = pick([0.3, 0.3, 0.3, 0.1]); // 内・外・低め・高め
          if (side === 0) { ax = rng.range(-0.34, -0.14); ay = rng.range(0.15, 0.85); }
          else if (side === 1) { ax = rng.range(1.14, 1.34); ay = rng.range(0.15, 0.85); }
          else if (side === 2) { ax = rng.range(0.15, 0.85); ay = rng.range(-0.34, -0.14); }
          else { ax = rng.range(0.15, 0.85); ay = rng.range(1.14, 1.3); }
          if (typ === 3) { ax = rng.range(0.25, 0.75); ay = rng.range(-0.34, -0.14); }
        }
        else { [ax, ay] = corner(); if (typ === 3) ay = rng.range(0.02, 0.2); if (typ === 2) ay = rng.range(0.1, 0.35); }
      }
    } else {
      const ahead = strikes === 2 && balls < 3;
      const behind = balls >= 3;
      const w2 = P.waste ?? 0.25;
      if (rng() < P.centerRate) { typ = 0; ax = 0.5; ay = 0.5; }
      else if (!behind && rng() < (ahead ? 0.6 : w2)) {
        typ = pick([0.05, 0.45, 0.2, 0.45]);
        if (typ === 3) { ax = rng.range(0.3, 0.7); ay = rng.range(-0.3, -0.12); }
        else if (typ === 1) { ax = rng.range(1.08, 1.25); ay = rng.range(0.2, 0.6); }
        else { ax = rng.range(0.4, 0.6); ay = rng.range(-0.25, -0.1); }
      } else if (behind) {
        typ = pick([0.5, 0.3, 0.1, 0.1]);
        ax = rng.range(0.25, 0.75); ay = rng.range(0.25, 0.75);
      } else {
        typ = pick(w);
        [ax, ay] = corner();
        if (typ === 3) ay = rng.range(0.05, 0.22);
        if (typ === 2) ay = rng.range(0.12, 0.35);
        if (typ === 1) ax = rng() < 0.5 ? rng.range(0.78, 0.98) : rng.range(0.1, 0.25);
      }
    }
  }
  ax += rng.gauss() * P.sigAim;
  ay += rng.gauss() * P.sigAim;
  return { typ, ax, ay };
}

export function createPitcherBrain(P, seed) {
  const rng = makeRng(seed);
  const L = LAYOUT.pitcher;
  const typeC = L.types.map(center);
  const thrC = center(L.throw);
  const fL = makeFinger(rng, P, typeC[0].x, typeC[0].y);
  const fR = makeFinger(rng, P, thrC.x, thrC.y);
  const mem = { last: [] };
  let lastT = null;
  let cur = { n: -1, readyAt: -1, stage: "idle" };
  let nextId = 100;
  let lastRole = null;

  return {
    step(v, t) {
      const out = [];
      const dt = lastT == null ? 1 / 60 : Math.max(1e-4, t - lastT);
      lastT = t;
      if (v.role !== "pitcher" || v.phase === "intro" || v.phase === "over") {
        lastRole = v.role;
        cur = { n: -1, stage: "idle" };
        return out;
      }
      if (lastRole !== "pitcher") cur = { n: -1, stage: "idle" };
      lastRole = "pitcher";
      if (v.phase === "ready" && cur.readyAt !== v.readyAt) {
        cur = { n: v.n, readyAt: v.readyAt, stage: "wait", t0: t, plan: plan(v, P, rng, mem) };
      } else if (v.phase === "ready" && (cur.stage === "idle" || cur.done) && t - (v.readyAt ?? t) >= P.wait + 1.2) {
        // 投げボタンを外したときなど、同じ球でもう一度構える（自動ボールになる前に）
        cur = { n: v.n, readyAt: v.readyAt, stage: "wait", t0: t, plan: cur.plan ?? plan(v, P, rng, mem) };
      } else if (v.phase !== "ready" && cur.stage === "wait") {
        cur = { n: v.n, readyAt: cur.readyAt, stage: "idle" };
      }
      fL.update(t, dt, cur.gL?.x ?? fL.pos().x, cur.gL?.y ?? fL.pos().y);
      fR.update(t, dt, cur.gR?.x ?? fR.pos().x, cur.gR?.y ?? fR.pos().y);
      const pl = cur.plan;
      // 緊急の投球: 球種・狙い・「投げる」を始めてから動きが止まったときだけ、ボタン中心で投げる。
      // 故意の待ち（stage wait）には発火しない。完全な放置は T_PITCH（12秒）の自動の甘い直球が処理する。
      // 経過は ready からの壁時計ではなく、モーション開始からの時間。見習い（vF=350）の通常移動は p99 約 7.2 秒・最大約 10.7 秒なので、11 秒までは計画どおり完了させる。
      const startedMotion = ["type", "typeDown", "aim", "aimDown", "throw"].includes(cur.stage);
      if (v.phase === "ready" && startedMotion && t - (cur.motionAt ?? t) >= 11.0) {
        if (cur.idL) out.push({ type: "up", id: cur.idL, x: fL.pos().x, y: fL.pos().y });
        if (cur.idR) out.push({ type: "up", id: cur.idR, x: fR.pos().x, y: fR.pos().y });
        fR.jump(thrC.x, thrC.y);
        cur.idR = nextId++;
        out.push({ type: "down", id: cur.idR, x: thrC.x, y: thrC.y });
        cur.tRel = t + sweetAt();
        cur.stage = "windup";
        if (pl) { mem.last.push(pl.typ); if (mem.last.length > 3) mem.last.shift(); }
      }
      switch (cur.stage) {
        case "wait":
          if (v.phase !== "ready") break;
          if (t - cur.t0 >= P.wait) {
            cur.motionAt = t;
            // エンジンの 12 秒タイマーに「動き始めた」と伝える（指の移動中は down がまだ無いため）。
            const p0 = fR.pos();
            out.push({ type: "move", id: nextId++, x: p0.x, y: p0.y });
            if (pl.typ !== v.typ) {
              cur.stage = "type";
              cur.gL = { ...typeC[pl.typ] };
            } else {
              cur.stage = "aim";
              cur.gR = aimToFinger(false, pl.ax, pl.ay);
            }
          }
          break;
        case "type":
          if (fL.dist(cur.gL.x, cur.gL.y) < 3) {
            const p = fL.pos();
            cur.idL = nextId++;
            out.push({ type: "down", id: cur.idL, x: p.x, y: p.y });
            cur.upL = t + 0.06;
            cur.stage = "typeDown";
          }
          break;
        case "typeDown":
          if (t >= cur.upL) {
            const p = fL.pos();
            out.push({ type: "up", id: cur.idL, x: p.x, y: p.y });
            cur.stage = "aim";
            cur.gR = aimToFinger(false, pl.ax, pl.ay);
          }
          break;
        case "aim":
          if (fR.dist(cur.gR.x, cur.gR.y) < 3) {
            const p = fR.pos();
            cur.idR = nextId++;
            out.push({ type: "down", id: cur.idR, x: p.x, y: p.y });
            cur.upR = t + 0.1;
            cur.stage = "aimDown";
          }
          break;
        case "aimDown": {
          const p = fR.pos();
          if (t < cur.upR) out.push({ type: "move", id: cur.idR, x: p.x, y: p.y });
          else {
            out.push({ type: "up", id: cur.idR, x: p.x, y: p.y });
            cur.stage = "throw";
            cur.gR = { ...thrC };
          }
          break;
        }
        case "throw":
          if (fR.dist(cur.gR.x, cur.gR.y) < 3) {
            const p = fR.pos();
            cur.idR = nextId++;
            out.push({ type: "down", id: cur.idR, x: p.x, y: p.y });
            cur.t0w = t;
            let rel = sweetAt() + rng.gauss() * P.sigRel;
            if (rng() < P.pMiss) rel += (rng() < 0.5 ? -1 : 1) * rng.range(0.1, 0.32);
            cur.tRel = t + rel;
            cur.stage = "windup";
            mem.last.push(pl.typ);
            if (mem.last.length > 3) mem.last.shift();
          }
          break;
        case "windup":
          if (t >= cur.tRel) {
            const p = fR.pos();
            out.push({ type: "up", id: cur.idR, x: p.x, y: p.y });
            cur.stage = "idle";
            cur.done = true;
          }
          break;
        default:
          break;
      }
      return out;
    },
  };
}
