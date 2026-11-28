/** 入力・ループ・画面遷移の配線。エンジンは engine/、通信は net/bridge.mjs（session のイベント）。 */
import * as engine from "./engine/resolve.mjs";
import { BUILD_ID } from "./engine/constants.mjs";
import { createBridge } from "./net/bridge.mjs";
import { VIEW_W, VIEW_H, layoutFor, hitTest } from "./render/scene.mjs";
import { drawFrame, normalizeView } from "./render/draw.mjs";
import { S } from "./render/strings.mjs";
import { buildScreens, animateGuides, showSoloRecords, renderResult, renderAbort, setHowPage, refreshWind } from "./render/screens.mjs";
import { createFx, spawnBits, kickShake, stepFx } from "./render/fx.mjs";
import { sfx, setMuted, unlock, playKind } from "./render/sound.mjs";
import {
  getJstDate,
  todayWind,
  loadMuted,
  saveMuted,
  loadLefty,
  saveLefty,
  loadAiLevel,
  saveAiLevel,
  loadHomePref,
  saveHomePref,
  saveSolo,
} from "./render/share.mjs";

const $ = (id) => document.getElementById(id);
const canvas = $("game");
const ctx = canvas.getContext("2d");
const viewEl = $("view");
const btnMute = $("btn-mute");
const btnQuit = $("btn-quit");

const ui = { now: 0, fx: createFx(), windKind: todayWind().kind };
const PANELS = ["title", "solo", "practice", "how", "result", "abort", "nonet", "practice-end"];

let match = null;
let net = null;
let lobbyExtras = {};
let screen = "title";
let muted = loadMuted();
let lefty = loadLefty();
let inbox = [];
let clock = 0;
let resultShown = false;
let abortShown = false;
let lastLevel = loadAiLevel();
let lastHome = loadHomePref();
let lastMode = "solo";
let paused = false;
let freezeSolo = false;
let quitArmed = false;
let quitArmedAt = 0;
let lastResultKind = null;
let landscapeOk = true;

const refs = buildScreens(document, {
  solo: () => showSoloSelect(),
  practice: () => showScreen("practice"),
  net: () => startNet(),
  how: () => {
    setHowPage(refs, 0, ui.now);
    showScreen("how");
  },
  title: () => quitToTitle(),
  soloLevel: (id, home) => startSolo(id, home),
  practiceStart: (kind) => startPractice(kind),
  howPage: (d) => setHowPage(refs, (refs.howPage || 0) + d, ui.now),
  home: (id) => {
    lastHome = id;
    saveHomePref(id);
  },
  lefty: (v) => {
    lefty = v;
    saveLefty(v);
    if (match) {
      engine.setSwap(match, 0, v);
    }
  },
});

function homeOpt(pref) {
  return pref === "away" ? "opponent" : "player";
}

function applyMatchOpts(m) {
  if (!m) return m;
  engine.setSwap(m, 0, lefty);
  engine.setPortrait(m, !landscapeOk);
  return m;
}

/** 通信中の試合か（時計は begin からの経過）。 */
function netLive() {
  return !!(net && net.bridge && match && match === net.bridge.match);
}
function netNow() {
  return lobbyExtras.clock ? lobbyExtras.clock.now() : Date.now();
}

function dateInfo() {
  return getJstDate();
}

function showScreen(name) {
  screen = name;
  PANELS.forEach((p) => {
    const node = refs[p === "practice-end" ? "practiceEnd" : p];
    if (node) node.hidden = p !== name;
  });
  const lobby = $("lobby");
  if (lobby && name !== "lobby") {
    /* ロビーは startNet が開く */
  }
  viewEl.classList.toggle("on-panel", PANELS.includes(name));
  viewEl.classList.toggle("is-playing", name === "play");
  if (btnQuit) {
    btnQuit.hidden = name !== "play";
    resetQuit();
  }
  if (name === "solo") showSoloRecords(refs);
  if (name === "title") refreshWind(refs);
}

