// つなぐ画面の文言（DESIGN §13）。プレイヤーに見せる文字はここに集める。
// 画面に出さない語（内部用語）と、使ってはいけない語は tests/net/lobby-copy.test.mjs が走査して確かめる。

export const COPY = Object.freeze({
  title: "相手とつなぐ",
  makeRoom: "部屋をつくる",
  joinRoom: "部屋に入る",
  back: "もどる",

  hostHeading: "合言葉を伝えてください",
  codeLabel: "合言葉",
  qrLabel: "QRで入る",
  share: "URLを送る",
  copy: "URLをコピー",
  copied: "コピーしました",
  waiting: "相手を待っています…",

  joinHeading: "相手の合言葉を入れてください",
  enter: "入る",
  clear: "ぜんぶけす",
  undo: "1つけす",
  connecting: "つないでいます…",

  connected: "つながりました。まもなく始まります。",

  notConnected: "うまくつながりませんでした。回線によっては、離れた相手とはつながりにくいことがあります。同じWi-Fiにつなぐか、ひとりで遊んでみてください。",
  roomMissing: "その合言葉の部屋は見つからないか、すでに2人入っています。",
  versionMismatch: "バージョンが合いません。ページを読み込み直してください。",
  unavailable: "この回線では通信が使えません。ひとりで遊ぶか、れんしゅうができます。",
  retry: "もう一度",
  practice: "れんしゅう",
  solo: "ひとりで",

  // 共有（navigator.share に渡す文）
  shareTitle: "野球対戦",
  shareText: "投手と打者に分かれて、1球ずつ勝負しましょう。",

  // 読み上げ
  ariaCode: "合言葉",
  ariaQr: "部屋に入るためのQRコード",
  ariaSlot: "文字",
});

/** 中断・失敗の理由 → 見せる文言とボタン。代替は「ひとりで」「れんしゅう」（同じ端末の2人は案内しない）。 */
export function failureFor(reason, { role, peerSeen }) {
  switch (reason) {
    case "room-full":
      return { message: COPY.roomMissing, actions: ["retry", "solo", "practice"] };
    case "version":
      return { message: COPY.versionMismatch, actions: ["solo", "practice"] };
    case "unavailable":
      return { message: COPY.unavailable, actions: ["solo", "practice"] };
    case "timeout":
      // 合言葉を入れた側で、一度も相手が見えなかったときは、合言葉違いの可能性が高い
      if (role === "guest" && !peerSeen) return { message: COPY.roomMissing, actions: ["retry", "solo", "practice"] };
      return { message: COPY.notConnected, actions: ["retry", "solo", "practice"] };
    default:
      return { message: COPY.notConnected, actions: ["retry", "solo", "practice"] };
  }
}

export const ACTION_LABEL = Object.freeze({ retry: COPY.retry, practice: COPY.practice, solo: COPY.solo });

/**
 * 中断のときの文言（DESIGN §13）。試合の画面（play.mjs）が使う。
 * reason は session の abort の理由。ボタンは固定: ひとりで続ける / もう一度つなぐ / やめる。
 */
export const ABORT_COPY = Object.freeze({
  lost: "試合が途中で終わりました。勝ち負けはつきません。",
  left: "相手がやめました。",
  timeout: "相手の反応がありません。",
  desync: "結果が合いませんでした。勝ち負けはつきません。",
  invalid: "通信に問題が出たので、試合を中断しました。",
  version: "バージョンが合いません。ページを読み込み直してください。",
  soloAgain: "ひとりで続ける",
  soloFresh: "ひとりで",
  practice: "れんしゅう",
  reconnect: "もう一度つなぐ",
  quit: "やめる",
  reconnecting: "つなぎ直し中",
  waitingPitch: "相手が投げるところです",
  waitingBatter: "相手が構えています",
});

export function abortMessage(reason) {
  switch (reason) {
    case "left": return ABORT_COPY.left;
    case "desync": return ABORT_COPY.desync;
    case "version": return ABORT_COPY.version;
    case "invalid": return ABORT_COPY.invalid;
    case "timeout":
    default: return ABORT_COPY.timeout;
  }
}
