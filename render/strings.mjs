/** プレイヤーに見せる文言。内部用語・禁止語は置かない（DESIGN §13）。 */
export const LEVEL_IDS = ["novice", "mid", "skilled"];

export const S = {
  title: "野球対戦",
  lead: "投手と打者に分かれて、1球ずつ勝負します。打者は丸をボールに重ねて打ち、投手は球種とコースでかわします。",
  titleNote: "3回まで、攻めと守りが入れ替わります。1試合はおよそ7分です。",
  btnSolo: "ひとりで",
  btnNet: "相手とつなぐ",
  btnPractice: "れんしゅう",
  btnHow: "遊び方",
  lefty: "左右いれかえ",
  windCalm: "今日の風は 穏やか",
  windTail: "今日の風は 追い風",
  windHead: "今日の風は 向かい風",

  howTitle: "遊び方",
  howNext: "つぎへ",
  howPrev: "まえへ",
  howClose: "とじる",
  how: [
    "携帯を横向きにして、両手の親指で遊びます。試合では、投げる番と打つ番が入れ替わります。",
    "打つとき: パッドの枠の中を、片方の親指でなぞります。真ん中のゾーンに丸が動きます。指はボールの上に置きません。",
    "もう片方の親指で「打つ」を、ボールがホームに来るタイミングでたたきます。丸が重なり、タイミングが合うほど、強い当たりになります。",
    "早すぎたり遅すぎたり、丸がずれたりすると、ファウルや弱い当たり、空振りになります。ゾーンを外れた球は、見送ることもできます。",
    "投げるとき: 片方の親指で球種を選び、もう片方でゾーンの狙いを置きます。「投げる」を押したまま、印が帯に来たところで離します。ずれると、狙ったところへ行きません。",
    "3アウトで交代し、3回で点数の多い方が勝ちです。同じ点数のときは、もう1回だけ延長します。延長は二塁に走者がいる状態から始まります。",
  ],

  soloTitle: "先攻と後攻、相手の強さを選んでください",
  homeAway: "先攻",
  homeHome: "後攻",
  homeAwayNote: "先に打ちます",
  homeHomeNote: "あとに打ちます",
  levelLabel: { novice: "見習い", mid: "一人前", skilled: "名人" },
  levelNote: {
    novice: "まだ甘い球もあります",
    mid: "ふつうの対戦です",
    skilled: "コースと変化が厳しいです",
  },
  nextSkilled: "次は名人に挑戦しますか？",
  yes: "はい",
  keep: "このまま",

  practiceTitle: "れんしゅう",
  practiceLead: "記録は残りません。打つか投げるかを選んで、感覚をつかめます。",
  practiceBat: "打つ",
  practicePitch: "投げる",
  practiceStart: "はじめる",
  practiceToSolo: "ひとりで試合する",
  practiceAgain: "もう一度れんしゅう",
  toTitle: "タイトルへ",
  practiceDone: "20球終わりました。試合で試してみましょう。",
  releaseGood: "いいリリース",
  releaseOff: "ずれた",

  netTitle: "相手とつなぐ",
  roomCreate: "部屋をつくる",
  roomJoin: "部屋に入る",
  tellCode: "合言葉を伝えてください",
  codeLabel: "合言葉",
  enterQr: "QRで入る",
  sendUrl: "URLを送る",
  copyUrl: "URLをコピー",
  waitingPeer: "相手を待っています…",
  copied: "コピーしました",
  enterCode: "相手の合言葉を入れてください",
  enterRoom: "入る",
  eraseAll: "ぜんぶけす",
  eraseOne: "1つけす",
  connected: "つながりました。まもなく始まります。",
  connectFail:
    "うまくつながりませんでした。回線によっては、離れた相手とはつながりにくいことがあります。同じWi-Fiにつなぐか、ひとりで遊んでみてください。",
  again: "もう一度",
  roomFull: "その合言葉の部屋は見つからないか、すでに2人入っています。",
  versionMismatch: "バージョンが合いません。ページを読み込み直してください。",
  noNet: "この回線では通信が使えません。ひとりで遊ぶか、れんしゅうができます。",

  roleBatter: "あなたは打者です",
  rolePitcher: "あなたは投手です",
  versusNet: "つながった相手",
  peerWaitingThrow: "相手が投げるところです",
  peerWaitingReady: "相手が構えています",
  reconnecting: "つなぎ直し中",
  quit: "やめる",
  quitAgain: "もう一度",
  changePitch: "チェンジ。次は投げます。",
  changeHit: "チェンジ。次は打ちます。",

  kind: {
    take_strike: "見逃し",
    take_ball: "ボール",
    hbp: "デッドボール",
    whiff: "空振り",
    foul: "ファウル",
    so: "三振",
    bb: "フォアボール",
    groundout: "ゴロアウト",
    flyout: "フライアウト",
    lineout: "ライナーアウト",
    gidp: "併殺",
    sacfly: "犠牲フライ",
    infield: "内野安打",
    single: "ヒット",
    double: "ツーベース",
    triple: "スリーベース",
    hr: "ホームラン",
    tie: "同点",
    goAhead: "勝ち越し",
    walkoff: "サヨナラ",
    change: "チェンジ",
    auto_ball: "ボール",
  },

  releaseHint: "印が帯に来たら離す",
  padHint: "ここで丸を動かす",
  swingHint: "ここで打つ",

  youWin: "あなたの勝ち",
  youLose: "あなたの負け",
  draw: "引き分け",
  sideAway: "先攻",
  sideHome: "後攻",
  total: "計",
  you: "あなた",
  youAreAway: "あなたは先攻",
  youAreHome: "あなたは後攻",
  rematchNet: "もう一度つなぐ",
  share: "共有する",
  shareX: "Xで共有",
  shareLine: "LINEで共有",
  abortMid: "試合が途中で終わりました。勝ち負けはつきません。",
  abortIdleLeft: "相手が投げないまま、やめました。勝ち負けはつきません。",
  abortIdleLost: "相手が投げないまま、通信が切れました。勝ち負けはつきません。",
  abortContinueSolo: "ひとりで続ける",
  desync: "結果が合いませんでした。勝ち負けはつきません。",

  portraitTitle: "横向きにしてね",
  portraitBody: "携帯を横向きにして、両手の親指で遊びます。",
  mute: "音を消す",
  unmute: "音を出す",
  noStorage: "このブラウザでは、記録が残せません。",

  pitchNames: ["ストレート", "スライダー", "カーブ", "フォーク"],
  throwBtn: "投げる",
  swingBtn: "打つ",
  canvasLabel: "野球対戦の画面です。片方の枠で丸を動かし、もう片方のボタンで打ちます。投げる番は球種とコースを決めて離します。",
};

