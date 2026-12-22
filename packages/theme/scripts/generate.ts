import { writeFileSync } from 'node:fs';
import { cssFrom } from '../src/css.ts';
import { tokens } from '../src/tokens.ts';

writeFileSync(new URL('../theme.css', import.meta.url), cssFrom(tokens));
console.log('theme.css written');