function hideAllPanels() {
  showScreen("play");
}

function showSoloSelect() {
  showScreen("solo");
  const pref = lastHome === "away" ? "away" : "home";
  refs.home = pref;
  refs.sideRow?.querySelectorAll(".side-btn").forEach((b) => b.classList.toggle("on", b.getAttribute("data-side") === pref));
}

function setMatch(m) {
  match = m;
  resultShown = false;
  abortShown = false;
  lastResultKind = null;
  inbox = [];
  clock = m.clock || m.t || 0;
  ui.fx = createFx();
  ui.shotView = null;
  ui.level = lastLevel;
  const d = dateInfo();
  ui.month = d.month;
  ui.day = d.day;
  applyMatchOpts(m);
  hideAllPanels();
}

function startSolo(level, home = lastHome, opts = {}) {
  disposeNet();
  unlock();
  lastLevel = level;
  lastHome = home === "away" ? "away" : "home";
  lastMode = "solo";
  saveAiLevel(level);
  saveHomePref(lastHome);
  const d = dateInfo();
  const m = engine.createMatch({
    seed: opts.seed || d.seed,
    home: homeOpt(lastHome),
    level,
    mode: "solo",
    swap: lefty,
    lefty,
    month: d.month,
    day: d.day,
  });
  setMatch(m);
}

function startPractice(kind, opts = {}) {
  disposeNet();
  unlock();
  lastMode = kind === "pitch" ? "practice-pitch" : "practice-bat";
  const d = dateInfo();
  const m = engine.createMatch({
    seed: opts.seed || d.seed + ":practice",
    home: "player",
    mode: lastMode,
    swap: lefty,
    lefty,
    month: d.month,
    day: d.day,
  });
  setMatch(m);
}

function closeLobbyUi() {
  const root = $("lobby");
  if (!root) return;
  try { net?.lobby?.close?.(); } catch { /* 画面だけ閉じる */ }
  root.textContent = "";
  root.hidden = true;
}

function disposeNet() {
  if (net) {
    try { net.bridge?.dispose?.(); } catch { /* ignore */ }
    try { net.session?.leave?.(); } catch { /* ignore */ }
    try { net.lobby?.close?.(); } catch { /* ignore */ }
  }
  net = null;
  const root = $("lobby");
  if (root) {
    root.textContent = "";
    root.hidden = true;
  }
}

async function startNet(initialRoom = null) {
  unlock();
  disposeNet();
  hideAllPanels();
  match = null;
  resultShown = false;
  abortShown = false;
  lastMode = "net";
  let mod = lobbyExtras.lobbyMod;
  if (!mod) {
    try {
      mod = await import("./lobby/lobby.mjs");
    } catch {
      showScreen("nonet");
      return;
    }
  }
  const root = $("lobby");
  root.hidden = false;
  net = { session: null, lobby: null, role: null, bridge: null };
  const mine = net;
  net.lobby = mod.openLobby({
    root,
    initialRoom,
    ver: BUILD_ID,
    seasonNow: () => dateInfo().seed,
    ...(lobbyExtras.createTransport ? { createTransport: lobbyExtras.createTransport } : {}),
    ...(lobbyExtras.clock ? { clock: lobbyExtras.clock } : {}),
    ...(lobbyExtras.readyDelayMs != null ? { readyDelayMs: lobbyExtras.readyDelayMs } : {}),
    onMatchReady({ role, session, suggested }) {
      if (net !== mine) return;
      closeLobbyUi();
      mine.role = role;
      mine.session = session;
      const d = dateInfo();
      mine.bridge = createBridge({
        engine,
        session,
        role,
        now: netNow,
        seed: () => dateInfo().seed,
        matchOpts: () => ({ swap: lefty, lefty, month: d.month, day: d.day }),
        onMatch: (m) => setMatch(m),
        onAbort: (reason, { finished } = {}) => {
          // 終わった試合の画面は、相手が先に抜けても（left）そのまま見せる
          if (net === mine && !finished) showAbort(reason || "lost");
        },
      });
      // host は 10 秒以内に startMatch を呼ぶ（guest が待ちきれず timeout になる）
      if (role === "host") mine.bridge.startAsHost((suggested && suggested.seed) || d.seed);
    },
    onFallback(kind) {
      closeLobbyUi();
      disposeNet();
      if (kind === "practice") showScreen("practice");
      else showSoloSelect();
    },
    onCancel() {
      closeLobbyUi();
      disposeNet();
      showScreen("title");
    },
  });
}

