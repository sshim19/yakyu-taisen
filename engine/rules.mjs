/** 1球の結果（純関数）。両端末が同じ入力から同じ式で計算する。DESIGN §2・§4・契約 resolvePitch。 */
import { K } from "./constants.mjs";
import { isStrikeLoc, isHbpLoc } from "./zone.mjs";
import { evaluateContact, classifyFair } from "./contact.mjs";

export const KINDS = ["take_strike", "take_ball", "hbp", "whiff", "foul", "hr", "triple", "double", "single", "infield", "sacfly", "flyout", "lineout", "gidp", "groundout", "auto_ball"];

const fnum = (v, d = 4) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : 0);

/** 打者が一塁へ出る（四球・死球・内野安打の力押し）。押し出しあり。 */
function walkAdvance([b1, b2, b3]) {
  let runs = 0;
  if (b1) {
    if (b2) {
      if (b3) runs = 1;
      b3 = true;
    }
    b2 = true;
  }
  return { bases: [true, b2, b3], runs };
}

/** 打者がアウトでフォースだけ進む（ゴロ）。 */
function groundAdvance([b1, b2, b3]) {
  let runs = 0;
  if (b1) {
    if (b2) {
      if (b3) runs = 1;
      b3 = true;
    }
    b2 = true;
    b1 = false;
  }
  return { bases: [b1, b2, b3], runs };
}

export function hasBase(bases) {
  return bases.map((b) => (b ? 1 : 0)).join("");
}

/**
 * @param {object} input 契約どおり。追加: auto（自動ボール）、wind
 */
