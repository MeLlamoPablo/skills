// Loads the project's own Playwright, so the skill installs nothing.
// PROJECT is the folder whose node_modules hold Playwright (default: the current folder).
import { createRequire } from 'module';
import path from 'path';

const project = path.resolve(process.env.PROJECT || process.cwd());
const require = createRequire(path.join(project, 'package.json'));
let playwright;
for (const name of ['playwright-core', 'playwright', '@playwright/test']) {
  try {
    playwright = require(name);
    break;
  } catch {}
}
if (!playwright) {
  throw new Error(`No Playwright found from ${project}. Set PROJECT to the folder with the e2e tests' node_modules.`);
}
export const { chromium } = playwright;
