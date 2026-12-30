// Writes the default "VideoScrive" sound set (from src/core/synth.js presets) into content/sound_effects/VideoScrive.
import fs from 'node:fs';
import path from 'node:path';
import { renderSound, toWav, SOUND_PRESETS } from '../src/core/synth.js';
const dir = path.join(import.meta.dirname, '..', 'content', 'sound_effects', 'VideoScrive'); fs.mkdirSync(dir, { recursive: true });
for (const [name, recipe] of Object.entries(SOUND_PRESETS)) { const f = path.join(dir, name + '.wav'); fs.writeFileSync(f, toWav(renderSound(recipe))); console.log(name, fs.statSync(f).size); }