function quitToTitle() {
  disposeNet();
  match = null;
  showScreen("title");
}

function resetQuit() {
  quitArmed = false;
  quitArmedAt = 0;
  if (match && match.quitAt != null) match.quitAt = null;
  if (btnQuit) btnQuit.textContent = S.quit;
}

/** 「やめる」: 1回目で「もう一度」に変わり、2.2 秒以内の2回目で終わる（engine.requestQuit が時刻の判定）。 */
function onQuitTap() {
  const wall = performance.now() / 1000;
  const t = netLive() ? net.bridge.time() : clock;
  const confirmed = match ? engine.requestQuit(match, t) : false;
  if (quitArmed && confirmed && wall - quitArmedAt <= 2.2) {
    freezeSolo = false;
    const leaving = netLive() ? net.session : null;
    resetQuit();
    if (leaving) { try { leaving.leave(); } catch { /* ignore */ } }
    quitToTitle();
    return;
  }
  quitArmed = true;
  quitArmedAt = wall;
  btnQuit.textContent = S.quitAgain;
  if (!netLive() && lastMode !== "net") freezeSolo = true;
}

/* ---------- 入力 ---------- */

function toLogical(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) * VIEW_W) / r.width, y: ((ev.clientY - r.top) * VIEW_H) / r.height };
}

function pushPointer(type, ev) {
  if (screen !== "play") return;
  if (!landscapeOk) return;
  const p = toLogical(ev);
  // やめる・消音は HTML。キャンバスへは渡さない
  // 通信中は、指が触れた瞬間の試合時計（フレームの頭ではなく）を刻む。「打つ」の down が時刻になる。
  inbox.push({ type, id: ev.pointerId, x: p.x, y: p.y, t: netLive() ? Math.max(clock, net.bridge.time()) : clock });
}

canvas.addEventListener("pointerdown", (ev) => {
  if (screen !== "play") return;
  ev.preventDefault();
  unlock();
  pushPointer("down", ev);
});
window.addEventListener("pointermove", (ev) => {
  if (screen !== "play") return;
  pushPointer("move", ev);
});
for (const t of ["pointerup", "pointercancel"]) {
  window.addEventListener(t, (ev) => {
    if (screen !== "play") return;
    pushPointer(t === "pointerup" ? "up" : "cancel", ev);
  });
}
for (const t of ["touchstart", "touchmove"]) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("gesturestart", (e) => e.preventDefault());

btnMute.addEventListener("click", () => {
  muted = !muted;
  applyMute();
  saveMuted(muted);
});
btnQuit.addEventListener("click", (ev) => {
  ev.preventDefault();
  ev.stopPropagation();
  onQuitTap();
});

function applyMute() {
  setMuted(muted);
  btnMute.setAttribute("aria-pressed", muted ? "true" : "false");
  btnMute.setAttribute("aria-label", muted ? S.unmute : S.mute);
}

/* ---------- 縦向き ---------- */

function isPortrait() {
  return window.innerHeight > window.innerWidth;
}

function applyOrientation() {
  const p = isPortrait();
  landscapeOk = !p;
  refs.portrait.hidden = !p;
  if (match) engine.setPortrait(match, p);
  if (p) {
    inbox = [];
    if (lastMode !== "net") freezeSolo = true;
  } else if (!quitArmed) {
    freezeSolo = false;
  }
}

