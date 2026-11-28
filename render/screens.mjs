/** DOM の画面（タイトル・ひとり・れんしゅう・遊び方・結果・中断・通信が使えない）。文言は strings.mjs だけから。 */
import {
  S,
  LEVEL_IDS,
  introTitle,
  versusLevel,
  scoreText,
  lineHits,
  lineHr,
  lineSo,
  lineBb,
  verdictText,
  shareText,
} from "./strings.mjs";
import { drawHowCard } from "./hand-guides.mjs";
import {
  loadSolo,
  sharePageUrl,
  tweetShareUrl,
  lineShareUrl,
  getJstDate,
  todayWind,
  storageAvailable,
  makeShareMessage,
} from "./share.mjs";

const SVG_X = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3.6 3.5h4.6l4.3 5.9 5.1-5.9h2.4l-6.4 7.4 7 9.6h-4.6l-4.6-6.3-5.5 6.3H3.5l6.9-7.9-6.8-9.1z"/></svg>';
const SVG_LINE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3.2c-5 0-9 3.2-9 7.2 0 3.6 3.2 6.5 7.5 7.1.3.1.7.2.8.5.1.3 0 .7 0 1l-.1.9c0 .3-.2 1 .9.5s5.8-3.4 7.9-5.8c1.5-1.6 2-3.2 2-4.2 0-4-4-7.2-9-7.2z"/></svg>';

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k === "checked") e.checked = !!v;
    else e.setAttribute(k, v);
  }
  for (const c of kids) {
    if (c == null) continue;
    e.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return e;
}

export function btn(label, onClick, cls = "btn") {
  const b = el("button", { type: "button", class: cls }, label);
  b.addEventListener("click", onClick);
  return b;
}

