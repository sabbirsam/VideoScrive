// Runs after `npm install`. Copies the Transformers.js browser bundle into src/vendor, because GitHub push
// protection mistakes a model name in it for an API key and refuses commits that contain it.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const from = path.join(root, 'node_modules/@huggingface/transformers/dist/transformers.min.js');
const to = path.join(root, 'src/vendor/transformers/transformers.min.js');

if (fs.existsSync(from)) { fs.copyFileSync(from, to); console.log('Copied transformers.min.js to src/vendor/transformers'); }
else if (!fs.existsSync(to)) console.warn('transformers.min.js is missing: run npm install with dev dependencies, or the AI picture tools will not work');
