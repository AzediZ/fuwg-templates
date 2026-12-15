// Rebuilds data/templates.json from data/entries/**. Run: node scripts/build-index.mjs
import { buildIndex } from './lib.mjs';

const index = buildIndex(process.cwd());
console.log(`Indexed ${index.count} templates.`);
