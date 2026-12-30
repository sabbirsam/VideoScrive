// After `npm run dist`: writes dist/latest.json for the installer, so VideoScrive can find and check the update.
// Copy latest.json and the installer into the team's update folder (or web space).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = path.join(import.meta.dirname, '..'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const file = `VideoScrive-Setup-${pkg.version}.exe`, full = path.join(root, 'dist', file);
if (!fs.existsSync(full)) { console.error(`Build first: ${full} is missing`); process.exit(1); }
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex'), notes = process.argv.slice(2).join(' ');
fs.writeFileSync(path.join(root, 'dist', 'latest.json'), JSON.stringify({ version: pkg.version, file, sha256, notes }, null, 2));
console.log(`dist/latest.json: ${pkg.version} ${sha256}`);
