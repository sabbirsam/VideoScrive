// Hub for the feature modules, so several features can be built side by side without editing the same files.
import * as lottie from './feat-lottie.js';
import * as cursor from './feat-cursor.js';
import * as multicam from './feat-multicam.js';
import * as ai from './feat-ai.js';
import * as update from './feat-update.js';
import * as textedit from './feat-textedit.js';
import * as shorts from './feat-shorts.js';
import * as audioTests from './feat-audio-tests.js';
import * as extras from './feat-extras.js';
import * as uitests from './feat-uitests.js';
import * as scenes from './feat-scenes.js';
import * as voice from './feat-voice.js';
import * as skill from './feat-skill.js';
import * as lean from './feat-lean.js';
import * as demo from './feat-demo.js';
import * as about from './feat-about.js';
import * as packs from './feat-packs.js';
import * as recorder from './feat-recorder.js';
import * as hints from './feat-hints.js';
import * as three from './feat-three.js';
import * as marks from './feat-marks.js';
const ALL = [lottie, cursor, multicam, ai, update, textedit, shorts, audioTests, extras, uitests, scenes, voice, skill, lean, demo, about, packs, recorder, hints, three, marks];
export function registerTools(kit) { for (const f of ALL) f.register?.(kit); }
export function featureActions(app, ui, A, x) { return Object.assign({}, ...ALL.map((f) => f.actions?.(app, ui, A, x) || {})); }
export function addMenus(MENUS) { for (const f of ALL) for (const [k, names] of Object.entries(f.menus || {})) if (MENUS[k]) for (const n of names) if (!MENUS[k].includes(n)) MENUS[k].push(n); }
export async function featureSelftests(ctx) { for (const f of ALL) await f.selftests?.(ctx); }
