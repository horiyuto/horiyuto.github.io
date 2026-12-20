// node chip-fab/tests/e2e.mjs — plays ナノ町工場 in headless Chrome/Edge at phone and PC sizes
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync } from 'node:fs';
import { launch, serve, sleep } from '../../minesweeper/tests/cdp.mjs';

const artifacts = process.env.ARTIFACTS_DIR || path.join(tmpdir(), 'chip-fab-e2e');
mkdirSync(artifacts, { recursive: true });
const server = await serve(path.resolve(import.meta.dirname, '../..'));
const browser = await launch();
const URL_ = `${server.origin}/chip-fab/?debug=1&seed=3`;

async function scenario(name, size, body) {
  const page = await browser.newPage();
  await page.emulate(size);
  const center = (selector) => page.eval(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) throw Error('missing: ' + ${JSON.stringify(selector)});
    node.scrollIntoView({ block: 'center' });
    const r = node.getBoundingClientRect();
    if (r.width < 1 || r.x < 0 || r.x + r.width > innerWidth + 1) throw Error('offscreen: ' + ${JSON.stringify(selector)});
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!node.contains(hit)) throw Error('covered: ' + ${JSON.stringify(selector)} + ' by ' + (hit && hit.outerHTML.slice(0, 60)));
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);
  const press = async (selector) => {
    const [x, y] = await center(selector);
    if (size.touch) await page.tap(x, y);
    else await page.click(x, y);
    await sleep(120);
  };
  const shot = (n) => page.screenshot(path.join(artifacts, `${name}-${n}.png`));
  const day = () => page.eval('chipFab.s.day');
  const closeModals = async () => {
    for (let i = 0; i < 12 && (await page.eval('chipFab.modalOpen')); i++) await press('.modal [data-mb]:last-of-type');
  };
  try {
    await body({ page, press, shot, day, closeModals });
    assert.equal(await page.eval('document.documentElement.scrollWidth <= innerWidth'), true, 'no sideways scroll');
    assert.deepEqual(page.errors, [], 'no errors in the console');
    console.log(`ok - ${name}`);
  } catch (error) {
    await shot('failed').catch(() => {});
    throw new Error(`${name}: ${error.message}`);
  }
}

const phone = { width: 375, height: 667, mobile: true, touch: true, dpr: 2 };