window.addEventListener("resize", () => {
  applyOrientation();
  fitView();
});
window.addEventListener("orientationchange", applyOrientation);

document.addEventListener("visibilitychange", () => {
  if (document.hidden && lastMode !== "net") freezeSolo = true;
  else if (!document.hidden && landscapeOk && !quitArmed) freezeSolo = false;
});

function fitView() {
  const w = viewEl.getBoundingClientRect().width;
  viewEl.style.setProperty("--u", `${w / VIEW_W}px`);
}

/* ---------- ループ ---------- */

function afterTick() {
  if (!match) return;
  const v = normalizeView(currentView(), ui);
  if (v.resultKind && v.resultKind !== lastResultKind) {
    lastResultKind = v.resultKind;
    playKind(v.resultKind);
    if (v.resultKind === "hr") {
      kickShake(ui.fx, 1);
      spawnBits(ui.fx, 422, 160, 18);
    } else if (["single", "double", "triple", "infield"].includes(v.resultKind)) {
      kickShake(ui.fx, 0.4);
      spawnBits(ui.fx, 422, 180, 8);
    }
    if (v.sideOver || v.resultKind === "change") sfx.change();
  }
  if (v.phase === "set") lastResultKind = null;

  const practiceOver = v.phase === "practice-end" || match.over?.practice || (match.practice && match.phase === "over");
  if (practiceOver && !resultShown) {
    resultShown = true;
    showScreen("practice-end");
    return;
  }
  if (match.over?.aborted && !abortShown) {
    showAbort(match.over.reason || "lost");
    return;
  }
  if ((v.phase === "gameover" || match.phase === "gameover" || match.phase === "over") && !resultShown) {
    resultShown = true;
    const view = v;
    if (lastMode === "solo") {
      const youHome = view.youAreHome;
      const mine = youHome ? view.scoreHome : view.scoreAway;
      const theirs = youHome ? view.scoreAway : view.scoreHome;
      const verdict = view.winner === "draw" || !view.winner ? "draw" : (view.winner === "home") === youHome ? "win" : "lose";
      saveSolo(lastLevel, {
        verdict,
        mine,
        margin: verdict === "win" ? mine - theirs : 0,
        dateKey: dateInfo().iso,
      });
      let next = null;
      if (verdict === "win" && lastLevel !== "skilled") next = "skilled";
      renderResult(refs, view, {
        onAgain: () => startSolo(lastLevel, lastHome),
        onQuit: quitToTitle,
        onNext: (lv) => startSolo(lv, lastHome),
        nextLevel: next,
        net: false,
      });
      if (verdict === "win") sfx.win();
      else if (verdict === "lose") sfx.lose();
    } else if (lastMode === "net") {
      renderResult(refs, view, {
        onAgain: () => {
          if (net?.session?.rematch?.()) {
            /* 相手待ち */
          } else startNet();
        },
        onQuit: quitToTitle,
        net: true,
      });
    }
    showScreen("result");
  }
}

function showAbort(reason) {
  abortShown = true;
  const raced = !!(match && (match.n || 0) > 0);
  renderAbort(refs, reason, {
    raced,
    oppIdle: !!(match && match.over && match.over.oppIdle),
    onSolo: () => startSolo(lastLevel, lastHome),
    onPractice: () => showScreen("practice"),
    onAgain: () => {
      disposeNet();
      startNet();
    },
    onQuit: quitToTitle,
  });
  showScreen("abort");
}

function advance(sec) {
  if (quitArmed && performance.now() / 1000 - quitArmedAt > 2.2) {
    resetQuit();
    if (landscapeOk) freezeSolo = false;
  }
  if (netLive()) advanceNet(sec);
  else advanceLocal(sec);
  afterTick();
  if (screen === "how") animateGuides(refs, ui.now);
  draw();
}

