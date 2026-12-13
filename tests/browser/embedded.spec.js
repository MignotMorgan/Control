/** start({ container }) and stop(): several Controls in an ordinary page. */
import { test, expect } from '@playwright/test';

let errors;
test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto('/tests/browser/embedded.html');
    await page.waitForFunction(() => window.apps);
});
test.afterEach(() => expect(errors, 'the errors of the page').toEqual([]));

// The inner corner of each container in the page: its place, plus its border of 3.
const corner = { a: [23, 63], b: [423, 63] };
const at = (id, x, y) => [corner[id][0] + x, corner[id][1] + y];
const place = (page, id) => page.evaluate(id => [window.apps[id].box.absolute.x, window.apps[id].box.absolute.y], id);
const textOf = (page, id) => page.evaluate(id => window.apps[id].text.text, id);
const tap = (page, hasTouch, [x, y]) => hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
async function moveBox(page, [x, y], [dx, dy]){
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up({ button: 'right' });
}

test('the text goes to the last Control touched, or to the ordinary field of the page', async ({ page, hasTouch }) => {
    await tap(page, hasTouch, at('a', 100, 280));
    await page.keyboard.type('un');
    await tap(page, hasTouch, at('b', 100, 280));
    await page.keyboard.type('deux');
    await (hasTouch ? page.locator('#host').tap() : page.locator('#host').click());
    await page.keyboard.type('page');
    expect([await textOf(page, 'a'), await textOf(page, 'b'), await page.locator('#host').inputValue()]).toEqual(['un', 'deux', 'page']);
    expect(await page.evaluate(() => window.Core.controls.length)).toBe(0);
});

test('stop() gives the container back empty, without touching the other; it can be started again in the same place', async ({ page, hasTouch }) => {
    const left = () => page.evaluate(() => ['a', 'b'].map(id => document.getElementById(id).childNodes.length));
    expect(await left()).toEqual([2, 2]);
    await tap(page, hasTouch, at('a', 100, 280));
    // Twice: the second one does nothing.
    await page.evaluate(() => { window.apps.a.stop(); window.apps.a.stop(); });
    expect(await left()).toEqual([0, 2]);
    expect(await page.evaluate(() => document.activeElement.tagName)).toBe('BODY');
    await tap(page, hasTouch, at('a', 100, 280));
    await tap(page, hasTouch, at('b', 100, 280));
    await page.keyboard.type('b');
    expect(await textOf(page, 'b')).toBe('b');

    await page.evaluate(() => { window.apps.a = window.create('a'); });
    await tap(page, hasTouch, at('a', 100, 280));
    await page.keyboard.type('de nouveau');
    expect(await textOf(page, 'a')).toBe('de nouveau');
});

test('a missing or already taken container is refused clearly', async ({ page }) => {
    const messages = await page.evaluate(() => [null, document.getElementById('a')].map(container => {
        try{ window.start({ container }); return 'accepted'; } catch(error){ return error.message; }
    }));
    expect(messages[0]).toContain('missing');
    expect(messages[1]).toContain('already started');
});

test('a container without a position receives the one it needs, then gives it back', async ({ page }) => {
    const position = () => page.evaluate(() => getComputedStyle(document.getElementById('c')).position);
    expect(await position()).toBe('static');
    await page.evaluate(() => { window.apps.c = window.create('c'); });
    expect(await position()).toBe('relative');
    await page.evaluate(() => window.apps.c.stop());
    expect(await position()).toBe('static');
});

test.describe('with the mouse', () => {
    test.skip(({ hasTouch }) => hasTouch, 'a phone has no mouse');

    test('positions are counted from the corner of the container, whether the page is scrolled or not', async ({ page }) => {
        await moveBox(page, at('b', 80, 80), [20, 10]);
        expect([await place(page, 'a'), await place(page, 'b')]).toEqual([[20, 20], [40, 30]]);
        await page.evaluate(() => window.scrollTo(0, 40));
        const [x, y] = at('a', 80, 80);
        await moveBox(page, [x, y - 40], [15, 25]);
        expect([await place(page, 'a'), await place(page, 'b')]).toEqual([[35, 45], [40, 30]]);
    });

    test('in a scrolled element, the still mouse stays right', async ({ page }) => {
        await page.evaluate(() => { window.apps.c = window.create('c'); });
        await page.mouse.move(120, 580);
        await page.evaluate(() => { document.getElementById('scroller').scrollTop = 50; });
        await expect.poll(() => page.evaluate(() => [window.apps.c.desktop.mouse.x, window.apps.c.desktop.mouse.y])).toEqual([100, 130]);
    });

    test('a move started here is followed outside the container', async ({ page }) => {
        await moveBox(page, at('a', 80, 80), [500, 60]);
        // The window holds box back: its right edge is at 330 - 10 - 100.
        expect([await place(page, 'a'), await place(page, 'b')]).toEqual([[230, 80], [20, 20]]);
        expect(await page.evaluate(() => [window.apps.a.desktop.mouse.right, window.apps.b.desktop.mouse.right])).toEqual([false, false]);
    });

    test('the mouse leaving the container hovers nothing any more', async ({ page }) => {
        const hovered = () => page.evaluate(() => window.apps.a.desktop.mousehover.control === window.apps.a.box);
        await page.mouse.move(...at('a', 80, 80));
        expect(await hovered()).toBe(true);
        await page.mouse.move(400, 30);
        expect(await page.evaluate(() => window.apps.a.desktop.mousehover.control)).toBe(null);
    });

    test('a Control on the whole page leaves the containers to the others', async ({ page }) => {
        // Its window goes under a: both are at the same place in the page.
        await page.evaluate(() => { window.apps.page = window.create(null); });
        await page.evaluate(() => { for(const id of ['a', 'b', 'host']) document.getElementById(id).style.zIndex = 1; });
        await moveBox(page, at('a', 80, 80), [20, 10]);
        expect([await place(page, 'a'), await place(page, 'page')]).toEqual([[40, 30], [20, 20]]);
        // Above a, only the Control of the page is touched.
        await page.evaluate(() => { document.getElementById('host').style.display = 'none'; });
        await page.mouse.click(60, 35);
        expect(await page.evaluate(() => [window.Core.focus !== null, window.apps.a.desktop.focus])).toEqual([true, null]);
        await page.evaluate(() => window.apps.page.stop());
        expect(await page.evaluate(() => [window.Core.controls.length, document.querySelectorAll('canvas').length])).toEqual([0, 2]);
    });
});