export function resolvePitch(input) {
  const {
    typ = 0, xPlate = 0.5, yPlate = 0.5, T = 0.42, swung = false, tSwing = 0, cx = 0.5, cy = 0.5,
    outs = 0, bases = [false, false, false], inning = 1, half = 0,
    scoreHome = 0, scoreAway = 0, wind = 0, pitchSeed = "x", auto = false,
  } = input;
  let balls = input.balls ?? 0;
  let strikes = input.strikes ?? 0;
  let [b1, b2, b3] = bases.map(Boolean);
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const tS = num(tSwing);
  // 有効なスイングだけ数える（飛ぶ前・通過後の猶予を過ぎたものは無視）
  const valid = !!swung && !auto && Number.isFinite(tSwing) && Number.isFinite(cx) && Number.isFinite(cy) && tS >= 0 && tS <= T + K.SWING_GRACE + 1e-9;
  const res = {
    kind: "take_ball", Q: 0, dt: 0, r: 0, under: 0, spray: 0, ev: 0, fly: 0,
    balls, strikes, outs, bases: [b1, b2, b3], runs: 0, scoreHome, scoreAway,
    sideOver: false, gameOver: false, walkoff: false, winner: null,
    swung: valid, contact: false, inZone: false, pa: null, hit: false, bat: half === 0 ? "away" : "home", typ,
  };
  let paEnd = false;
  let runs = 0;
  let addOuts = 0;
  const inZone = isStrikeLoc(xPlate, yPlate);
  res.inZone = inZone;

  const strikeInc = () => {
    strikes += 1;
    if (strikes >= 3) {
      res.pa = "so";
      paEnd = true;
      addOuts = 1;
    }
  };
  const ballInc = () => {
    balls += 1;
    if (balls >= 4) {
      res.pa = "bb";
      paEnd = true;
      const w = walkAdvance([b1, b2, b3]);
      [b1, b2, b3] = w.bases;
      runs += w.runs;
    }
  };

  if (auto) {
    res.kind = "auto_ball";
    ballInc();
  } else if (!valid) {
    if (isHbpLoc(xPlate, yPlate)) {
      res.kind = "hbp";
      res.pa = "hbp";
      paEnd = true;
      const w = walkAdvance([b1, b2, b3]);
      [b1, b2, b3] = w.bases;
      runs += w.runs;
    } else if (inZone) {
      res.kind = "take_strike";
      strikeInc();
    } else {
      res.kind = "take_ball";
      ballInc();
    }
  } else {
    const c = evaluateContact({ xPlate, yPlate, T, tSwing: tS, cx, cy, pitchSeed, wind, typ, q: input.q ?? 1 });
    Object.assign(res, { Q: c.Q, dt: c.dt, r: c.r, under: c.under, spray: c.spray, ev: c.ev, fly: c.fly });
    if (!c.contact) {
      res.kind = "whiff";
      strikeInc();
    } else if (c.foul) {
      res.contact = true;
      res.kind = "foul";
      if (strikes < 2) strikes += 1;
    } else {
      res.contact = true;
      const kind = classifyFair(c, { outs, b1, b2, b3 });
      res.kind = kind;
      paEnd = true;
      res.pa = kind;
      const ev = c.ev;
      switch (kind) {
        case "hr":
          runs += 1 + (b1 ? 1 : 0) + (b2 ? 1 : 0) + (b3 ? 1 : 0);
          b1 = b2 = b3 = false;
          res.hit = true;
          break;
        case "triple":
          runs += (b1 ? 1 : 0) + (b2 ? 1 : 0) + (b3 ? 1 : 0);
          b1 = false; b2 = false; b3 = true;
          res.hit = true;
          break;
        case "double":
          runs += (b2 ? 1 : 0) + (b3 ? 1 : 0);
          [b1, b2, b3] = [false, true, b1];
          res.hit = true;
          break;
        case "single": {
          runs += (b3 ? 1 : 0) + (b2 ? 1 : 0);
          const far = ev >= 0.7;
          [b1, b2, b3] = [true, b1 && !far, b1 && far];
          res.hit = true;
          break;
        }
        case "infield": {
          const wasB3 = b3;
          const w = walkAdvance([b1, b2, b3]);
          [b1, b2, b3] = w.bases;
          runs += w.runs;
          if (outs === 2 && wasB3 && w.runs === 0 && b3) {
            runs += 1;
            b3 = false;
          }
          res.hit = true;
          break;
        }
        case "sacfly":
          addOuts = 1;
          runs += 1;
          b3 = false;
          break;
        case "flyout":
        case "lineout":
          addOuts = 1;
          break;
        case "gidp":
          addOuts = 2;
          b1 = false;
          break;
        case "groundout": {
          addOuts = 1;
          if (outs + 1 < 3) {
            const g = groundAdvance([b1, b2, b3]);
            [b1, b2, b3] = g.bases;
            runs += g.runs;
          }
          break;
        }
        default:
          break;
      }
    }
  }
  if (paEnd) {
    balls = 0;
    strikes = 0;
  }
  let newOuts = outs + addOuts;
  if (newOuts >= 3) {
    // 3つ目のアウトでは得点しない（走者は消える）
    if (res.kind !== "sacfly") runs = 0;
    newOuts = 3;
    res.sideOver = true;
  }
  res.balls = balls;
  res.strikes = strikes;
  res.outs = newOuts;
  res.bases = res.sideOver ? [false, false, false] : [b1, b2, b3];
  res.runs = runs;
  let sh = scoreHome;
  let sa = scoreAway;
  if (half === 0) sa += runs;
  else sh += runs;
  res.scoreHome = sh;
  res.scoreAway = sa;
  const finalInning = inning >= K.REG_INNINGS;
  if (half === 1 && finalInning && sh > sa) {
    res.gameOver = true;
    res.walkoff = true;
    res.sideOver = true;
    res.winner = "home";
  } else if (res.sideOver && finalInning) {
    if (half === 0) {
      if (sh > sa) {
        res.gameOver = true;
        res.winner = "home";
      }
    } else if (sh !== sa) {
      res.gameOver = true;
      res.winner = sh > sa ? "home" : "away";
    } else if (inning >= K.MAX_INNING) {
      res.gameOver = true;
      res.winner = "draw";
    }
  }
  if (res.pa === "hr") res.hr = true;
  return res;
}

/** 指紋 d。 "<n>|<kind>|<runs>|<outs>|<bases>|<balls>|<strikes>|<scoreH>|<scoreA>" */
export function fingerprint(res, n = res.n ?? 0) {
  return [n, res.kind, res.runs, res.outs, hasBase(res.bases), res.balls, res.strikes, res.scoreHome, res.scoreAway].join("|");
}

export { fnum };
