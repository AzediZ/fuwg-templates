// Builds data/templates.json from data/entries/<category>/<id>.json. Run: node scripts/build-index.mjs
// Edit-key hashes stay out of the public index.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const templates = [];
for (const category of ['army', 'ship', 'plane']) {
  const dir = join(root, 'data', 'entries', category);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const entry = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (entry.category !== category || !entry.name) throw new Error('not a template');
      delete entry.editKeyHash;
      templates.push(entry);
    } catch (err) {
      console.warn(`Skipping ${category}/${file}: ${err.message}`);
    }
  }
}
templates.sort((a, b) => String(b.created).localeCompare(String(a.created)));
writeFileSync(join(root, 'data', 'templates.json'), JSON.stringify({ generated: new Date().toISOString(), count: templates.length, templates }) + '\n');
console.log(`Indexed ${templates.length} templates.`);
