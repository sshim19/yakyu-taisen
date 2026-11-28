// つなぐ画面の流れ（DOM を知らない）。view は show(name, props) / update(name, props) だけを持つ。
// 画面: menu → host（合言葉・QR・URL）/ join（五十音パッド）→ connecting → connected → onMatchReady
//        つながらないとき: failed（もう一度 / ひとりで / れんしゅう）

import { createPitchSession } from "../net/pitch-session.mjs";
import { realClock } from "../net/virtual-clock.mjs";
import { createTrysteroTransport } from "../net/transport-trystero.mjs";
import { generateCode, roomName, roomUrl, parseRoomParam, createPad, CODE_LENGTH } from "../net/codes.mjs";
import { failureFor } from "./copy.mjs";

/** 今日のシード `yakyu-taisen:YYYY-MM-DD`（端末の日付。通信ではホストの日付を start で送る）。 */
export function todaySeed(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `yakyu-taisen:${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function createLobbyController(opts) {
  const { view, onMatchReady = () => {}, onFallback = () => {}, onCancel = () => {} } = opts;
  const clock = opts.clock ?? realClock;
  const createTransport = opts.createTransport ?? (() => createTrysteroTransport());
  const readyDelayMs = opts.readyDelayMs ?? 1200;
  const ver = opts.ver ?? "dev";
  const pad = createPad();
  let gen = 0;
  let cur = null;
  let last = null;
  let screen = null;

  const SEED_RE = /^[0-9A-Za-z:_-]{1,40}$/;
  const resolveSeed = () => {
    const sn = typeof opts.seasonNow === "function" ? opts.seasonNow() : opts.seasonNow;
    if (typeof sn === "string" && SEED_RE.test(sn)) return sn;
    const c = typeof opts.courseNow === "function" ? opts.courseNow() : opts.courseNow;
    if (typeof c === "string" && SEED_RE.test(c)) return c;
    return todaySeed();
  };
  const show = (name, props = {}) => {
    if (screen === name && view.update) view.update(name, props);
    else { screen = name; view.show(name, props); }
  };

  function cleanup({ leave = true } = {}) {
    gen++;
    if (cur) {
      clock.clearTimer(cur.readyTimer);
      for (const off of cur.offs) off();
      if (leave) { try { cur.session.leave(); } catch { /* 無視 */ } }
      cur = null;
    }
  }

  function fail(reason, role, peerSeen) {
    const f = failureFor(reason, { role, peerSeen });
    cleanup({ leave: false });
    show("failed", { reason, message: f.message, actions: f.actions });
  }

  function begin(role, code) {
    cleanup();
    const my = gen;
    last = { role, code };
    show(role === "host" ? "host" : "connecting", role === "host" ? hostProps(code) : { role, code });
    run(my, role, code);
  }

  function run(my, role, code) {
    const transport = createTransport();
    const state = { role, code, transport, offs: [], peerSeen: false, readyTimer: null, session: null };
    transport.onPeerJoin(() => { state.peerSeen = true; });
    const session = createPitchSession({
      transport, role, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, ver, random: opts.random,
    });
    state.session = session;
    cur = state;
    state.offs.push(session.on("abort", ({ reason }) => { if (my === gen) fail(reason, role, state.peerSeen); }));
    state.offs.push(session.on("state", (s) => {
      if (my !== gen || s !== "ready" || state.readyTimer) return;
      show("connected", { role });
      state.readyTimer = clock.setTimer(() => {
        if (my !== gen || cur !== state) return;
        const handed = cur;
        for (const off of handed.offs) off();
        cur = null;
        gen++;
        onMatchReady({ role, session, suggested: { seed: resolveSeed() } });
      }, readyDelayMs);
    }));
    session.connect({ room: roomName(code), password: code, maxUsers: 2 });
  }

  const hostProps = (code) => ({ code, url: roomUrl(code, opts.baseUrl) });

  const api = {
    get screen() { return screen; },
    get pad() { return pad; },
    start() {
      const code = opts.initialRoom ? parseRoomParam(opts.initialRoom) : null;
      if (code) return begin("guest", code);
      if (opts.initialRoom) { show("join", { value: "", complete: false, invalid: true }); return undefined; }
      show("menu", {});
      return undefined;
    },
    chooseHost() { return begin("host", generateCode(opts.randomInt)); },
    chooseJoin() { cleanup(); pad.clear(); show("join", padProps()); },
    padPush(ch) { if (pad.push(ch)) show("join", padProps()); },
    padBack() { pad.back(); show("join", padProps()); },
    padClear() { pad.clear(); show("join", padProps()); },
    submitJoin() { if (pad.complete) return begin("guest", pad.value); return undefined; },
    retry() {
      if (!last) { show("menu", {}); return undefined; }
      return last.role === "host" ? begin("host", generateCode(opts.randomInt)) : begin("guest", last.code);
    },
    toMenu() { cleanup(); pad.clear(); show("menu", {}); },
    fallback(kind) { cleanup(); onFallback(kind === "practice" ? "practice" : "solo"); },
    cancel() { cleanup(); onCancel(); },
    destroy() { cleanup(); },
  };
  const padProps = () => ({ value: pad.value, complete: pad.complete, length: CODE_LENGTH });
  return api;
}