/** 通信中: 試合の時計は begin からの経過（両端末で同じ瞬間が 0）。止まらない。 */
function advanceNet(sec) {
  const b = net.bridge;
  if (!b.aborted) {
    b.updateLead();
    const t = b.time();
    if (t >= 0) {
      for (const ev of inbox) engine.pointer(match, ev);
      inbox = [];
      clock = t;
      engine.advance(match, t);
      b.step();
    } else inbox = [];
  }
  ui.now += sec;
  stepFx(ui.fx, sec);
}

function advanceLocal(sec) {
  const frozen = freezeSolo && lastMode !== "net";
  let rem = sec;
  let first = true;
  while (rem > 1e-9) {
    const step = Math.min(rem, 1 / 60);
    if (match && !frozen) {
      if (first) {
        for (const ev of inbox) {
          ev.t = clock;
          engine.pointer(match, ev);
        }
        inbox = [];
      }
      clock += step;
      engine.advance(match, clock);
    } else if (first) inbox = [];
    first = false;
    rem -= step;
    ui.now += step;
    stepFx(ui.fx, step);
  }
}

/** 止めたまま 1 フレームだけ描く（撮影用）。結果の画面などは afterTick が出す。 */
function advanceLocalShot() {
  afterTick();
  draw();
}

function currentView() {
  if (ui.shotView) return ui.shotView;
  if (match) {
    const v = engine.view(match);
    if (match.reconnecting) v.reconnecting = true;
    return v;
  }
  return null;
}

function draw() {
  ui.windKind = todayWind().kind;
  drawFrame(ctx, currentView(), ui);
}

let last = 0;
function frame(ts) {
  if (!last) last = ts;
  const real = Math.min(2, Math.max(0, (ts - last) / 1000));
  last = ts;
  if (real > 0 && !paused) advance(real);
  requestAnimationFrame(frame);
}

function boot() {
  document.documentElement.lang = "ja";
  canvas.setAttribute("aria-label", S.canvasLabel);
  if (refs.leftyBox) refs.leftyBox.checked = lefty;
  applyMute();
  fitView();
  applyOrientation();
  refreshWind(refs);
  showScreen("title");
  const q = new URLSearchParams(location.search).get("r");
  if (q) startNet(q);
  draw();
  requestAnimationFrame((t) => {
    last = t;
    requestAnimationFrame(frame);
  });
}

/** テスト・確認用。同じモジュールを import() すると同じ実体が取れる。 */
export function getPlayApi() {
  return {
    get match() { return match; },
    get screen() { return screen; },
    get net() { return net; },
    get ui() { return ui; },
    get clock() { return clock; },
    get lefty() { return lefty; },
    get quitArmed() { return quitArmed; },
    get freezeSolo() { return freezeSolo; },
    advance,
    inject(events) { inbox.push(...events); },
    pointer: (ev) => match && engine.pointer(match, ev),
    pause(v = true) { paused = !!v; },
    setFreeze(v) { freezeSolo = !!v; },
    startSolo,
    startPractice,
    startNet,
    showScreen,
    afterTick,
    draw,
    setMatch,
    showAbort,
    onQuitTap,
    resetQuit,
    quitToTitle,
    /** 撮影・確認用: 用意した試合を、止めたまま見せる。 */
    present(m) {
      ui.shotView = null;
      setMatch(m);
      paused = true;
      advanceLocalShot();
    },
    setHowPage: (i) => { setHowPage(refs, i, ui.now); showScreen("how"); },
    layoutFor,
    hitTest,
    engine,
  };
}

export function bootPlay(opts = {}) {
  if (opts.lobby) lobbyExtras = { ...opts.lobby };
  boot();
  return getPlayApi();
}

const noBoot = globalThis.__YAKYU_NO_BOOT__;
if (!noBoot) boot();