export function buildScreens(root, handlers) {
  const $ = (id) => root.querySelector(id);
  const refs = {
    title: $("#screen-title"),
    solo: $("#screen-solo"),
    practice: $("#screen-practice"),
    how: $("#screen-how"),
    result: $("#screen-result"),
    abort: $("#screen-abort"),
    nonet: $("#screen-nonet"),
    practiceEnd: $("#screen-practice-end"),
    portrait: $("#portrait"),
    btnQuit: $("#btn-quit"),
    btnMute: $("#btn-mute"),
    howPage: 0,
    howCanvas: null,
  };

  // タイトル
  const leftyLabel = el("label", { class: "check" });
  const leftyBox = el("input", { type: "checkbox", id: "chk-lefty" });
  leftyBox.addEventListener("change", () => handlers.lefty(leftyBox.checked));
  leftyLabel.append(leftyBox, el("span", {}, S.lefty));
  refs.leftyBox = leftyBox;
  refs.windNote = el("p", { class: "note wind" }, todayWind().text);
  refs.title.append(
    el("h1", {}, S.title),
    el("p", { class: "lead" }, S.lead),
    el("div", { class: "btn-row" },
      btn(S.btnSolo, handlers.solo, "btn btn-primary"),
      btn(S.btnNet, handlers.net, "btn"),
      btn(S.btnPractice, handlers.practice, "btn"),
    ),
    el("p", { class: "note" }, S.titleNote),
    el("div", { class: "btn-row" }, btn(S.btnHow, handlers.how, "btn btn-small"), leftyLabel),
    refs.windNote,
  );

  // ひとり（先攻・後攻と強さ）
  refs.home = "home";
  const sideRow = el("div", { class: "btn-row side-row" });
  function sideBtn(id, label, note) {
    const b = el("button", { type: "button", class: "btn side-btn", "data-side": id },
      el("span", {}, label), el("small", {}, note));
    b.addEventListener("click", () => {
      refs.home = id;
      handlers.home?.(id);
      sideRow.querySelectorAll(".side-btn").forEach((x) => x.classList.toggle("on", x === b));
    });
    return b;
  }
  const bHome = sideBtn("home", S.homeHome, S.homeHomeNote);
  const bAway = sideBtn("away", S.homeAway, S.homeAwayNote);
  bHome.classList.add("on");
  sideRow.append(bAway, bHome);
  refs.sideRow = sideRow;
  const soloList = el("div", { class: "stack", id: "solo-levels" });
  LEVEL_IDS.forEach((id) => {
    const b = el("button", { type: "button", class: "btn level-btn", "data-level": id },
      el("span", {}, S.levelLabel[id]), el("small", {}, S.levelNote[id]));
    b.addEventListener("click", () => handlers.soloLevel(id, refs.home));
    soloList.append(b);
  });
  refs.soloList = soloList;
  refs.soloRecord = el("p", { class: "note", id: "solo-record" });
  refs.solo.append(
    el("h2", {}, S.soloTitle),
    sideRow,
    soloList,
    refs.soloRecord,
    el("div", { class: "btn-row" }, btn(S.toTitle, handlers.title, "btn btn-small")),
  );

  // れんしゅう
  refs.practiceKind = "bat";
  const prRow = el("div", { class: "btn-row" });
  function prBtn(id, label) {
    const b = el("button", { type: "button", class: "btn", "data-practice": id }, label);
    b.addEventListener("click", () => {
      refs.practiceKind = id;
      prRow.querySelectorAll(".btn").forEach((x) => x.classList.toggle("on", x === b));
    });
    return b;
  }
  const batB = prBtn("bat", S.practiceBat);
  batB.classList.add("on");
  prRow.append(batB, prBtn("pitch", S.practicePitch));
  refs.practice.append(
    el("h2", {}, S.practiceTitle),
    el("p", { class: "lead" }, S.practiceLead),
    prRow,
    el("div", { class: "btn-row" },
      btn(S.practiceStart, () => handlers.practiceStart(refs.practiceKind), "btn btn-primary"),
      btn(S.toTitle, handlers.title, "btn btn-small"),
    ),
  );

  // 遊び方（6ページ）
  refs.howText = el("p", { class: "how-text lead" }, S.how[0]);
  refs.howCanvas = el("canvas", { width: "360", height: "200", "aria-hidden": "true", class: "how-canvas" });
  refs.howDots = el("div", { class: "how-dots" });
  for (let i = 0; i < 6; i++) refs.howDots.append(el("span", { class: i === 0 ? "on" : "" }));
  refs.howPrev = btn(S.howPrev, () => handlers.howPage(-1), "btn btn-small");
  refs.howNext = btn(S.howNext, () => handlers.howPage(1), "btn btn-small");
  refs.howSolo = btn(S.btnSolo, handlers.solo, "btn btn-primary btn-small");
  refs.howSolo.hidden = true;
  refs.how.append(
    el("h2", {}, S.howTitle),
    el("div", { class: "how-body" }, refs.howCanvas, refs.howText),
    refs.howDots,
    el("div", { class: "btn-row" }, refs.howPrev, refs.howNext, refs.howSolo, btn(S.howClose, handlers.title, "btn btn-small")),
  );

  // れんしゅう終了
  refs.practiceEnd.append(
    el("p", { class: "lead" }, S.practiceDone),
    el("div", { class: "btn-row" },
      btn(S.practiceToSolo, handlers.solo, "btn btn-primary"),
      btn(S.practiceAgain, handlers.practice, "btn"),
      btn(S.toTitle, handlers.title, "btn"),
    ),
  );

  // 通信が使えない
  refs.nonet.append(
    el("p", { class: "lead" }, S.noNet),
    el("div", { class: "btn-row" },
      btn(S.btnSolo, handlers.solo, "btn btn-primary"),
      btn(S.btnPractice, handlers.practice, "btn"),
      btn(S.toTitle, handlers.title, "btn btn-small"),
    ),
  );

  // 縦向き
  refs.portrait.append(el("h2", {}, S.portraitTitle), el("p", {}, S.portraitBody));
  return refs;
}

export function setHowPage(refs, i, now = 0) {
  const n = S.how.length;
  refs.howPage = Math.max(0, Math.min(n - 1, i));
  refs.howText.textContent = S.how[refs.howPage];
  const last = refs.howPage === n - 1;
  refs.howPrev.hidden = refs.howPage === 0;
  refs.howNext.hidden = last;
  refs.howSolo.hidden = !last;
  [...refs.howDots.children].forEach((d, k) => {
    d.className = k === refs.howPage ? "on" : "";
  });
  animateGuides(refs, now);
}

