import { cssFrom } from './css';
import { tokens } from './tokens';

export { chart, colors, fonts, gradients, radii, shadows, syntax, syntaxLight, text, tokens, tracking, type Tokens } from './tokens';

/** The contents of theme.css for these tokens. */
export const themeCss = (t = tokens) => cssFrom(t);
