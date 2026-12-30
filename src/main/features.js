// Main-process side of the feature modules.
import * as lottie from './feat-lottie.js';
import * as cursor from './feat-cursor.js';
import * as multicam from './feat-multicam.js';
import * as ai from './feat-ai.js';
import * as update from './feat-update.js';
import * as extras from './feat-extras.js';
import * as scenes from './feat-scenes.js';
import * as voice from './feat-voice.js';
import * as skill from './feat-skill.js';
import * as demo from './feat-demo.js';
import * as packs from './feat-packs.js';
import * as recorder from './feat-recorder.js';
export const handlers = (ctx) => Object.assign({}, ...[lottie, cursor, multicam, ai, update, extras, scenes, voice, skill, demo, packs, recorder].map((f) => f.handlers?.(ctx) || {}));