export function introTitle(month, day) {
  return `${month}月${day}日の試合`;
}

export function versusLevel(id) {
  return `相手は ${S.levelLabel[id] || S.levelLabel.mid}`;
}

export function countText(balls, strikes) {
  return `${balls}ボール ${strikes}ストライク`;
}

export function clockText(sec) {
  const n = Math.max(0, Math.ceil(sec));
  return `あと ${n}秒`;
}

export function scoreText(mine, theirs) {
  return `${mine}対${theirs}`;
}

export function lineHits(n) {
  return `安打 ${n}`;
}
export function lineHr(n) {
  return `本塁打 ${n}`;
}
export function lineSo(n) {
  return `三振 ${n}`;
}
export function lineBb(n) {
  return `フォアボール ${n}`;
}

export function windText(kind) {
  if (kind === "tail") return S.windTail;
  if (kind === "head") return S.windHead;
  return S.windCalm;
}

export function kindLine(kind, extra = {}) {
  if (extra.walkoff) return S.kind.walkoff;
  if (extra.tie) return S.kind.tie;
  if (extra.goAhead) return S.kind.goAhead;
  if (extra.sideOver && kind !== "hr" && kind !== "walkoff") return S.kind.change;
  if (extra.strikeout) return S.kind.so;
  if (extra.walk) return S.kind.bb;
  return S.kind[kind] || "";
}

export function verdictText(winner, youHome) {
  if (winner === "home") return youHome ? S.youWin : S.youLose;
  if (winner === "away") return youHome ? S.youLose : S.youWin;
  return S.draw;
}

export function shareText({ month, day, mine, theirs, verdict, levelId, net = false }) {
  const v = verdict === "win" ? "勝ち" : verdict === "lose" ? "負け" : "引き分け";
  const date = `${month}/${day}`;
  const mid = `${S.title} ${date} ${mine}対${theirs} ${v}`;
  if (net) return mid;
  const lv = S.levelLabel[levelId] || S.levelLabel.mid;
  return `${mid}（${lv}）`;
}

function walk(v, out) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => walk(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => walk(x, out));
}

export function allStrings() {
  const out = [];
  walk(S, out);
  out.push(introTitle(11, 28));
  out.push(versusLevel("skilled"));
  out.push(versusLevel("novice"));
  out.push(versusLevel("mid"));
  out.push(countText(2, 1));
  out.push(clockText(3));
  out.push(clockText(2));
  out.push(scoreText(3, 2));
  out.push(lineHits(8), lineHr(1), lineSo(4), lineBb(2));
  out.push(windText("calm"), windText("tail"), windText("head"));
  out.push(shareText({ month: 11, day: 28, mine: 3, theirs: 2, verdict: "win", levelId: "mid" }));
  out.push(verdictText("home", true), verdictText("away", true), verdictText("draw", true));
  for (const k of Object.keys(S.kind)) out.push(kindLine(k));
  return [...new Set(out.filter((s) => typeof s === "string" && s.length > 0))];
}