export function animateGuides(refs, now) {
  if (!refs.howCanvas) return;
  const ctx = refs.howCanvas.getContext("2d");
  if (!ctx) return;
  drawHowCard(ctx, refs.howPage || 0, now);
}

export function showSoloRecords(refs) {
  if (!storageAvailable()) {
    refs.soloRecord.textContent = S.noStorage;
    return;
  }
  const key = getJstDate().iso;
  const lines = LEVEL_IDS.map((id) => {
    const r = loadSolo(id);
    const parts = [];
    if (r.w > 0) parts.push(`勝ち ${r.w}`);
    if (r.maxMargin > 0) parts.push(`一番の点差 ${r.maxMargin}`);
    if (r.days[key]?.score) parts.push(`今日の最多 ${r.days[key].score}`);
    return parts.length ? `${S.levelLabel[id]} ${parts.join(" ・ ")}` : null;
  }).filter(Boolean);
  refs.soloRecord.textContent = lines.join(" ／ ");
}

export function refreshWind(refs) {
  if (refs.windNote) refs.windNote.textContent = todayWind().text;
}

/** 結果画面。通信では「もう一度つなぐ」。 */
export function renderResult(refs, view, { onAgain, onQuit, onNext, nextLevel, net = false }) {
  const root = refs.result;
  root.textContent = "";
  const youHome = !!view.youAreHome;
  const mine = youHome ? view.scoreHome : view.scoreAway;
  const theirs = youHome ? view.scoreAway : view.scoreHome;
  const winner = view.winner;
  const verdict = winner === "draw" || !winner ? "draw" : (winner === "home") === youHome ? "win" : "lose";
  root.append(el("h2", {}, verdictText(winner || "draw", youHome)));
  root.append(el("p", { class: "lead" }, scoreText(mine ?? 0, theirs ?? 0)));

  const table = el("table", { class: "linescore" });
  const innings = view.lineScore || [[0, 0, 0], [0, 0, 0]];
  const head = el("tr", {}, el("th", {}, ""), ...[1, 2, 3].map((i) => el("th", {}, String(i))), el("th", {}, S.total));
  if ((innings[0] || []).length > 3 || (innings[1] || []).length > 3) {
    head.append(el("th", {}, "4"));
  }
  table.append(el("thead", {}, head));
  const body = el("tbody", {});
  const rows = [
    { label: S.sideAway, you: !youHome, cells: innings[0] || [0, 0, 0], tot: view.scoreAway ?? 0 },
    { label: S.sideHome, you: youHome, cells: innings[1] || [0, 0, 0], tot: view.scoreHome ?? 0 },
  ];
  for (const row of rows) {
    const tr = el("tr", {});
    const lab = el("th", {}, row.label);
    if (row.you) lab.append(el("small", { class: "you" }, ` ${S.you}`));
    tr.append(lab);
    const cells = row.cells.slice();
    const cols = Math.max(3, cells.length, (innings[0] || []).length, (innings[1] || []).length);
    while (cells.length < cols) cells.push("");
    for (const c of cells) tr.append(el("td", {}, String(c)));
    tr.append(el("td", {}, String(row.tot)));
    body.append(tr);
  }
  table.append(body);
  root.append(table);

  const st = view.stats || { hits: 0, hr: 0, so: 0, bb: 0 };
  root.append(el("p", { class: "note" }, [lineHits(st.hits || 0), lineHr(st.hr || 0), lineSo(st.so || 0), lineBb(st.bb || 0)].join(" ／ ")));

  if (nextLevel) {
    const p = el("div", { class: "prompt", id: "next-prompt" },
      el("span", {}, S.nextSkilled),
      btn(S.yes, () => onNext(nextLevel), "btn btn-small btn-primary"),
      btn(S.keep, () => p.setAttribute("hidden", ""), "btn btn-small"),
    );
    root.append(p);
  }

  const row = el("div", { class: "btn-row" },
    btn(net ? S.rematchNet : S.again, onAgain, "btn btn-primary"),
    btn(S.toTitle, onQuit, "btn"),
  );
  if (!net) {
    const d = getJstDate();
    const text = makeShareMessage({
      month: d.month,
      day: d.day,
      mine: mine ?? 0,
      theirs: theirs ?? 0,
      verdict,
      levelId: view.level || "mid",
    });
    const url = sharePageUrl();
    const sh = el("span", { class: "share" }, el("span", { class: "share-label" }, S.share));
    sh.append(el("a", { href: tweetShareUrl({ text, url }), target: "_blank", rel: "noopener noreferrer", "aria-label": S.shareX, html: SVG_X }));
    sh.append(el("a", { href: lineShareUrl({ text, url }), target: "_blank", rel: "noopener noreferrer", "aria-label": S.shareLine, html: SVG_LINE }));
    row.append(sh);
  }
  root.append(row);
  void shareText;
  void introTitle;
  void versusLevel;
}

