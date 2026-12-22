/** `test` typed with the web engine's `browser` fixture and this config's `platform` service. */
import { test as base } from '@e2e-dev/web';
import type config from '../e2e.config.ts';

export const test = base.extend<{}, {}, typeof config>({});
export { describe } from '@e2e-dev/web';
export { expect } from 'e2e';
