/** 野球対戦の定数。調整してよいのは DESIGN §3.5・§4.4 の K と AI_LEVELS（範囲内）だけ。ボットの数字は tests/bots.mjs で、ここでは動かさない。 */

export const VIEW_W = 844;
export const VIEW_H = 390;
export const DT = 1 / 60;
export const BUILD_ID = "yakyu-taisen-1";
export const APP_NAME = "yakyu-taisen";

/** 素のオブジェクト（調整・測定用に書き換え可）。範囲は DESIGN の表。 */
export const K = {
  // 投球 §3.5
  T: [1.0, 1.143, 1.476, 1.095], // 旧 0.42/0.48/0.62/0.46 を 1.0/0.42 倍。直球およそ 1 秒
  BX: [0.0, 0.28, 0.16, 0.02],
  BY: [0.03, -0.08, -0.32, -0.38],
  FORK_KINK: 0.52,
  WIND: 1.00, // リリースの合図を読みやすく（旧 0.85）
  SWEET: 0.62, // 比
  SIG_Q: 0.04,
  MISS: 0.38,
  STRIKE_SOFT: 0.05,
  T_PITCH: 12,
  WIND_MAX: 0.8,
  // 固定の約束
  HOLD_MAX: 1.05, // 押しっぱなしの上限（秒）
  SLIP_Q: 0.12,
  DBALL_X: -0.32,
  DBALL_Y0: -0.1,
  DBALL_Y1: 1.15,
  // 打撃 §4.4
  SIG_T: 0.0896,
  MEET_R: 0.6986, // P5: 人が合わせれば当たる大きさ（P4 のまま。小さくしない）
  CONTACT_R: 0.846, // P5: P4 のまま（0.78 でも B1 は下がらなかったので、人の当たりやすさを優先して戻す）
  SIG_C: 0.15, // 接触の起こりやすさのタイミング幅（SIG_T より広い。ずれた振りも、弱くなら当たる）
  SWING_GRACE: 0.245, // 遅い側の振りを受ける上限。Q が 0 に落ちるあたりまで（硬い壁を作らない）
  Q_MIN: 0.15, // P5: わずかに遅い・弱い接触だけを減らし B1 を 75% 側へ（円の大きさは変えない）
  Q_RAMP: 0.14, // Q_MIN からここまでで確率が 1 になる
  FOUL_TH: 0.834,
  FOUL_Q: 0, // 0 なら低 Q の自動ファウルはせず、foulness の式だけ
  FOUL_ROLL: 0.15,
  HR_EV: 0.88,
  HR_DT: 0.045,
  HR_R: 0.11,
  HR_LUCK: 0.015, // P5: B6
  HR_LUCK_EV: 0.6,
  HR_UNDER_LO: 0.01,
  HR_UNDER_HI: 0.07,
  HR_ROLL: 0.50, // P5: B6 を 7% 以下へ
  HR_WALL: 105,
  T3_EV: 0.78,
  T3_ROLL: 0.185,
  T2_EV: 0.7,
  T2_ROLL: 0.16, // P5: 二塁打を抑え、接触増でも得点を既存帯に
  SF_EV_LO: 0.5,
  SF_EV_HI: 0.78,
  FLY_EV: 0.84, // P5: フライアウトを増やし得点を抑える
  FLY2_EV: 0.95,
  LINE_ROLL: 0.72,
  GIDP_EV: 0.68, // P5: テストの弱いゴロは併殺になるが、中くらいのゴロまで全部併殺にはしない
  GIDP_ROLL: 0.452,
  GROUND_EV: 0.475,
  GROUND_ROLL: 0.72, // P5: ゴロアウトを増やし得点を抑える
  INF_EV: 0.437,
  INF_ROLL: 0.388,
  FLY_PER_EV: 150,
  FLY_PER_UNDER: 50,
  FLY_WIND: 12,
  // 拡張（設計の式にはない。既定は 0 = 設計どおり。測定で必要になった場合の提案用）
  WHIFF_BASE: 0.205, // 設計の式にはない拡張。>0 なら、閾値を通った接触でも、球の力で確率 WHIFF_BASE × WHIFF_TYP[球種] × 0.9 だけ空振る（q に依らない。旧式 0.5+0.5q は q=1 ほど空振りが増えていた）
  WHIFF_TYP: [0.6, 1.0, 1.2, 1.6],
  EV_LO: 0.52, // P5: 9mm 見習い B7 を 1.0 以上へ
  FOUL_QLO: 0.40, // P5: 中くらいの当たりもファウルになり、一人前同士の得点を抑える
  FOUL_QREF: 0.86, // P5: 熟練のファウル過多による T1 p95 を少し戻す
  FOUL_BASE: 0.62, // P5: 粘りすぎて T1 が延びない程度。得点はフライ・ゴロで抑える
  HEART_R: 0.16, // ゾーン中央からの距離。ど真ん中だけを「甘い球」として打球の質を上げる
  HEART_EV: 0.08, // ev に (1-ev)*HEART_EV*heart*q*Q を足す
  HEART_FOUL: 0.38, // 甘い球の FOUL_BASE を (1-HEART_FOUL*heart*q) 倍する（芯の当たりがファウルになりすぎない）
  HEART_LINE: 0.20, // 甘い球のライナーアウト率を下げる
  HEART_T2: 0.07, // 甘い球の二塁打ロールに足す
  // 流れ
  T_BETWEEN: 0.12, // P5: 飛行が長くなった分、球間を詰めて T1/T2 を収める
  T_PLAY: 0.28, // P5: 同上
  T_SIDE: 0.8,
  T_INTRO: 1.2,
  T_FINISH: 1.4,
  QUIT_CONFIRM: 2.2,
  PRACTICE_N: 20,
  EXTRA_RUNNER: 1, // 1 なら延長は二塁に走者を置いて始める（決着をつけやすく、延長を短くする）
  MAX_INNING: 4, // 延長は4回だけ
  REG_INNINGS: 3,
};

