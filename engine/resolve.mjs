/** 契約の入口（DESIGN §12）。B と C はここだけ import すればよい。 */
export { createMatch, pointer, advance, drainOutbox, netWind, netThrow, netSwing, netAutoBall, netRetry, setPortrait, setSwap, requestQuit, abortMatch } from "./match.mjs";
export { viewOf as view } from "./view.mjs";
export { resolvePitch, fingerprint } from "./rules.mjs";
export { plateFromThrow, releaseQ, apparent, truePos, flightTime } from "./pitch.mjs";
export { AI_LEVELS, LEVELS, LAYOUT, K, PITCH_NAMES, VIEW_W, VIEW_H, DT } from "./constants.mjs";
export { dailySeed, jstDate, windFromSeed, hashSeed } from "./rng.mjs";
export { batterRects, padToZone, zoneToPad } from "./input-batter.mjs";
export { pitcherRects, fingerToAim, aimToFinger } from "./input-pitcher.mjs";
