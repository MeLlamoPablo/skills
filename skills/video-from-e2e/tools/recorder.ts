// Copied next to the project's e2e specs as zz-demo-recorder.ts for one recording, then deleted
// (skill video-from-e2e). Records pages with the DevTools screencast (Chromium only) and makes the
// test act at a person's pace, logging where the pointer goes.
import * as fs from 'fs';
import type { Locator, Page } from '@playwright/test';

const directory = process.env.DEMO_DIRECTORY!;
// Pages narrower than this are filmed in the phone frame: taps instead of a pointer
const phoneWidth = 600;
fs.mkdirSync(directory, { recursive: true });
const log: object[] = [];
const pageIds = new WeakMap<Page, string>();
let human = false;
const now = () => Date.now() / 1000;
const save = () => fs.writeFileSync(`${directory}/log.json`, JSON.stringify(log, null, 1));

export function mark(name: string) {
  log.push({ type: 'mark', name, t: now() });
  save();
}
export function setHuman(on: boolean) {
  human = on;
  mark(on ? 'human-on' : 'human-off');
}

export async function record(page: Page, id: string) {
  pageIds.set(page, id);
  fs.mkdirSync(`${directory}/${id}`, { recursive: true });
  const viewport = page.viewportSize()!;
  log.push({ type: 'page', page: id, t: now(), viewport });
  save();
  const cdp = await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame', async (frame) => {
    const t = frame.metadata.timestamp ?? now();
    fs.writeFileSync(`${directory}/${id}/${t.toFixed(4)}.jpg`, Buffer.from(frame.data, 'base64'));
    await cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 88,
    maxWidth: viewport.width * 2,
    maxHeight: viewport.height * 2,
    everyNthFrame: 1
  });
}

// Rules every recording follows, so a plan cannot get them wrong:
// - The page scrolls before an action whose element sits low (or high) on the screen, so the
//   pointer or the tap stays around 40% of the height and the viewer sees what comes below it
//   (a pointer working at the bottom edge looks wrong: a person would have scrolled).
// - Positions are logged in the screenshot's pixels. A phone shows a page wider than its screen
//   zoomed out, and boundingBox() gives the page's pixels: the taps landed below their fields.
// - A person looks at the outcome before moving on. Playwright checks it the instant it appears,
//   so the first passing check after an action holds the story for lookAtOutcomeSeconds
//   (otherwise each result shows for a blink). The instrumented spec wraps its own `expect`:
//   `const expect = humanExpect(baseExpect)`.
// Seconds of the recording: the phone's clips play at ~0.6x, so its pause is shorter (both ~2.2 s
// of video)
const lookAtOutcomeSeconds = { laptop: 2.1, phone: 1.3 };
let lastActionAt = 0;
let lastActionOnPhone = false;
let lastLookAt = 0;
async function lookAtOutcome() {
  if (!human || lastActionAt <= lastLookAt) return;
  lastLookAt = now();
  mark('look');
  await new Promise((resolve) => setTimeout(resolve, (lastActionOnPhone ? lookAtOutcomeSeconds.phone : lookAtOutcomeSeconds.laptop) * 1000));
  lastLookAt = now();
}
function holdAfter(matchers: any): any {
  return new Proxy(matchers, {
    get(target, name) {
      const value = target[name];
      if (name === 'not' || name === 'soft') return holdAfter(value);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const result = value.apply(target, args);
        return result && typeof result.then === 'function' ? result.then(async (r: unknown) => { await lookAtOutcome(); return r; }) : result;
      };
    }
  });
}
export function humanExpect<T extends Function>(baseExpect: T): T {
  return new Proxy(baseExpect, {
    apply: (target, self, args: unknown[]) => holdAfter((target as any)(...args))
  });
}

const comfortableBand = { top: 0.12, bottom: 0.68, target: 0.4 };

async function onScreen(locator: Locator) {
  return locator.first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    const visual = window.visualViewport!;
    return {
      x: (box.left + Math.min(box.width / 2, 60) - visual.offsetLeft) * visual.scale,
      y: (box.top + box.height / 2 - visual.offsetTop) * visual.scale,
      scale: visual.scale,
      screenHeight: visual.height * visual.scale
    };
  });
}

// A smooth scroll takes a few hundred milliseconds: wait until the element stops moving
async function waitUntilStill(locator: Locator) {
  let last = NaN;
  for (let still = 0, tries = 0; still < 3 && tries < 40; tries++) {
    const { y } = await onScreen(locator);
    still = y === last ? still + 1 : 0;
    last = y;
    await locator.page().waitForTimeout(50);
  }
}

async function scrollIntoComfortableBand(locator: Locator) {
  const page = locator.page();
  await locator.first().scrollIntoViewIfNeeded().catch(() => {});
  let where = await onScreen(locator);
  const outside = () =>
    where.y < where.screenHeight * comfortableBand.top || where.y > where.screenHeight * comfortableBand.bottom;
  if (!outside()) return where;
  const distance = (where.y - where.screenHeight * comfortableBand.target) / where.scale;
  await page.evaluate((top) => window.scrollBy({ top, behavior: 'smooth' }), distance);
  await waitUntilStill(locator);
  where = await onScreen(locator);
  if (outside()) {
    // Inside a scrolling box of its own: centre it there
    await locator.first().evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    await waitUntilStill(locator);
    where = await onScreen(locator);
  }
  return where;
}

async function point(locator: Locator) {
  const page = locator.page();
  const id = pageIds.get(page);
  if (!human || !id) return;
  const where = await scrollIntoComfortableBand(locator).catch(() => null);
  if (!where) return;
  await page.waitForTimeout(120);
  lastActionAt = now();
  lastActionOnPhone = page.viewportSize()!.width < phoneWidth;
  const { x, y } = where;
  if (page.viewportSize()!.width < phoneWidth) {
    await page.waitForTimeout(250);
    log.push({ type: 'tap', page: id, t: now(), x, y });
    await page.waitForTimeout(150);
  } else {
    const t0 = now();
    await page.waitForTimeout(500);
    await page.mouse.move(x, y);
    log.push({ type: 'move', page: id, t0, t1: t0 + 0.5, x, y });
    await page.waitForTimeout(120);
    log.push({ type: 'click', page: id, t: now(), x, y });
  }
  save();
}

export function installHuman(sample: Locator) {
  const prototype = Object.getPrototypeOf(sample);
  const original = { ...Object.fromEntries(['click', 'check', 'uncheck', 'selectOption', 'fill'].map((k) => [k, prototype[k]])) };
  for (const name of ['click', 'check', 'uncheck', 'selectOption']) {
    prototype[name] = async function (this: Locator, ...args: unknown[]) {
      await point(this);
      return original[name].apply(this, args);
    };
  }
  prototype.fill = async function (this: Locator, value: string, options?: object) {
    if (!human || !pageIds.get(this.page())) return original.fill.call(this, value, options);
    await point(this);
    await original.fill.call(this, '');
    await this.pressSequentially(value, { delay: 40, timeout: 20_000 }).catch(() => {});
    const typed = await this.inputValue().catch(() => value);
    if (typed !== value) await original.fill.call(this, value);
  };
}