export const PITCH_NAMES = ["ストレート", "スライダー", "カーブ", "フォーク"];

/** 端末ごとの矩形（論理 wu、844×390）。B は描画、A は当たり判定に使う。 */
export const LAYOUT = {
  zone: { x: 332, y: 56, w: 180, h: 200 },
  zoneFrame: 28,
  batter: {
    pad: { x: 12, y: 130, w: 288, h: 254 },
    swing: { x: 724, y: 236, w: 104, h: 128 },
  },
  pitcher: {
    types: [
      // つかむ範囲 (8wu) が隣のボタンと重ならないよう、間隔を 16wu 以上あける
      { x: 12, y: 196, w: 100, h: 64 },
      { x: 128, y: 196, w: 100, h: 64 },
      { x: 12, y: 280, w: 100, h: 64 },
      { x: 128, y: 280, w: 100, h: 64 },
    ],
    // ゾーンの周囲（外角・低め・内角のボール球まで狙えるよう、拡張ゾーン ±0.4 を覆う）。球種ボタン（x≤222）と「投げる」（x≥724）に重ならない
    aim: { x: 236, y: 44, w: 384, h: 340 },
    throw: { x: 724, y: 268, w: 104, h: 96 },
    meter: { x: 332, y: 268, w: 180, h: 32 },
    aimLift: 24, // 狙いの点は指より 24wu 上
  },
  grab: 8, // 操作子のつかむ範囲の外側（wu）
  hud: { y: 0, h: 44, quit: { x: 8, y: 0, w: 76, h: 52 }, mute: { x: 784, y: 0, w: 52, h: 52 } },
};

/** 打者のパッドの写し先（拡張ゾーン）。 */
export const EXT = { lo: -0.45, hi: 1.45 };
export const PLATE_LIM = { x0: -0.5, x1: 1.5, y0: -0.45, y1: 1.5 };

/**
 * 出荷する相手 AI（DESIGN §7・§10）。公式ボット（tests/bots.mjs）の表とは別で、調整してよいのは
 * p_miss ±0.04、σ_aim ±0.03、σ_rel ±8ms、見送る率 ±0.08（初期値は §10 の表）。
 */
export const AI_LEVELS = {
  novice: {
    label: "見習い",
    bat: { tauR: 0.22, tauSee: 0.26, sigT: 0.07, sigC: 0.18, tauAdj: 0.18, vF: 350, rF: 22, takeBall: 0.55, takeStrike: 0.18 },
    pit: { sigAim: 0.16, sigRel: 0.055, pMiss: 0.12, wait: 0.8, centerRate: 0.35, vF: 350, rF: 22, style: 0, waste: 0.33 },
  },
  mid: {
    label: "一人前",
    bat: { tauR: 0.14, tauSee: 0.20, sigT: 0.04, sigC: 0.1, tauAdj: 0.1, vF: 550, rF: 22, takeBall: 0.78, takeStrike: 0.08 },
    pit: { sigAim: 0.08, sigRel: 0.028, pMiss: 0.05, wait: 0.65, centerRate: 0.12, vF: 550, rF: 22, style: 1, waste: 0.29 },
  },
  skilled: {
    label: "名人",
    bat: { tauR: 0.08, tauSee: 0.16, sigT: 0.018, sigC: 0.05, tauAdj: 0.05, vF: 800, rF: 22, takeBall: 0.9, takeStrike: 0.03 },
    pit: { sigAim: 0.04, sigRel: 0.012, pMiss: 0.02, wait: 0.5, centerRate: 0.04, vF: 800, rF: 22, style: 2, waste: 0.22 },
  },
};
export const LEVELS = ["novice", "mid", "skilled"];
