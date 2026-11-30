/** 打者の頭脳（相手 AI と正直なボットが共通で使う）。読むのは view() だけ。出すのはポインタ列（60Hz）。DESIGN §7・§10。 */
import { makeRng } from "./rng.mjs";
import { makeFinger } from "./finger.mjs";
import { LAYOUT, EXT, K } from "./constants.mjs";
import { zoneToPad } from "./input-batter.mjs";
import { isStrikeLoc } from "./zone.mjs";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const tauOf = (size) => Math.pow(Math.max(0, (size - 8) / 28), 1 / 1.4);

export function createBatterBrain(P, seed) {
  const rng = makeRng(seed);
  const pad = LAYOUT.batter.pad;
  const sw = LAYOUT.batter.swing;
  const home = zoneToPad(pad, 0.5, 0.5);
  const swC = { x: sw.x + sw.w / 2, y: sw.y + sw.h / 2 };
  const fL = makeFinger(rng, P, home.x, home.y);
  const fR = makeFinger(rng, P, swC.x, swC.y);
  let lastT = null;
  let leftDown = false;
  let lastRole = null;
  let lastHalfKey = null;
  let hist = [];
  let cur = { n: -1 };
  let nextId = 10;
  let rightId = null;
  let rightUpAt = 0;
  let goal = { x: home.x, y: home.y };

  function newPitch(n) {
    cur = {
      n,
      bx: rng.gauss() * P.sigC,
      by: rng.gauss() * P.sigC,
      tOff: rng.gauss() * P.sigT,
      u: rng(),
      pressed: false,
    };
    hist = [];
  }

  function sampleAt(tq) {
    let found = null;
    for (let i = hist.length - 1; i >= 0; i--) {
      if (hist[i].t <= tq + 1e-9) {
        found = hist[i];
        break;
      }
    }
    return found;
  }

  function estimate(v, t) {
    const obs = sampleAt(t - P.tauR);
    // ほんの少し見えてから見積る。丸を動かし始めるのは step 側の tauSee（壁時計）。
    if (!obs || obs.flightT < 0.05) return null;
    const tauObs = tauOf(obs.size);
    const atEst = t - v.ball.flightT;
    const Test = obs.flightT / Math.max(tauObs, 0.05);
    let ex = obs.x, ey = obs.y;
    const s1 = sampleAt(t - P.tauR - P.tauAdj);
    if (s1) {
      const t1 = tauOf(s1.size);
      const s0 = sampleAt(s1.t - 0.06);
      if (s0 && t1 >= 0.3) {
        const t0 = tauOf(s0.size);
        if (t0 >= 0.25 && t1 - t0 > 1e-4) {
          const k = (1 - tauObs * tauObs) / (2 * t1);
          ex += ((s1.x - s0.x) / (t1 - t0)) * k;
          ey += ((s1.y - s0.y) / (t1 - t0)) * k;
        }
      }
    }
    return { x: clamp(ex, EXT.lo, EXT.hi), y: clamp(ey, EXT.lo, EXT.hi), plateAt: atEst + Test };
  }

  return {
    step(v, t) {
      const out = [];
      const dt = lastT == null ? 1 / 60 : Math.max(1e-4, t - lastT);
      lastT = t;
      if (v.role !== "batter" || v.phase === "intro" || v.phase === "over") {
        lastRole = v.role;
        leftDown = false;
        rightId = null;
        return out;
      }
      const hk = `${v.inning}:${v.half}`;
      if (lastRole !== "batter" || hk !== lastHalfKey) {
        lastHalfKey = hk;
        leftDown = false;
        rightId = null;
        fL.jump(home.x, home.y);
        goal = { x: home.x, y: home.y };
      }
      lastRole = "batter";
      if (v.n !== cur.n) newPitch(v.n);
      if (v.ball) hist.push({ t, x: v.ball.x, y: v.ball.y, size: v.ball.size, flightT: v.ball.flightT });
      if (hist.length > 90) hist.shift();
      let est = null;
      // ボールを見始めてから tauSee 秒経つまで、丸を追い始めない（人間の知覚→運動。熟練〜見習い 160/200/260ms）
      const tauSee = P.tauSee ?? 0.2;
      const seen = !!(v.ball && v.phase === "flight" && v.ball.flightT >= tauSee);
      if (seen) est = estimate(v, t);
      if (est) {
        const z = { x: clamp(est.x + cur.bx, EXT.lo, EXT.hi), y: clamp(est.y + cur.by, EXT.lo, EXT.hi) };
        goal = zoneToPad(pad, z.x, z.y);
      } else if (v.phase !== "flight" && v.phase !== "released") {
        goal = { x: home.x, y: home.y };
      }
      fL.update(t, dt, goal.x, goal.y);
      fR.update(t, dt, swC.x, swC.y);
      const lp = fL.pos();
      if (!leftDown) {
        out.push({ type: "down", id: 1, x: lp.x, y: lp.y });
        leftDown = true;
      } else {
        out.push({ type: "move", id: 1, x: lp.x, y: lp.y });
      }
      // 打つ
      if (est && !cur.pressed) {
        const tPress = est.plateAt + cur.tOff;
        if (t >= tPress) {
          cur.pressed = true;
          const strike = isStrikeLoc(est.x, est.y);
          const pSwing = strike ? 1 - P.takeStrike : 1 - P.takeBall;
          if (cur.u < pSwing) {
            const rp = fR.pos();
            rightId = nextId++;
            out.push({ type: "down", id: rightId, x: rp.x, y: rp.y });
            rightUpAt = t + 0.05;
          }
        }
      }
      if (rightId != null && t >= rightUpAt) {
        const rp = fR.pos();
        out.push({ type: "up", id: rightId, x: rp.x, y: rp.y });
        rightId = null;
      }
      return out;
    },
  };
}