/** 中断（通信）。 */
export function renderAbort(refs, reason, { onSolo, onPractice, onAgain, onQuit, raced = false, oppIdle = false }) {
  const root = refs.abort;
  root.textContent = "";
  const msg = {
    left: S.abortMid,
    timeout: S.abortMid,
    desync: S.desync,
    invalid: S.desync,
    version: S.versionMismatch,
    "room-full": S.roomFull,
    unavailable: S.noNet,
    lost: S.abortMid,
  }[reason] || S.abortMid;
  const idleMsg = oppIdle && raced && (reason === "left" || reason === "timeout" || reason === "lost") ? (reason === "left" ? S.abortIdleLeft : S.abortIdleLost) : null;
  root.append(el("p", { class: "lead" }, idleMsg || msg));
  const row = el("div", { class: "btn-row" });
  if (reason === "unavailable") {
    row.append(btn(S.btnSolo, onSolo, "btn btn-primary"), btn(S.btnPractice, onPractice, "btn"));
  } else if (reason === "version" || reason === "room-full") {
    row.append(btn(S.again, onAgain, "btn btn-primary"));
  } else if (raced) {
    row.append(btn(S.abortContinueSolo, onSolo, "btn btn-primary"));
    if (reason !== "desync") row.append(btn(S.rematchNet, onAgain, "btn"));
    row.append(btn(S.quit, onQuit, "btn"));
  } else {
    // つながらない案内
    const fail = reason === "timeout" || reason === "lost" || reason === "unavailable";
    if (fail && !raced) {
      root.textContent = "";
      root.append(el("p", { class: "lead" }, reason === "unavailable" ? S.noNet : S.connectFail));
      const r2 = el("div", { class: "btn-row" },
        btn(S.again, onAgain, "btn btn-primary"),
        btn(S.btnSolo, onSolo, "btn"),
        btn(S.btnPractice, onPractice, "btn"),
      );
      root.append(r2);
      return;
    }
    row.append(btn(S.again, onAgain, "btn"), btn(S.btnSolo, onSolo, "btn"), btn(S.quit, onQuit, "btn"));
  }
  root.append(row);
}

/** 撮影・確認用に、つなぐ画面の見た目を strings から組み立てる（本物のロビーは lobby/）。 */
export function renderConnectStub(root, kind = "menu") {
  root.hidden = false;
  root.textContent = "";
  const box = el("div", { class: "connect-stub" });
  if (kind === "menu") {
    box.append(el("h2", {}, S.netTitle), el("div", { class: "btn-row" }, el("span", { class: "btn" }, S.roomCreate), el("span", { class: "btn" }, S.roomJoin)));
  } else if (kind === "wait") {
    box.append(el("h2", {}, S.netTitle), el("p", { class: "lead" }, S.tellCode), el("p", { class: "code" }, "あいうえ"), el("p", { class: "note" }, S.waitingPeer));
  } else if (kind === "fail") {
    box.append(el("p", { class: "lead" }, S.connectFail), el("div", { class: "btn-row" }, el("span", { class: "btn" }, S.again), el("span", { class: "btn" }, S.btnSolo), el("span", { class: "btn" }, S.btnPractice)));
  } else if (kind === "join") {
    box.append(el("h2", {}, S.netTitle), el("p", { class: "lead" }, S.enterCode), el("div", { class: "btn-row" }, el("span", { class: "btn" }, S.enterRoom), el("span", { class: "btn" }, S.eraseOne), el("span", { class: "btn" }, S.eraseAll)));
  }
  root.append(box);
}
