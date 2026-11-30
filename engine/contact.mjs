/** 打撃の接触と、フェアの結果の分類（DESIGN §4.2–4.3）。純関数。 */
import { K } from "./constants.mjs";
import { rollList } from "./rng.mjs";

/**
 * @returns {{contact:boolean, foul:boolean, kind:string|null, Q:number, dt:number, r:number, under:number, spray:number, ev:number, fly:number}}
 *   kind は contact && !foul のときの打球の種類（rules 側で走者・アウト数の条件を見て最終決定する）。
 */
export function evaluateContact({ xPlate, yPlate, T, tSwing, cx, cy, pitchSeed, wind = 0, typ = 0, q = 1 }) {
  const dt = tSwing - T;
  const r = Math.hypot(cx - xPlate, cy - yPlate);
  const under = yPlate - cy;
  const spray = -dt / 0.04;
  const timing = Math.exp(-0.5 * (dt / K.SIG_T) * (dt / K.SIG_T));
  const meet = Math.max(0, 1 - r / K.MEET_R);
  const Q = timing * meet;
  const q01 = Math.max(0, Math.min(1, q));
  const heart = K.HEART_R > 0 ? Math.max(0, 1 - Math.hypot(xPlate - 0.5, yPlate - 0.5) / K.HEART_R) : 0;
  // よく制球されたど真ん中だけ（q が 0.80 以下なら 0、0.95 で 1）。雑な「真ん中寄り」は通常の当たりのまま。
  const groove = Math.max(0, Math.min(1, (q01 - 0.8) / 0.15));
  const hq = heart * groove;
  let ev = K.EV_LO + (1 - K.EV_LO) * Q;
  if (K.HEART_EV > 0 && hq > 0) ev = ev + (1 - ev) * K.HEART_EV * hq * Q;
  const fly = ev * K.FLY_PER_EV + Math.max(0, under) * K.FLY_PER_UNDER + wind * K.FLY_WIND;
  const out = { contact: false, foul: false, Q, dt, r, under, spray, ev, fly, rolls: null, heart, q: q01, hq };
  // 接触の確率は G で連続に立ち上がる（G = Q_MIN で 0、Q_MIN + Q_RAMP で 1）。時間の硬い壁はない。
  // G はタイミングの裾を Q（当たりの質）より広くとったもの。ずれた振りでも「かすって当たる」が、質 Q は低いまま
  const timingC = Math.exp(-0.5 * (dt / K.SIG_C) * (dt / K.SIG_C));
  const G = timingC * meet;
  if (r > K.CONTACT_R || G <= K.Q_MIN) return out;
  const rolls = rollList(`${pitchSeed}:contact`, 12);
  if (rolls[10] >= Math.min(1, (G - K.Q_MIN) / K.Q_RAMP)) return out;
  // 空振り係数は q に依らない 0.9（旧式 0.5+0.5q の q=0.8 と同じ）。q=1 の甘い球が低い q より空振りしやすくならない。
  if (K.WHIFF_BASE > 0 && rolls[8] < K.WHIFF_BASE * (K.WHIFF_TYP[typ] ?? 1) * 0.9) return out;
  out.rolls = rolls;
  out.contact = true;
  const edge = Math.max(0, Math.max(-xPlate, xPlate - 1, -yPlate, yPlate - 1) / 0.2);
  const foulness = 0.45 * Math.min(1, Math.abs(dt) / 0.08) + 0.35 * Math.min(1, r / 0.36) + 0.2 * Math.min(1, edge);
  out.foulness = foulness;
  if (foulness + K.FOUL_ROLL * rolls[0] > K.FOUL_TH || Q < K.FOUL_Q) out.foul = true;
  else if (K.FOUL_BASE > 0) {
    const foulMul = K.FOUL_BASE * (1 - (K.HEART_FOUL || 0) * hq);
    const ramp = K.FOUL_QREF > 0 ? Math.max(0, Math.min(1, (Q - K.FOUL_QLO) / (K.FOUL_QREF - K.FOUL_QLO))) : 1;
    if (rolls[9] < foulMul * ramp) out.foul = true;
  }
  return out;
}

/** フェアの結果。上から最初に当たったもの。ctx: {outs, b1, b2, b3}。 */
export function classifyFair(c, ctx) {
  const [, rHR, r3, r2, rL, rDP, rG, rIF] = c.rolls;
  const { ev, dt, r, under, spray, fly } = c;
  const hq = (c.hq ?? 0) * Math.max(0, Math.min(1, c.Q ?? 0));
  const { outs, b1, b3 } = ctx;
  // 1 ホームラン
  if (ev >= K.HR_EV && Math.abs(dt) <= K.HR_DT && r <= K.HR_R && under >= K.HR_UNDER_LO && under <= K.HR_UNDER_HI && fly >= K.HR_WALL && rHR < K.HR_ROLL) return "hr";
  // 1b まぐれの一発: 芯でなくても、強めのフライ気味の当たりがまれにスタンドへ（見習いにも「一発」の夢を残す）
  if (ev >= K.HR_LUCK_EV && under >= 0 && under <= 0.12 && c.rolls[11] < K.HR_LUCK) return "hr";
  // 2 スリーベース
  const gap = Math.min(Math.abs(spray - 1.1), Math.abs(spray + 1.1));
  if (ev >= K.T3_EV && gap < 0.55 && under >= 0 && under <= 0.1 && r3 < K.T3_ROLL) return "triple";
  // 3 ツーベース
  if (ev >= K.T2_EV && ((under >= 0 && under <= 0.12) || Math.abs(spray) >= 0.8) && r2 < K.T2_ROLL + (K.HEART_T2 || 0) * hq) return "double";
  // 4 犠牲フライ
  if (outs < 2 && b3 && under > 0.04 && ev >= K.SF_EV_LO && ev < K.SF_EV_HI && fly >= 55) return "sacfly";
  // 5 フライアウト
  if ((under > 0.04 && ev < K.FLY_EV) || (under > 0.1 && ev < K.FLY2_EV)) return "flyout";
  // 6 ライナーアウト
  if (Math.abs(under) <= 0.04 && ev >= 0.45 && rL < K.LINE_ROLL * (1 - (K.HEART_LINE || 0) * hq)) return "lineout";
  // 7 併殺
  if (under < -0.06 && b1 && outs < 2 && ev <= K.GIDP_EV && rDP < K.GIDP_ROLL) return "gidp";
  // 8 ゴロアウト
  if (under < -0.06 && (ev < K.GROUND_EV || rG < K.GROUND_ROLL)) return "groundout";
  // 9 内野安打
  if (ev < K.INF_EV && rIF < K.INF_ROLL) return "infield";
  // 10 ヒット
  return "single";
}