try {
  await scenario('phone-loop', phone, async ({ page, press, shot, day, closeModals }) => {
    await page.goto(URL_);
    assert.equal(await page.eval('document.querySelector("#continueBtn").hidden'), true, 'no save yet');
    await shot('01-title');
    await press('#newBtn');
    assert.equal(await page.eval('document.querySelector(".modal h2").textContent'), 'ようこそ、社長！');
    await press('.modal [data-mb="0"]');
    await shot('02-start');
    assert.equal(await page.waitFor('chipFab.audio.playing', 8000), true, 'BGM starts after the first tap');

    // Opening a sheet stops time.
    await page.eval('chipFab.setSpeed(3)');
    await press('#tabs [data-tab="orders"]');
    const stopped = await day();
    await sleep(500);
    assert.equal(await day(), stopped, 'time waits while a sheet is open');
    // Take the doable foundry order.
    await page.waitFor('document.querySelector("[data-act=accept]:not(:disabled)")');
    await press('[data-act="accept"]:not(:disabled)');
    assert.equal(await page.eval('chipFab.s.contracts.length'), 1);
    await press('.seg [data-v="contracts"]');
    assert.match(await page.eval('document.querySelector("#sheetBody").innerText'), /初回納品/);
    await shot('03-contract');
    await press('.sheet .close');

    // Hire someone and send a person to training.
    await press('#tabs [data-tab="staff"]');
    await press('.seg [data-v="hire"]');
    await press('[data-act="hire"]:not(:disabled)');
    assert.equal(await page.eval('chipFab.s.staff.length'), 4);
    await press('.seg [data-v="list"]');
    await press('[data-act="trainMenu"]');
    await press('.modal [data-act="train"]:not(:disabled)');
    assert.equal(await page.eval('chipFab.s.staff.filter(p => p.away).length'), 1);
    await press('.sheet .close');

    // Start a chip and let half a year pass.
    await press('#tabs [data-tab="dev"]');
    await press('[data-act="design"]');
    assert.ok(await page.eval('!!chipFab.s.project'));
    await shot('04-design');
    await press('.sheet .close');
    await page.eval('chipFab.step(180)');
    assert.ok(await page.eval('chipFab.s.chips.length >= 1'), 'the chip is finished');
    assert.ok(await page.eval('chipFab.s.stats.shipped > 0'), 'the first wafers shipped');
    assert.ok(await page.eval('document.querySelectorAll("#log li").length > 5'));
    await shot('05-half-year');
    await closeModals();
    if (await page.eval('!!chipFab.sheet')) await press('.sheet .close');

    // Play screens stay free of source notes; the market card does not open one either.
    for (const tab of ['staff', 'dev', 'orders', 'invest', 'biz']) {
      await press(`#tabs [data-tab="${tab}"]`);
      const views = await page.eval('[...document.querySelectorAll(".sheet .seg button")].map((b) => b.dataset.v)');
      for (const v of views.length ? views : [null]) {
        if (v) await press(`.seg [data-v="${v}"]`);
        assert.equal(await page.eval('document.querySelectorAll("#layer .real, #layer .src, #layer details.note-item").length'), 0, `no notes in ${tab}${v ? `/${v}` : ''}`);
      }
      await press('.sheet .close');
    }
    await press('#dash [data-act="market"]');
    assert.equal(await page.eval('chipFab.modalOpen'), false, 'the market card shows no note');

    // The industry notes open only from the menu, and closing them returns to the game.
    await press('#menuBtn');
    await press('.modal [data-mb="0"]');
    assert.equal(await page.eval('chipFab.sheet'), 'notes');
    const notes = await page.eval('document.querySelectorAll("details.note-item").length');
    assert.ok(notes >= 30, `${notes} notes`);
    await press('details.note-item summary');
    assert.ok(await page.eval('document.querySelectorAll("details.note-item[open] .src a[target=_blank]").length > 0'), 'notes link their sources');
    await shot('06-notes');
    await press('.sheet .close');
    assert.equal(await page.eval('chipFab.sheet'), null, 'closing the notes goes back to the game');
    await press('#tabs [data-tab="biz"]');
    assert.equal(await page.eval('document.querySelectorAll("#layer details.note-item").length'), 0, '経営 does not reopen on the notes');
    assert.ok(['pl', 'cash'].includes(await page.eval('document.querySelector(".seg [aria-pressed=true]").dataset.v')));
    await press('.sheet .close');

    // Time runs, the BGM plays once and can be turned off and on.
    await page.eval('chipFab.setSpeed(3)');
    const before = await day();
    await sleep(800);
    assert.ok((await day()) > before + 5, 'time runs at the fastest speed');
    await press('#bgmBtn');
    assert.equal(await page.eval('chipFab.audio.playing'), false);
    await press('#bgmBtn');
    await page.waitFor('chipFab.audio.playing');
    await press('[data-speed="0"]');
    await closeModals();
    await shot('07-running');

    // The game is saved on the device and continues after a reload.
    await page.eval('chipFab.save()');
    const saved = await day();
    await page.goto(URL_);
    assert.equal(await page.eval('document.querySelector("#continueBtn").hidden'), false);
    await press('#continueBtn');
    assert.equal(await day(), saved);
    assert.equal(await page.waitFor('chipFab.audio.playing', 8000), true, 'one BGM after continuing');
  });

  await scenario('phone-320', { width: 320, height: 568, mobile: true, touch: true, dpr: 2 }, async ({ page, press, shot }) => {
    await page.goto(URL_);
    await press('#newBtn');
    await press('.modal [data-mb="0"]');
    for (const tab of ['staff', 'dev', 'orders', 'invest', 'biz']) {
      await press(`#tabs [data-tab="${tab}"]`);
      assert.equal(await page.eval('[...document.querySelectorAll(".sheet button")].every(b => b.getBoundingClientRect().right <= innerWidth + 1)'), true, `${tab} fits`);
      await shot(`sheet-${tab}`);
      await press('.sheet .close');
    }
    const heights = await page.eval('[...document.querySelectorAll("#tabs button, [data-speed], #menuBtn")].map(b => b.getBoundingClientRect().height)');
    assert.ok(heights.every((h) => h >= 36), 'buttons are easy to tap');
  });

  await scenario('pc', { width: 1280, height: 800 }, async ({ page, press, shot, day }) => {
    await page.goto(URL_);
    await press('#notesBtn');
    assert.equal(await page.eval('chipFab.sheet'), 'notes', 'the notes can be read from the title screen');
    await press('.sheet .close');
    await press('#newBtn');
    await press('.modal [data-mb="0"]');
    await page.key('3', 'Digit3');
    const a = await day();
    await sleep(600);
    assert.ok((await day()) > a, 'key 3 runs time fast');
    await page.key(' ', 'Space', 32);
    const b = await day();
    await sleep(400);
    assert.equal(await day(), b, 'space pauses');
    await press('#tabs [data-tab="invest"]');
    await press('.seg [data-v="nodes"]');
    assert.equal(await page.eval('document.querySelectorAll("#sheetBody .item").length'), 7, 'seven generations from 350nm to 3nm');
    await shot('nodes');
    await page.key('Escape', 'Escape', 27);
    assert.equal(await page.eval('chipFab.sheet'), null, 'Esc closes the sheet');
    await press('#menuBtn');
    assert.equal(await page.eval('chipFab.modalOpen'), true);
    await page.key('Escape', 'Escape', 27);
  });

  await scenario('games-list', phone, async ({ page, shot }) => {
    await page.goto(`${server.origin}/games/`);
    const card = await page.eval(`(() => {
      const a = document.querySelector('a[href="https://horiyuto.github.io/chip-fab/"]');
      const img = a.querySelector('img.cover');
      return { name: a.querySelector('h2').textContent, kind: a.closest('li').dataset.kind, w: img.naturalWidth, h: img.naturalHeight };
    })()`);
    assert.deepEqual(card, { name: 'ナノ町工場', kind: 'sim', w: 160, h: 88 });
    const total = await page.eval('document.querySelectorAll("ul li[data-kind]").length');
    assert.equal(await page.eval('document.querySelector("[data-kind=all] b").textContent'), String(total));
    assert.match(await page.eval('document.querySelector(".lead").textContent'), new RegExp(`全${total}本`));
    await shot('games');
  });
} finally {
  await browser.close();
  await server.close();
}
