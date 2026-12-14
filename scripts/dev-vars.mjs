// Make sure .dev.vars (local-only secrets) signs you in on localhost, without wiping keys you added.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const file = '.dev.vars';
const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
const lines = text.split('\n').filter((l) => l.trim());
const has = (k) => lines.some((l) => l.startsWith(`${k}=`));
if (!has('DEV_EMAIL')) lines.unshift('DEV_EMAIL=dev@local');
if (!has('USDA_API_KEY')) lines.push('# USDA_API_KEY=paste-your-key-here   (remove the # to turn it on)');
writeFileSync(file, lines.join('\n') + '\n');
console.log(`${file} ready (${lines.filter((l) => !l.startsWith('#')).map((l) => l.split('=')[0]).join(', ')})`);
