/**
 * What a fake browser cannot prove: the real events, the clipboard, the density,
 * the scrolling. The logic of Control itself is checked without a browser in tests/*.test.js.
 */
import { test, expect } from '@playwright/test';
import zlib from 'node:zlib';

const inBox = [80, 80];
const inText = [180, 280];

let errors;
test.beforeEach(({ page }) => {
    errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if(message.type() === 'error') errors.push(message.text()); });
});
test.afterEach(() => expect(errors, 'the errors of the page').toEqual([]));

async function openScene(page){
    await page.goto('/tests/browser/page.html');
    await page.waitForFunction(() => window.scene);
}
/** [x, y, width, height] of the control, in its window. */
function place(page, name){
    return page.evaluate(name => {
        const { absolute, size } = window.scene[name];
        return [absolute.x, absolute.y, size.width, size.height];
    }, name);
}
const textOf = page => page.evaluate(() => window.scene.text.text);
/**
 * The demo of the standard windows is ready once a frame has laid its window out: the tree then has its five rows.
 * Before that, the docked controls are not at their place yet, and a click would miss them.
 */
async function windowDemoReady(page){
    await expect.poll(() => page.evaluate(async () => {
        const { Core } = await import('/core.js');
        const explorer = Core.controls.find(c => c.id === 'explorer');
        return explorer === undefined ? 0 : explorer.find('folders').items.length;
    })).toBe(5);
    // The docked controls take their place at a frame: two frames later, a click finds them where they are drawn.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function openWindowDemo(page){
    await page.goto('/examples/window.html');
    await windowDemoReady(page);
}

/** A click, or a touch on a phone. */
const tap = (page, hasTouch, x, y) => hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

test.describe('partout', () => {
    test('the list of demos opens without an error', async ({ page }) => {
        await page.goto('/examples/');
        await expect(page.getByRole('link')).toHaveCount(7);
    });

    for(const demo of ['basic-controls.html', 'window.html', 'editor.html', 'screen.html', 'controls.html', 'rich-text.html', 'embedded.html'])
        test(`the ${demo} demo opens without an error`, async ({ page }) => {
            await page.goto('/examples/' + demo);
            await expect(page.locator('canvas').first()).toBeVisible();
            // A few frames are drawn: a drawing error would show.
            await page.evaluate(() => new Promise(done => {
                let left = 10;
                const next = () => --left === 0 ? done() : requestAnimationFrame(next);
                requestAnimationFrame(next);
            }));
        });

    test('the canvas has the pixels of the screen, up to two per page pixel, and keeps the finger for itself', async ({ page }) => {
        await openScene(page);
        const canvas = await page.evaluate(() => {
            const element = document.querySelector('canvas');
            return { width: element.width, shown: element.offsetWidth, density: devicePixelRatio, touch: getComputedStyle(element).touchAction };
        });
        expect(canvas.shown).toBe(340);
        expect(canvas.width).toBe(Math.round(340 * Math.min(2, canvas.density)));
        expect(canvas.touch).toBe('none');
    });

    test('at rest, nothing is painted; a change is painted, and the image is the one of a full drawing', async ({ page, hasTouch }) => {
        await openScene(page);
        await page.evaluate(() => {
            window.frames_ = count => new Promise(done => {
                const next = () => --count === 0 ? done() : requestAnimationFrame(next);
                requestAnimationFrame(next);
            });
            // Counts everything that is painted on a canvas.
            window.painted = 0;
            const prototype = CanvasRenderingContext2D.prototype;
            for(const name of ['clearRect', 'fillRect', 'strokeRect', 'fillText', 'stroke', 'drawImage']){
                const real = prototype[name];
                prototype[name] = function(...values){ window.painted++; return real.apply(this, values); };
            }
        });
        /** What is painted during twenty frames. */
        const paintedNow = () => page.evaluate(async () => { await window.frames_(3); window.painted = 0; await window.frames_(20); return window.painted; });
        /** Is the image shown the one a full drawing gives? */
        const exact = () => page.evaluate(async () => {
            await window.frames_(3);
            const canvas = document.querySelector('canvas');
            const shown = canvas.toDataURL();
            window.scene.form.paint.invalidate();
            await window.frames_(2);
            return shown === canvas.toDataURL();
        });
        expect(await paintedNow()).toBe(0);
        expect(await exact()).toBe(true);

        // A change made by the program, without any event, is painted.
        expect(await page.evaluate(async () => { window.painted = 0; window.scene.text.setText('abc'); await window.frames_(3); return window.painted; })).toBeGreaterThan(0);
        expect(await exact()).toBe(true);
        expect(await paintedNow()).toBe(0);

        // A control hovered or touched, then a field that has the focus: the image stays exact.
        await tap(page, hasTouch, ...inBox);
        expect(await exact()).toBe(true);
        await tap(page, hasTouch, ...inText);
        await page.keyboard.type('é');
        // The caret blinks: it may change between the two readings, hence the second try.
        expect(await exact() || await exact()).toBe(true);
    });

    test('the basic controls: click, check box, Space without scrolling', async ({ page, hasTouch }) => {
        await page.goto('/examples/basic-controls.html');
        // The page can scroll: Space would do it, if the button did not use it.
        await page.evaluate(async () => {
            document.body.style.height = '4000px';
            const { Core } = await import('/core.js');
            window.find = text => Core.controls[0].children.find(control => String(control.text).startsWith(text));
        });
        const count = () => page.evaluate(() => window.find('Counter').text);
        const more = [185, 93];
        await tap(page, hasTouch, ...more);
        expect(await count()).toBe('Counter: 1');
        await page.keyboard.press(' ');
        await page.keyboard.press('Enter');
        expect(await count()).toBe('Counter: 3');
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);

        // The check box disables the buttons.
        await tap(page, hasTouch, 50, 140);
        expect(await page.evaluate(() => [window.find('Buttons').checked, window.find('+1').enabled])).toEqual([false, false]);
        await tap(page, hasTouch, ...more);
        expect(await count()).toBe('Counter: 3');
    });

    test('the bar can be dragged from outside itself; the list is browsed with the keyboard and the wheel', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse');
        await page.goto('/examples/basic-controls.html');
        await page.evaluate(async () => {
            document.body.style.height = '4000px';
            const { Core } = await import('/core.js');
            window.find = text => Core.controls[0].children.find(control => String(control.text).startsWith(text));
            window.list = Core.controls[0].children.find(control => control.items);
        });
        // The bar: 170 px, a thumb of at least 16, at 30 %.
        await page.mouse.move(225, 178);
        await page.mouse.down();
        await page.mouse.move(600, 500, { steps: 4 });
        await page.waitForTimeout(100);
        expect(await page.evaluate(() => window.find('Volume').text)).toBe('Volume: 100');
        await page.mouse.up();

        await page.mouse.click(100, 222);
        await page.keyboard.press('ArrowDown');
        expect(await page.evaluate(() => window.find('Chosen').text)).toBe('Chosen: Row 2');
        await page.keyboard.press('End');
        expect(await page.evaluate(() => [window.find('Chosen').text, window.scrollY])).toEqual(['Chosen: Row 1000', 0]);
        await page.keyboard.press('Home');
        await page.mouse.wheel(0, 100);
        await expect.poll(() => page.evaluate(() => window.list.scrollBar.value)).toBeGreaterThan(0);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('Tab goes from one control to the next, and leaves the page alone', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the keyboard');
        await page.goto('/examples/basic-controls.html');
        const focused = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const control = Core.focus;
            return control.text ?? control.constructor.name;
        });
        await page.mouse.click(80, 93);
        const seen = [await focused()];
        for(let i = 0; i < 5; i++){ await page.keyboard.press('Tab'); seen.push(await focused()); }
        expect(seen).toEqual(['−1', '+1', 'Buttons enabled', 'ControlScrollBar', 'ControlList', '−1']);
        await page.keyboard.press('Shift+Tab');
        expect(await focused()).toBe('ControlList');
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    });

    test('Space goes to the field of the page that has the focus, not to the Control button', async ({ page }) => {
        await page.goto('/examples/basic-controls.html');
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            Core.controls[0].children.find(control => control.text === '+1').focus();
            const host = document.createElement('input');
            document.body.append(host);
            host.focus();
            window.title = Core.controls[0].children[0];
        });
        await page.keyboard.type('a b');
        expect(await page.evaluate(() => document.querySelector('input').value)).toBe('a b');
        expect(await page.evaluate(() => window.title.text)).toBe('Counter: 0');
    });

    test('writing: letters, accents, emoji, and the keys the browser must not take', async ({ page, hasTouch }) => {
        await openScene(page);
        await tap(page, hasTouch, ...inText);
        await page.keyboard.type('abc');
        await page.keyboard.insertText('é😀');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        await page.keyboard.type('xy');
        await page.keyboard.press('Backspace');
        expect((await textOf(page)).split('\n').map(line => line.trim())).toEqual(['abcé😀', 'x']);
    });

    test('the toolbar of the demo acts on the selection, without losing it', async ({ page, hasTouch }) => {
        await page.goto('/examples/rich-text.html');
        const editor = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const focus = Core.focus;
            return focus && { selected: focus.selectionEnd - focus.selectionStart, bold: focus.currentStyle().bold };
        });
        const [x, y] = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const form = Core.controls[0];
            const control = form.children.find(child => child.insertAtCursor) ?? form;
            return [form.inside.x + control.absolute.x + 60, form.inside.y + control.absolute.y + 40];
        });
        await tap(page, hasTouch, x, y);
        await page.keyboard.press('Control+a');
        const before = await editor();
        expect(before.selected).toBeGreaterThan(100);
        const bold = page.getByRole('button', { name: 'B', exact: true });
        await (hasTouch ? bold.tap() : bold.click());
        expect(await editor()).toEqual({ selected: before.selected, bold: !before.bold });
    });
});

test.describe('with the mouse', () => {
    test.skip(({ hasTouch }) => hasTouch, 'a phone has no mouse');
    test.beforeEach(({ page }) => openScene(page));

    test('the right button moves, then resizes by an edge', async ({ page }) => {
        await page.mouse.move(...inBox);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(100, 110, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        expect(await place(page, 'box')).toEqual([40, 50, 100, 100]);

        await page.mouse.move(148, 110);
        await expect(page.locator('body')).toHaveCSS('cursor', 'ew-resize');
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(170, 110, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        expect(await place(page, 'box')).toEqual([40, 50, 120, 100]);
    });

    test('a standard window: the left button moves it by its title bar, and maximise fills the page', async ({ page }) => {
        await openWindowDemo(page);
        const explorer = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === 'explorer');
            return [control.inside.x, control.inside.y, control.size.width, control.size.height, Core.controls.at(-1) === control];
        });
        await expect.poll(explorer).toEqual([40, 40, 680, 440, false]);
        await page.mouse.move(200, 56);
        await page.mouse.down();
        await page.mouse.move(230, 76, { steps: 4 });
        await page.mouse.up();
        expect(await explorer()).toEqual([70, 60, 680, 440, true]);

        await page.mouse.move(749, 300);
        await expect(page.locator('body')).toHaveCSS('cursor', 'ew-resize');
        await page.mouse.click(680, 76);
        const { width, height } = page.viewportSize();
        await expect.poll(explorer).toEqual([0, 0, width, height, true]);
        await page.setViewportSize({ width: width - 100, height });
        await expect.poll(explorer).toEqual([0, 0, width - 100, height, true]);
    });

    test('the explorer: a menu, a dialogue box, a tree, a splitter, a table and a drop-down list', async ({ page }) => {
        await openWindowDemo(page);
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const explorer = Core.controls.find(c => c.id === 'explorer');
            if(explorer === undefined) return null;
            const [folders, files] = ['folders', 'files'].map(id => explorer.children.find(c => c.id === id));
            return { menu: Core.popup !== null, modal: Core.modal !== null, folders: folders.items.length, width: folders.size.width,
                files: files.items.map(item => item.name), sort: files.sortColumn === null ? null : files.sortColumn.key };
        });
        await expect.poll(state).toEqual({ menu: false, modal: false, folders: 5, width: 190, files: ['Letter.txt', 'Report.txt', 'Budget.txt'], sort: null });

        // The menu: a press on 'File' opens it, a click on its first item closes it and asks for a name in a dialogue box.
        await page.mouse.click(60, 86);
        expect((await state()).menu).toBe(true);
        await page.mouse.click(70, 115);
        expect(await state()).toMatchObject({ menu: false, modal: true });
        // While the box is open, the explorer behind it does not answer.
        await page.mouse.click(140, 230);
        await page.mouse.click(60, 86);
        expect(await state()).toMatchObject({ menu: false, modal: true });
        // Enter accepts the proposed name.
        await page.keyboard.press('Enter');
        await expect.poll(state).toMatchObject({ modal: false, files: ['Letter.txt', 'Report.txt', 'Budget.txt', 'New file 1.txt'] });
        // A press outside an open menu only closes it.
        await page.mouse.click(60, 86);
        await page.mouse.click(120, 215);
        expect(await state()).toMatchObject({ menu: false, folders: 5 });

        // The tree: a double click on 'Documents', open at the start, hides its two folders.
        await page.mouse.dblclick(140, 156);
        expect((await state()).folders).toBe(3);

        // The splitter widens the tree, even with the mouse beyond it.
        await page.mouse.move(233, 300);
        await expect(page.locator('body')).toHaveCSS('cursor', 'ew-resize');
        await page.mouse.down();
        await page.mouse.move(283, 320, { steps: 4 });
        await page.mouse.up();
        await expect.poll(async () => (await state()).width).toBe(240);

        // The table: a click on the header 'Size' asks for the sort, which the demo does.
        await page.mouse.click(286 + 220 + 80 + 45, 155);
        expect(await state()).toMatchObject({ sort: 'size', files: ['New file 1.txt', 'Letter.txt', 'Budget.txt', 'Report.txt'] });

        // Deleting asks first: Escape refuses, Enter accepts.
        await page.mouse.click(450, 186);
        await page.mouse.click(190, 122);
        expect((await state()).modal).toBe(true);
        await page.keyboard.press('Escape');
        await expect.poll(state).toMatchObject({ modal: false, files: ['New file 1.txt', 'Letter.txt', 'Budget.txt', 'Report.txt'] });
        await page.mouse.click(190, 122);
        await page.keyboard.press('Enter');
        await expect.poll(state).toMatchObject({ modal: false, files: ['Letter.txt', 'Budget.txt', 'Report.txt'] });

        // The drop-down list: a press opens it over everything, a click on a row chooses the type to show.
        await page.mouse.click(300, 122);
        expect((await state()).menu).toBe(true);
        await page.mouse.click(300, 137 + 3 + 24 * 2 + 12);
        await expect.poll(state).toMatchObject({ menu: false, files: [] });
        await page.mouse.click(300, 122);
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('Enter');
        await expect.poll(state).toMatchObject({ menu: false, files: ['Letter.txt', 'Budget.txt', 'Report.txt'] });

        // The tabs of the second window: a press on a title shows its page, and the arrows change it.
        const tab = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const tabs = Core.controls.find(c => c.id === 'notes').children[0];
            return [tabs.selectedIndex, tabs.pages.map(shown => shown.control.visible)];
        });
        expect(await tab()).toEqual([0, [true, false]]);
        // The explorer is in front: a click on the part of the second window that shows brings it forward.
        await page.mouse.click(780, 500);
        await page.mouse.click(575, 347);
        expect(await tab()).toEqual([1, [false, true]]);
        await page.keyboard.press('ArrowLeft');
        expect(await tab()).toEqual([0, [true, false]]);
    });

    test('the editor: a click selects a control of the screen, the arrows move it, Delete removes it', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const panel = Core.controls.find(c => c.id === 'properties');
            if(screen === undefined || panel === undefined) return null;
            const play = screen.find('play');
            const first = panel.find('p-id');
            return { selected: Core.selection === null ? null : Core.selection.id, focus: Core.focus === null,
                play: play === null ? null : [play.inside.x, play.inside.y], shown: first === null ? null : first.text };
        });
        await expect.poll(state).toEqual({ selected: null, focus: true, play: [20, 60], shown: null });
        // The button is at (291, 112) in the page, 120 × 32.
        await page.mouse.click(350, 130);
        await expect.poll(state).toEqual({ selected: 'play', focus: true, play: [20, 60], shown: 'play' });
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Shift+ArrowDown');
        expect((await state()).play).toEqual([21, 70]);
        // The right button moves the selected control.
        await page.mouse.move(350, 140);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(380, 180, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        expect((await state()).play).toEqual([51, 110]);
        await page.keyboard.press('Escape');
        expect((await state()).selected).toBe(null);
        // The check box covers the top of the button now: the click is on the part of the button that shows under it.
        await page.mouse.click(430, 190);
        expect((await state()).selected).toBe('play');
        await page.keyboard.press('Delete');
        expect(await state()).toEqual({ selected: null, focus: true, play: null, shown: null });
    });

    test('the editor: Ctrl+click selects several controls; the arrows move them, Ctrl+C and Ctrl+V copy them, Delete removes them', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const panel = Core.controls.find(c => c.id === 'properties');
            if(screen === undefined || panel === undefined) return null;
            const nothing = panel.find('nothing');
            return { selected: Core.selected.map(c => c.id), ids: screen.children.map(c => c.id),
                places: Object.fromEntries(screen.children.map(c => [c.id, [c.inside.x, c.inside.y]])), panel: nothing === null ? null : nothing.text };
        });
        // The middle of a control of the screen, in the page.
        const at = id => page.evaluate(async id => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === 'screen').find(id);
            return [control.absolute.x + control.form.inside.x + 10, control.absolute.y + control.form.inside.y + control.size.height / 2];
        }, id);
        await expect.poll(async () => (await state())?.ids.length).toBeGreaterThan(1);
        const [first, second] = (await state()).ids;
        const before = (await state()).places;
        await page.mouse.click(...await at(first));
        await page.keyboard.down('Control');
        await page.mouse.click(...await at(second));
        await page.keyboard.up('Control');
        await expect.poll(async () => (await state()).selected).toEqual([first, second]);
        expect((await state()).panel).toMatch(/^2 controls are selected\./);
        await page.keyboard.press('Shift+ArrowRight');
        const moved = (await state()).places;
        expect([moved[first], moved[second]]).toEqual([[before[first][0] + 10, before[first][1]], [before[second][0] + 10, before[second][1]]]);
        await page.keyboard.press('Control+C');
        await page.keyboard.press('Control+V');
        await expect.poll(async () => (await state()).selected.length).toBe(2);
        const pasted = await state();
        expect(pasted.ids.length).toBe(Object.keys(before).length + 2);
        expect(pasted.selected.every(id => id !== first && id !== second)).toBe(true);
        await page.keyboard.press('Delete');
        await expect.poll(async () => (await state()).ids).toEqual(Object.keys(before));
        await page.keyboard.press('Control+Z');
        await expect.poll(async () => (await state()).ids.length).toBe(Object.keys(before).length + 2);
        expect(errors).toEqual([]);
    });
    test('the editor: a rectangle drawn in a panel selects the controls it holds; with Ctrl, they are added', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const selected = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            return Core.controls.find(c => c.id === 'properties') === undefined ? null : Core.selected.map(c => c.id).sort();
        });
        await expect.poll(selected).toEqual([]);
        await page.waitForTimeout(500);
        const { empty, b1, b2 } = await panelOnScreen(page);
        await page.mouse.move(...empty);
        await page.mouse.down();
        await page.mouse.move(...b1, { steps: 6 });
        await page.mouse.up();
        await expect.poll(selected).toEqual(['b1', 'b2']);
        // A click on the empty place selects the panel; Ctrl and a rectangle to the second button add it, the panel leaves.
        await page.mouse.click(...empty);
        await expect.poll(selected).toEqual(['box']);
        await page.keyboard.down('Control');
        await page.mouse.move(...empty);
        await page.mouse.down();
        await page.mouse.move(...b2, { steps: 6 });
        await page.mouse.up();
        await page.keyboard.up('Control');
        await expect.poll(selected).toEqual(['b2']);
        expect(errors).toEqual([]);
    });
    test('the editor: a rectangle drawn on the screen with the mouse selects what it touches; Escape gives back the selection', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            if(screen === undefined || Core.controls.find(c => c.id === 'properties') === undefined) return null;
            const nothing = Core.controls.find(c => c.id === 'properties').find('nothing');
            return { selected: Core.selected.map(c => c.id), marquee: Core.marquee !== null, panel: nothing === null ? null : nothing.text.split('\n')[0] };
        });
        // On the page: a free point of the screen at its bottom right, and the middle of the first two controls.
        const points = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const [first, second] = screen.children;
            const at = (control, dx, dy) => [screen.inside.x + control.absolute.x + dx, screen.inside.y + control.absolute.y + dy];
            return { free: at(screen, screen.size.width - 20, screen.size.height - 20),
                first: at(first, first.size.width / 2, first.size.height / 2), second: at(second, second.size.width / 2, second.size.height / 2),
                ids: [first.id, second.id], all: screen.children.map(c => c.id) };
        });
        await expect.poll(async () => (await state())?.selected).toEqual([]);
        await page.waitForTimeout(500);
        const { free, first, second, ids } = await points();
        // From the free corner to a point beyond the middle of the first two controls: every control between is touched.
        const to = [Math.min(first[0], second[0]), Math.min(first[1], second[1])];
        await page.mouse.move(...free);
        await page.mouse.down();
        await page.mouse.move((free[0] + to[0]) / 2, (free[1] + to[1]) / 2, { steps: 4 });
        await page.mouse.move(...to, { steps: 4 });
        expect((await state()).marquee).toBe(true);
        await page.mouse.up();
        const drawn = await state();
        expect(drawn.marquee).toBe(false);
        expect(drawn.selected).toEqual(expect.arrayContaining(ids));
        expect(drawn.panel).toBe(drawn.selected.length + ' controls are selected.');
        // Escape during a second rectangle: the selection of before.
        await page.mouse.click(...first);
        await expect.poll(async () => (await state()).selected).toEqual([ids[0]]);
        await page.mouse.move(...free);
        await page.mouse.down();
        await page.mouse.move(...to, { steps: 6 });
        expect((await state()).selected.length).toBeGreaterThan(1);
        await page.keyboard.press('Escape');
        await page.mouse.up();
        expect(await state()).toMatchObject({ selected: [ids[0]], marquee: false });
        expect(errors).toEqual([]);
    });
    test('the editor: "Align…" and Ctrl+Shift with an arrow line up the selected controls, and Ctrl+Z puts them back', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            return { selected: Core.selected.map(c => c.id), status: tools.find('status').text, align: tools.find('align').selectedItem,
                places: Object.fromEntries(screen.children.map(c => [c.id, c.inside.x])) };
        });
        const at = (window, id) => page.evaluate(async ([window, id]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + 12, control.absolute.y + control.form.inside.y + control.size.height / 2];
        }, [window, id]);
        await expect.poll(async () => (await state())?.align).toBe('Align…');
        await page.waitForTimeout(500);
        // Two controls of the screen that do not start at the same place.
        const before = (await state()).places;
        const [first, second] = Object.keys(before).filter((id, index, all) => all.some(other => before[other] !== before[id])).sort((x, y) => before[x] - before[y]).slice(-2);
        await page.mouse.click(...await at('screen', first));
        await page.keyboard.down('Control');
        await page.mouse.click(...await at('screen', second));
        await page.keyboard.up('Control');
        await expect.poll(async () => (await state()).selected).toEqual([first, second]);
        // The list opens; "Left" is chosen in it.
        await page.mouse.click(...await at('tools', 'align'));
        const row = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const list = Core.popup.children.find(child => Array.isArray(child.items));
            const height = list.rowHeight > 0 ? list.rowHeight : (list.size.height - list.border.top - list.border.bottom) / list.items.length;
            return [list.absolute.x + Core.popup.inside.x + 20, list.absolute.y + Core.popup.inside.y + list.border.top + height * 1.5];
        });
        await page.mouse.click(...row);
        await expect.poll(async () => (await state()).status).toBe('2 controls aligned left.');
        const lined = await state();
        expect([lined.places[first], lined.places[second], lined.align, lined.selected]).toEqual([Math.min(before[first], before[second]), Math.min(before[first], before[second]), 'Align…', [first, second]]);
        await page.keyboard.press('Control+Z');
        await expect.poll(async () => [(await state()).places[first], (await state()).places[second]]).toEqual([before[first], before[second]]);
        // The list shows the keys; the browser gives them to the editor.
        const items = await page.evaluate(async () => (await import('/core.js')).Core.controls.find(c => c.id === 'tools').find('align').items.slice(1, 4));
        expect(items).toEqual(['Left (Ctrl+Shift+←)', 'Centre', 'Right (Ctrl+Shift+→)']);
        await page.keyboard.press('Control+Shift+ArrowLeft');
        await expect.poll(async () => (await state()).places[second]).toBe(Math.min(before[first], before[second]));
        expect((await state()).status).toBe('2 controls aligned left.');
        await page.keyboard.press('Control+Z');
        await expect.poll(async () => [(await state()).places[first], (await state()).places[second]]).toEqual([before[first], before[second]]);
        expect(errors).toEqual([]);
    });
    test('the editor: with two controls selected, a text typed in the panel is set in both, and Ctrl+Z takes it back', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const panel = Core.controls.find(c => c.id === 'properties');
            if(screen === undefined || panel === undefined) return null;
            const field = panel.find('p-text');
            return { selected: Core.selected.map(c => c.id), play: screen.find('play')?.text, options: screen.find('options')?.text,
                field: field === null ? null : [field.text, field.placeholder] };
        });
        const at = (window, id) => page.evaluate(async ([window, id]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + 20, control.absolute.y + control.form.inside.y + control.size.height / 2];
        }, [window, id]);
        await expect.poll(async () => (await state())?.play).toBe('Play');
        await page.waitForTimeout(500);
        await page.mouse.click(...await at('screen', 'play'));
        await page.keyboard.down('Control');
        await page.mouse.click(...await at('screen', 'options'));
        await page.keyboard.up('Control');
        await expect.poll(async () => (await state()).field).toEqual(['', '(several)']);
        await page.mouse.click(...await at('properties', 'p-text'));
        await page.keyboard.type('Start');
        await page.keyboard.press('Enter');
        await expect.poll(async () => [(await state()).play, (await state()).options]).toEqual(['Start', 'Start']);
        expect(await state()).toMatchObject({ selected: ['play', 'options'], field: ['Start', ''] });
        // The keys go back to the screen, and Ctrl+Z gives both their text back.
        await page.mouse.click(...await at('screen', 'play'));
        await page.keyboard.press('Control+Z');
        await expect.poll(async () => [(await state()).play, (await state()).options]).toEqual(['Play', 'Options']);
        expect(errors).toEqual([]);
    });
    test('the editor: the palette adds every type, a type is dragged onto the screen, a property is typed', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const selected = Core.selection;
            return { children: screen.children.map(c => c.id), selected: selected === null ? null : selected.id,
                place: selected === null ? null : [selected.inside.x, selected.inside.y, selected.size.width], text: selected === null ? null : selected.text,
                palette: tools.find('palette').items.length, dragging: Core.dragdrop.dragging };
        });
        await expect.poll(async () => (await state())?.children).toEqual(['title', 'play', 'sound', 'levels', 'options', 'quit']);
        const types = (await state()).palette;
        expect(types).toBeGreaterThan(10);

        // A row of the palette is dragged onto the screen: the control is created where it is dropped, and selected.
        // 'button' is the third row; the screen's inside starts at (271, 52).
        await page.mouse.move(...await page.evaluate(async type => {
            const { Core } = await import('/core.js');
            const palette = Core.controls.find(c => c.id === 'tools').find('palette');
            const index = palette.items.indexOf(type);
            // Shown first, if the palette has to scroll for it.
            palette.reveal(index);
            const rows = palette.rowsRectangle();
            return [palette.absolute.x + palette.form.inside.x + 80, rows.y + palette.form.inside.y + palette.lineHeight() * (index - palette.scrollBar.value + 0.5)];
        }, 'button'));
        await page.mouse.down();
        await page.mouse.move(300, 300, { steps: 4 });
        await page.mouse.move(471, 302, { steps: 4 });
        expect((await state()).dragging).toBe(true);
        await page.mouse.up();
        expect(await state()).toMatchObject({ children: ['title', 'play', 'sound', 'levels', 'options', 'quit', 'button1'], selected: 'button1', place: [200, 250, 140], text: 'Button' });

        // Its properties: the text and the width are typed; Enter applies, a text that is not a number changes nothing.
        const field = id => page.evaluate(async id => {
            const { Core } = await import('/core.js');
            const editor = Core.controls.find(c => c.id === 'properties').find(id);
            return [editor.absolute.x + editor.form.inside.x + 20, editor.absolute.y + editor.form.inside.y + 10];
        }, id);
        const type = async (id, text) => {
            await page.mouse.click(...await field(id));
            await page.keyboard.press('Control+A');
            await page.keyboard.type(text);
            await page.keyboard.press('Enter');
        };
        await type('p-text', 'Start');
        await type('p-width', '90');
        await type('p-x', 'far');
        await type('p-id', 'start');
        expect(await state()).toMatchObject({ selected: 'start', place: [200, 250, 90], text: 'Start' });

        // The "Add to the screen" button, for each type of the palette: none fails.
        const [addX, addY] = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const add = Core.controls.find(c => c.id === 'tools').find('add');
            return [add.absolute.x + add.form.inside.x + 30, add.absolute.y + add.form.inside.y + 10];
        });
        for(let index = 0; index < types; index++){
            await page.evaluate(async index => {
                const { Core } = await import('/core.js');
                Core.controls.find(c => c.id === 'tools').find('palette').selectedIndex = index;
            }, index);
            await page.mouse.click(addX, addY);
        }
        expect((await state()).children.length).toBe(7 + types);
        expect(errors).toEqual([]);
    });

    test('the editor: the screen is saved, opened again when the page comes back, and tried', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const play = screen.find('play'), sound = screen.find('sound');
            const saved = storage.get('control-demo-screen');
            return { children: screen.children.map(c => c.id), play: play === null ? null : [play.inside.x, play.inside.y, play.canMove],
                sound: sound === null ? null : sound.checked, selected: Core.selection === null ? null : Core.selection.id, editing: Core.editing,
                selecting: screen.selecting, saved: saved === null ? null : JSON.stringify(saved).includes('canMove') };
        });
        const tool = id => page.evaluate(async id => {
            const { Core } = await import('/core.js');
            const button = Core.controls.find(c => c.id === 'tools').find(id);
            return [button.absolute.x + button.form.inside.x + 12, button.absolute.y + button.form.inside.y + 12];
        }, id);
        await expect.poll(async () => (await state())?.children).toEqual(['title', 'play', 'sound', 'levels', 'options', 'quit']);
        // The first frame has docked the tools.
        await expect.poll(async () => (await tool('save'))[1]).toBeGreaterThan(100);

        // The button is moved, then the screen is saved: what the editor set to design is not in the file.
        await page.mouse.click(350, 130);
        await page.keyboard.press('Shift+ArrowRight');
        await page.mouse.click(...await tool('save'));
        expect(await state()).toMatchObject({ play: [30, 60, true], saved: false });

        // "New" empties the screen; the page loaded again opens what was saved.
        await page.mouse.click(...await tool('new'));
        expect(await state()).toMatchObject({ children: [], selected: null, selecting: true });
        await page.reload();
        await expect.poll(async () => (await state())?.children).toEqual(['title', 'play', 'sound', 'levels', 'options', 'quit']);
        expect(await state()).toMatchObject({ play: [30, 60, true], selecting: true, selected: null });
        await expect.poll(async () => (await tool('try'))[1]).toBeGreaterThan(100);

        // Tried: a click uses the check box instead of selecting it. Back to editing: it selects again.
        await page.mouse.click(...await tool('try'));
        expect((await state()).editing).toBe(false);
        await page.mouse.click(302, 174);
        expect(await state()).toMatchObject({ sound: false, selected: null });
        await page.mouse.click(...await tool('try'));
        await page.mouse.click(302, 174);
        // The end of the trial shows the screen as it was drawn: the box is checked again.
        expect(await state()).toMatchObject({ sound: true, selected: 'sound', editing: true });
    });

    test('the editor: an action is chosen for an event, saved with the screen, and called when the screen is tried', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const saved = storage.get('control-demo-screen');
            // A click brings a control in front of the others: the order of the children is not looked at.
            return { children: screen.children.map(c => c.id).sort(), play: screen.find('play')?.actions, sound: screen.find('sound')?.actions, title: screen.title,
                modal: Core.modal !== null, popup: Core.popup !== null,
                saved: saved === null ? null : Object.fromEntries(saved.screens[0].screen.control.children.filter(child => child.actions !== undefined).map(child => [child.id, child.actions])) };
        });
        const at = (window, id) => page.evaluate(async ([window, id]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + 12, control.absolute.y + control.form.inside.y + 12];
        }, [window, id]);
        await expect.poll(async () => (await state())?.children).toEqual(['levels', 'options', 'play', 'quit', 'sound', 'title']);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        expect(await state()).toMatchObject({ play: { click: 'showMessage' }, sound: { change: 'showInTitle' }, title: 'Screen' });

        // Tried: the button calls its action, a dialogue box; the check box calls its own, which writes in the title.
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(350, 130);
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).modal).toBe(false);
        await page.mouse.click(302, 174);
        expect((await state()).title).toBe('sound: off');
        await page.mouse.click(...await at('tools', 'try'));

        // Edited: the button is selected, and the line "on click" of the panel chooses another action.
        await page.mouse.click(350, 130);
        expect((await state()).modal).toBe(false);
        const line = await at('properties', 'p-on-click');
        await page.mouse.click(...line);
        await expect.poll(async () => (await state()).popup).toBe(true);
        // The rows of the list that opened: (none), showMessage, showInTitle, emptyTitle, openScreen. The third is chosen.
        const row = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const list = Core.popup.children.find(child => Array.isArray(child.items));
            const height = list.rowHeight > 0 ? list.rowHeight : (list.size.height - list.border.top - list.border.bottom) / list.items.length;
            return [list.absolute.x + Core.popup.inside.x + 20, list.absolute.y + Core.popup.inside.y + list.border.top + height * 2.5];
        });
        await page.mouse.click(...row);
        await expect.poll(async () => (await state()).play).toEqual({ click: 'showInTitle' });

        // Saved: the names of the actions are in the file. The page loaded again acts the same.
        await page.mouse.click(...await at('tools', 'save'));
        expect((await state()).saved).toEqual({ play: { click: 'showInTitle' }, sound: { change: 'showInTitle' }, options: { click: { action: 'openScreen', value: 'options' } }, quit: { click: { action: 'openOver', value: 'quit' } } });
        await page.reload();
        await expect.poll(async () => (await state())?.children).toEqual(['levels', 'options', 'play', 'quit', 'sound', 'title']);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(350, 130);
        expect(await state()).toMatchObject({ title: 'play: done', modal: false, play: { click: 'showInTitle' } });
    });

    test('the editor: tabs take controls in their pages; pages and menus are typed as a text, saved, and the menu acts', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const tabs = screen.find('tabs1'), bar = screen.find('menuBar1');
            const saved = storage.get('control-demo-screen');
            const kept = saved === null ? [] : saved.screens[0].screen.control.children;
            return { children: screen.children.map(c => c.id).sort(), selected: Core.selection === null ? null : Core.selection.id,
                pages: tabs === null ? null : tabs.pages.map(page => [page.title, page.control.id, page.control.children.map(c => c.id)]),
                menus: bar === null ? null : bar.menus, content: Core.controls.some(c => c.id === 'content'), modal: Core.modal !== null, popup: Core.popup !== null,
                saved: { pages: kept.find(c => c.id === 'tabs1')?.pages.map(page => [page.title, (page.control.children ?? []).map(c => c.id)]), menus: kept.find(c => c.id === 'menuBar1')?.menus } };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        /** Drags a row of the palette, by its type, to a point of the page. */
        const drag = async (type, x, y) => {
            // The middle of its row, wherever the palette is in the tools.
            await page.mouse.move(...await page.evaluate(async type => {
                const { Core } = await import('/core.js');
                const palette = Core.controls.find(c => c.id === 'tools').find('palette');
                const index = palette.items.indexOf(type);
                // Shown first, if the palette has to scroll for it.
                palette.reveal(index);
                const rows = palette.rowsRectangle();
                return [palette.absolute.x + palette.form.inside.x + 80, rows.y + palette.form.inside.y + palette.lineHeight() * (index - palette.scrollBar.value + 0.5)];
            }, type));
            await page.mouse.down();
            await page.mouse.move(x - 40, y - 20, { steps: 4 });
            await page.mouse.move(x, y, { steps: 4 });
            await page.mouse.up();
        };
        await expect.poll(async () => (await state())?.children).toEqual(['levels', 'options', 'play', 'quit', 'sound', 'title']);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        await page.mouse.click(...await at('tools', 'new'));
        expect((await state()).children).toEqual([]);

        // Tabs are dragged onto the screen: two pages. A button is dropped in the page that shows: it is in the page.
        await drag('tabs', 300, 80);
        expect(await state()).toMatchObject({ selected: 'tabs1', pages: [['One', 'page1', []], ['Two', 'page2', []]] });
        await drag('button', 340, 140);
        expect(await state()).toMatchObject({ selected: 'button1', children: ['tabs1'], pages: [['One', 'page1', ['button1']], ['Two', 'page2', []]] });

        // The tabs are selected by their bar; "Edit…" opens their pages as a text. A line more is a page more.
        await page.mouse.click(480, 92);
        expect((await state()).selected).toBe('tabs1');
        await page.mouse.click(...await at('properties', 'p-pages'));
        await expect.poll(async () => (await state()).content).toBe(true);
        await page.keyboard.press('Control+A');
        await page.keyboard.type('Sound\nKeys\nScreen');
        await page.mouse.click(...await at('content', 'content-apply'));
        expect(await state()).toMatchObject({ content: false, selected: 'tabs1', pages: [['Sound', 'page1', ['button1']], ['Keys', 'page2', []], ['Screen', 'page3', []]] });
        // Cancel changes nothing. The window "Content" places its buttons at its first frame: the click waits for it.
        await page.mouse.click(...await at('properties', 'p-pages'));
        await expect.poll(async () => (await state()).content).toBe(true);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        await page.keyboard.press('Control+A');
        await page.keyboard.type('Alone');
        await page.mouse.click(...await at('content', 'content-cancel'));
        expect(await state()).toMatchObject({ content: false, pages: [['Sound', 'page1', ['button1']], ['Keys', 'page2', []], ['Screen', 'page3', []]] });

        // A menu bar is added, and its menus are typed: an item names an action of the program.
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const palette = Core.controls.find(c => c.id === 'tools').find('palette');
            palette.selectedIndex = palette.items.indexOf('menuBar');
        });
        await page.mouse.click(...await at('tools', 'add'));
        expect(await state()).toMatchObject({ selected: 'menuBar1', menus: [{ text: 'Menu', items: [{ text: 'One' }, { text: 'Two' }] }] });
        await page.mouse.click(...await at('properties', 'p-menus'));
        await expect.poll(async () => (await state()).content).toBe(true);
        await page.keyboard.press('Control+A');
        await page.keyboard.type('Game\n  Say hello = showMessage | Ctrl+H\n  -\n  More\n    Deep\nHelp');
        await page.mouse.click(...await at('content', 'content-apply'));
        const menus = [{ text: 'Game', items: [{ text: 'Say hello', action: 'showMessage', shortcut: 'Ctrl+H' }, { separator: true }, { text: 'More', items: [{ text: 'Deep' }] }] }, { text: 'Help', items: [] }];
        expect((await state()).menus).toEqual(menus);

        // Edited, a click on the bar selects it and opens nothing. Tried, it opens its menu, and the item calls its action.
        const title = await at('screen', 'menuBar1', 20, 10);
        await page.mouse.click(...title);
        expect(await state()).toMatchObject({ popup: false, selected: 'menuBar1' });
        await page.mouse.click(...await at('tools', 'save'));
        expect((await state()).saved).toEqual({ pages: [['Sound', ['button1']], ['Keys', []], ['Screen', []]], menus });
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(...title);
        await expect.poll(async () => (await state()).popup).toBe(true);
        await page.mouse.click(title[0] + 20, title[1] + 32);
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).modal).toBe(false);
        // Its shortcut too, while its window is the one that has the focus: a click in the screen gives it.
        await page.mouse.click(640, 320);
        await page.keyboard.press('Control+H');
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Enter');

        // The page loaded again shows what was saved.
        await page.reload();
        await expect.poll(async () => (await state())?.children).toEqual(['menuBar1', 'tabs1']);
        expect(await state()).toMatchObject({ pages: [['Sound', 'page1', ['button1']], ['Keys', 'page2', []], ['Screen', 'page3', []]], menus });
        expect(errors).toEqual([]);
    });
    test('the editor: a value is typed for an action, saved, and given to it; a press on the title of a tab shows its page', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const texts = control => [control.text, ...control.children.flatMap(texts)].filter(text => typeof text === 'string' && text !== '');
            const saved = storage.get('control-demo-screen');
            const tabs = screen.find('tabs1');
            return { children: screen.children.map(c => c.id).sort(), selected: Core.selection === null ? null : Core.selection.id, play: screen.find('play')?.actions,
                said: Core.modal === null ? null : texts(Core.modal), page: tabs === null ? null : tabs.selectedIndex,
                shown: tabs === null ? null : tabs.pages.map(page => page.control.visible),
                saved: saved === null ? null : saved.screens[0].screen.control.children.find(child => child.id === 'play')?.actions };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        await expect.poll(async () => (await state())?.children).toEqual(['levels', 'options', 'play', 'quit', 'sound', 'title']);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);

        // The button is selected; under "on click", the text its action receives is typed.
        await page.mouse.click(350, 130);
        expect(await state()).toMatchObject({ selected: 'play', play: { click: 'showMessage' } });
        await page.mouse.click(...await at('properties', 'p-on-click-value'));
        await page.keyboard.type('The game starts.');
        await page.keyboard.press('Enter');
        const actions = { click: { action: 'showMessage', value: 'The game starts.' } };
        await expect.poll(async () => (await state()).play).toEqual(actions);
        await page.mouse.click(...await at('tools', 'save'));
        expect((await state()).saved).toEqual(actions);

        // Tried: the action shows the text the screen gave it.
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(350, 130);
        await expect.poll(async () => (await state()).said).not.toBeNull();
        expect((await state()).said).toContain('The game starts.');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).said).toBeNull();
        await page.mouse.click(...await at('tools', 'try'));

        // Tabs are added: two pages. Edited, a press on the second title selects the tabs and shows the second page.
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const palette = Core.controls.find(c => c.id === 'tools').find('palette');
            palette.selectedIndex = palette.items.indexOf('tabs');
        });
        await page.mouse.click(...await at('tools', 'add'));
        expect(await state()).toMatchObject({ selected: 'tabs1', page: 0, shown: [true, false] });
        const second = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const tabs = Core.controls.find(c => c.id === 'screen').find('tabs1');
            const title = tabs.titles()[1];
            return [tabs.absolute.x + tabs.form.inside.x + title.x + Math.floor(title.width / 2), tabs.absolute.y + tabs.form.inside.y + 10];
        });
        await page.mouse.click(350, 130);
        expect((await state()).selected).toBe('play');
        await page.mouse.click(...second);
        await expect.poll(async () => (await state()).shown).toEqual([false, true]);
        expect(await state()).toMatchObject({ selected: 'tabs1', page: 1, said: null });

        // The page loaded again gives the same text to the action.
        await page.reload();
        await expect.poll(async () => (await state())?.children).toEqual(['levels', 'options', 'play', 'quit', 'sound', 'title']);
        expect((await state()).play).toEqual(actions);
        expect(errors).toEqual([]);
    });
    test('the editor: a project of several screens; a button opens another screen, tried in the editor and in the program', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools') ?? Core.controls.find(c => c.id === 'source');
            if(screen === undefined || tools === undefined) return null;
            const list = tools.find('screens');
            const saved = storage.get('control-demo-screen');
            return { children: screen.children.map(c => c.id), title: screen.title, editing: Core.editing, modal: Core.modal !== null, popup: Core.popup !== null,
                screens: list === null ? null : list.items, shown: list === null ? null : list.selectedItem, status: tools.find('status').text,
                windows: Core.controls.filter(c => c.id === 'screen').length, saved: saved === null ? null : saved.screens.map(entry => entry.name) };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        const MAIN = ['title', 'play', 'sound', 'levels', 'options', 'quit'], OPTIONS = ['title', 'music', 'volume', 'percent', 'logo', 'back'];
        await expect.poll(async () => (await state())?.children).toEqual(MAIN);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        expect(await state()).toMatchObject({ screens: ['main', 'options', 'quit'], shown: 'main', title: 'Screen', windows: 1 });

        // Edited, a click on the button "Options" selects it. Tried, it opens the other screen, whose button comes back.
        await page.mouse.click(...await at('screen', 'options'));
        expect(await state()).toMatchObject({ children: MAIN, shown: 'main' });
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).children).toEqual(OPTIONS);
        expect(await state()).toMatchObject({ title: 'Options', shown: 'options', editing: false, windows: 1 });
        await page.mouse.click(...await at('screen', 'back'));
        await expect.poll(async () => (await state()).children).toEqual(MAIN);
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).children).toEqual(OPTIONS);
        // The end of the trial comes back to the screen that was designed.
        await page.mouse.click(...await at('tools', 'try'));
        expect(await state()).toMatchObject({ children: MAIN, shown: 'main', editing: true, windows: 1 });

        // The list of the tools chooses the screen to design.
        await page.mouse.click(...await at('tools', 'screens'));
        await expect.poll(async () => (await state()).popup).toBe(true);
        const row = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const list = Core.popup.children.find(child => Array.isArray(child.items));
            const height = list.rowHeight > 0 ? list.rowHeight : (list.size.height - list.border.top - list.border.bottom) / list.items.length;
            return [list.absolute.x + Core.popup.inside.x + 20, list.absolute.y + Core.popup.inside.y + list.border.top + height * 1.5];
        });
        await page.mouse.click(...row);
        await expect.poll(async () => (await state()).shown).toBe('options');
        expect(await state()).toMatchObject({ children: OPTIONS, title: 'Options' });

        // A screen is added, empty, and renamed in a box; a label is put in it.
        await page.mouse.click(...await at('tools', 'screen-add'));
        expect(await state()).toMatchObject({ screens: ['main', 'options', 'quit', 'screen2'], shown: 'screen2', children: [] });
        await page.mouse.click(...await at('tools', 'screen-rename'));
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Control+A');
        await page.keyboard.type('credits');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).screens).toEqual(['main', 'options', 'quit', 'credits']);
        expect(await state()).toMatchObject({ shown: 'credits', modal: false });
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const palette = Core.controls.find(c => c.id === 'tools').find('palette');
            palette.selectedIndex = palette.items.indexOf('label');
        });
        await page.mouse.click(...await at('tools', 'add'));
        expect((await state()).children).toEqual(['label1']);

        // Saved: the three screens are kept. The page loaded again shows the first one, and has them all.
        await page.mouse.click(...await at('tools', 'save'));
        expect((await state()).saved).toEqual(['main', 'options', 'quit', 'credits']);
        await page.reload();
        await expect.poll(async () => (await state())?.children).toEqual(MAIN);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        expect(await state()).toMatchObject({ screens: ['main', 'options', 'quit', 'credits'], shown: 'main' });

        // Removing a screen asks first: "No" keeps it, "Yes" removes it and shows the next one.
        await page.mouse.click(...await at('tools', 'screen-remove'));
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Escape');
        await expect.poll(async () => (await state()).modal).toBe(false);
        expect((await state()).screens).toEqual(['main', 'options', 'quit', 'credits']);
        await page.mouse.click(...await at('tools', 'screen-remove'));
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).screens).toEqual(['options', 'quit', 'credits']);
        expect(await state()).toMatchObject({ shown: 'options', children: OPTIONS, windows: 1 });
        // Ctrl+Z brings it back, shown, with what was drawn in it; "Redo" removes it again.
        await page.keyboard.press('Control+Z');
        await expect.poll(async () => (await state()).screens).toEqual(['main', 'options', 'quit', 'credits']);
        expect(await state()).toMatchObject({ shown: 'main', children: MAIN, status: 'Undone: removing "main".' });
        await page.mouse.click(...await at('tools', 'redo'));
        await expect.poll(async () => (await state()).screens).toEqual(['options', 'quit', 'credits']);
        expect(await state()).toMatchObject({ shown: 'options', children: OPTIONS, windows: 1 });
        // What is saved still has the three screens: the program reads them.
        await page.goto('/examples/screen.html');
        await expect.poll(async () => (await state())?.children).toEqual(MAIN);
        expect(await state()).toMatchObject({ status: 'Showing what is saved.\n4 screens.', editing: false });
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).children).toEqual(OPTIONS);
        expect(await state()).toMatchObject({ title: 'Options', windows: 1 });
        await page.mouse.click(...await at('screen', 'back'));
        await expect.poll(async () => (await state()).children).toEqual(MAIN);
        expect(errors).toEqual([]);
    });
    test('the editor: a screen over another, the screens offered for an action, a renaming that the actions follow, the order of the screens', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const shown = Core.controls.filter(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools') ?? Core.controls.find(c => c.id === 'source');
            if(shown.length === 0 || tools === undefined) return null;
            const list = tools.find('screens');
            const line = Core.controls.find(c => c.id === 'properties')?.find('p-on-click-value') ?? null;
            const saved = storage.get('control-demo-screen');
            const texts = control => [control.text, ...control.children.flatMap(texts)].filter(text => typeof text === 'string' && text !== '');
            return { titles: shown.map(c => c.title), overs: Core.controls.filter(c => c.id === 'over').map(c => c.title), sound: shown[0].find('sound')?.checked ?? null,
                screens: list === null ? null : list.items, editing: Core.editing, said: Core.modal === null || Core.modal.id === 'screen' ? null : texts(Core.modal),
                modal: Core.modal === null ? null : Core.modal.title, status: tools.find('status').text, selected: Core.selection === null ? null : Core.selection.id,
                line: line === null ? null : [line.items ?? null, line.selectedIndex ?? null],
                back: saved === null ? null : saved.screens.map(entry => [entry.name, (entry.screen.control.children ?? []).find(child => child.id === 'back')?.actions.click.value ?? null]) };
        });
        /** A point of a control of the window in front that has this id. */
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.filter(c => c.id === window).at(-1).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        await expect.poll(async () => (await state())?.screens).toEqual(['main', 'options', 'quit']);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);

        // Tried: "Quit" shows a question over the screen, which waits behind it. "No" closes it.
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(...await at('screen', 'quit'));
        await expect.poll(async () => (await state()).overs).toEqual(['Quit']);
        await page.mouse.click(...await at('screen', 'sound'));
        expect(await state()).toMatchObject({ sound: true, overs: ['Quit'], titles: ['Screen'] });
        await page.mouse.click(...await at('over', 'no'));
        await expect.poll(async () => (await state()).overs).toEqual([]);
        // "Yes" calls its action with its text; the end of the trial closes the question.
        await page.mouse.click(...await at('screen', 'quit'));
        await page.mouse.click(...await at('over', 'yes'));
        await expect.poll(async () => (await state()).said).toContain('Goodbye.');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).said).toBeNull();
        await page.mouse.click(...await at('tools', 'try'));
        expect(await state()).toMatchObject({ overs: [], editing: true, titles: ['Screen'] });

        // Edited: the value of an action that opens a screen is chosen among the screens of the project.
        await page.mouse.click(...await at('screen', 'options'));
        expect(await state()).toMatchObject({ selected: 'options', line: [['(none)', 'main', 'options', 'quit'], 2] });

        // The screen is renamed: the button "Back" of the options opens it under its new name.
        await page.mouse.click(...await at('tools', 'screen-rename'));
        await expect.poll(async () => (await state()).modal).toBe('Rename');
        await page.keyboard.press('Control+A');
        await page.keyboard.type('menu');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).screens).toEqual(['menu', 'options', 'quit']);
        expect((await state()).status).toBe('Renamed as "menu".\n1 action follows.');
        // It is moved after the options: the program will open the options first.
        await page.mouse.click(...await at('tools', 'screen-down'));
        expect((await state()).screens).toEqual(['options', 'menu', 'quit']);
        await page.mouse.click(...await at('tools', 'save'));
        expect((await state()).back).toEqual([['options', 'menu'], ['menu', null], ['quit', null]]);

        // The program: the first screen is the options; "Back" opens the menu; "Quit" shows the question over it.
        await page.goto('/examples/screen.html');
        await expect.poll(async () => (await state())?.titles).toEqual(['Options']);
        await page.mouse.click(...await at('screen', 'back'));
        await expect.poll(async () => (await state()).titles).toEqual(['Screen']);
        await page.mouse.click(...await at('screen', 'quit'));
        await expect.poll(async () => (await state()).titles).toEqual(['Screen', 'Quit']);
        expect((await state()).modal).toBe('Quit');
        // The screen behind waits: its check box, beside the question, is not reached.
        const sound = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === 'screen').find('sound');
            return [control.absolute.x + control.form.inside.x + 12, control.absolute.y + control.form.inside.y + 12];
        });
        await page.mouse.click(...sound);
        expect(await state()).toMatchObject({ sound: true, titles: ['Screen', 'Quit'] });
        await page.mouse.click(...await at('screen', 'no'));
        await expect.poll(async () => (await state()).titles).toEqual(['Screen']);
        await page.mouse.click(...sound);
        expect(await state()).toMatchObject({ sound: false, modal: null, titles: ['sound: off'] });
        expect(errors).toEqual([]);
    });
    test('the values of the program: set in a screen, found again in another, when it is opened again, and at the next visit', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.filter(c => c.id === 'screen').at(-1);
            const tools = Core.controls.find(c => c.id === 'tools') ?? Core.controls.find(c => c.id === 'source');
            if(screen === undefined || tools === undefined) return null;
            const shows = Core.controls.find(c => c.id === 'properties')?.find('p-shows') ?? null;
            return { title: screen.title, music: screen.find('music')?.checked ?? null, volume: screen.find('volume')?.value ?? null, percent: screen.find('percent')?.text ?? null,
                sound: screen.find('sound')?.checked ?? null, values: Core.values.toJSON(), shows: shows === null ? null : shows.items[shows.selectedIndex], editing: Core.editing,
                selected: Core.selection === null ? null : Core.selection.id, kept: storage.get('control-demo-values') };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.filter(c => c.id === window).at(-1).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);

        // Edited: the check box names the value it shows, in the line "shows"; nothing follows yet.
        await page.mouse.click(...await at('screen', 'sound'));
        expect(await state()).toMatchObject({ selected: 'sound', shows: 'sound', values: {} });

        // Tried: the options. The box is unchecked, the gauge is pressed near its end: the label beside it follows.
        await page.mouse.click(...await at('tools', 'try'));
        // A control gives what was drawn at the first frame after the trial starts: the click waits for it, as a user would.
        await expect.poll(async () => (await state()).values).toEqual({ sound: true });
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).title).toBe('Options');
        await expect.poll(async () => (await state()).values).toEqual({ sound: true, music: true, volume: 60 });
        await page.mouse.click(...await at('screen', 'music'));
        await page.mouse.click(...await at('screen', 'volume', 144, 10));
        await expect.poll(async () => (await state()).percent).toBe('90');
        expect(await state()).toMatchObject({ music: false, volume: 90, values: { sound: true, music: false, volume: 90 } });
        // Back to the menu and to the options again: the screen is created again, and shows what was set.
        await page.mouse.click(...await at('screen', 'back'));
        await expect.poll(async () => (await state()).title).toBe('Screen');
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).title).toBe('Options');
        await expect.poll(async () => (await state()).percent).toBe('90');
        expect(await state()).toMatchObject({ music: false, volume: 90 });
        // The end of the trial: the screen as it was drawn, and no value left.
        await page.mouse.click(...await at('tools', 'try'));
        expect(await state()).toMatchObject({ title: 'Screen', sound: true, values: {}, editing: true });
        await page.mouse.click(...await at('tools', 'save'));

        // The program: the same, and what is set is kept in the browser for the next visit.
        await page.goto('/examples/screen.html');
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await expect.poll(async () => (await state()).values.sound).toBe(true);
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).title).toBe('Options');
        await page.mouse.click(...await at('screen', 'music'));
        await page.mouse.click(...await at('screen', 'volume', 32, 10));
        await expect.poll(async () => (await state()).percent).toBe('20');
        expect((await state()).kept).toEqual({ sound: true, music: false, volume: 20 });
        await page.reload();
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).percent).toBe('20');
        expect(await state()).toMatchObject({ music: false, volume: 20, title: 'Options' });
        expect(errors).toEqual([]);
    });
    test('the editor: a control that is moved sticks to its neighbours, shows a guide, and is free with Alt or without "Snap"', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const sound = screen.find('sound');
            return { title: screen.title, x: sound.inside.x, y: sound.inside.y, guides: Core.snap === null ? null : Core.snap.guides(screen).length, snap: tools.find('snap').checked, alt: Core.modifiers.alt };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.filter(c => c.id === window).at(-1).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        /** Grabs "sound" with the right button and holds it this far from where it is. */
        const hold = async (dx, dy) => {
            const [x, y] = await at('screen', 'sound', 80, 12);
            await page.mouse.move(x, y);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(x + dx, y + dy, { steps: 4 });
        };
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        expect(await state()).toMatchObject({ x: 20, y: 110, guides: 0, snap: true });

        // Held 4 pixels to the right of the left edge it shares with the title and the buttons: it stays along them.
        await hold(4, 34);
        expect(await state()).toMatchObject({ x: 20 });
        expect((await state()).guides).toBeGreaterThan(0);
        await page.mouse.up({ button: 'right' });
        expect(await state()).toMatchObject({ x: 20, guides: 0 });

        // With Alt held down, it goes where the mouse puts it.
        await page.keyboard.down('Alt');
        await hold(4, 0);
        expect(await state()).toMatchObject({ x: 24, guides: 0, alt: true });
        await page.mouse.up({ button: 'right' });
        await page.keyboard.up('Alt');
        expect((await state()).alt).toBe(false);

        // Without "Snap", it is free; with it again, it sticks again.
        await page.mouse.click(...await at('tools', 'snap'));
        expect((await state()).snap).toBe(false);
        await hold(-2, 0);
        await page.mouse.up({ button: 'right' });
        expect(await state()).toMatchObject({ x: 22 });
        await page.mouse.click(...await at('tools', 'snap'));
        await hold(1, 0);
        await page.mouse.up({ button: 'right' });
        expect(await state()).toMatchObject({ x: 20, snap: true });
        expect(errors).toEqual([]);
    });
    test('an image chosen on the computer: kept in the project, drawn in the editor and in the program; too heavy, refused; removed after asking', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        /** A PNG file of one colour, written here: the file the user would choose. */
        const png = (side, [red, green, blue]) => {
            const crc = bytes => { let c = ~0; for(const byte of bytes){ c ^= byte; for(let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; };
            const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), head = Buffer.alloc(4), tail = Buffer.alloc(4); head.writeUInt32BE(data.length); tail.writeUInt32BE(crc(body)); return Buffer.concat([head, body, tail]); };
            const header = Buffer.alloc(13);
            header.writeUInt32BE(side, 0); header.writeUInt32BE(side, 4); header.set([8, 2, 0, 0, 0], 8);
            const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: side }, () => Buffer.from([red, green, blue])))]);
            return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: side }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
        };
        await page.goto('/examples/editor.html');
        // The colour of the canvas near the top of the button "play": its image, whole and centred, is there.
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { storage } = await import('/browser.js');
            const screen = Core.controls.filter(c => c.id === 'screen').at(-1);
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined) return null;
            const play = screen.find('play');
            const ratio = screen.paint.context.canvas.width / screen.size.width;
            const colour = [...screen.paint.context.getImageData(Math.round((play.absolute.x + 48) * ratio), Math.round((play.absolute.y + 4) * ratio), 1, 1).data].slice(0, 3);
            const list = Core.controls.find(c => c.id === 'properties')?.find('p-image') ?? null;
            return { title: screen.title, image: play.image, colour, status: tools === undefined ? null : tools.find('status').text, selected: Core.selection === null ? null : Core.selection.id,
                list: list === null ? null : [list.items, list.selectedIndex], kept: Object.keys(storage.get('control-demo-screen')?.images ?? {}), modal: Core.modal === null ? null : Core.modal.text };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.filter(c => c.id === window).at(-1).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        /** Opens the list of the line "image" and clicks its row "Choose a file…", the second when the project has no image yet. */
        const choose = async row => {
            const [x, y] = await at('properties', 'p-image');
            await page.mouse.click(x, y);
            const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(x, y + 24 * (row + 1))]);
            return chooser;
        };
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        await page.mouse.click(...await at('screen', 'play'));
        await expect.poll(async () => (await state()).list).toEqual([['(none)', 'Choose a file…', 'Type an address…'], 0]);

        // Too heavy: refused, and said.
        const heavy = await choose(1);
        await heavy.setFiles({ name: 'heavy.png', mimeType: 'image/png', buffer: Buffer.concat([png(8, [0, 0, 255]), Buffer.alloc(600000)]) });
        await expect.poll(async () => (await state()).status).toMatch(/^The image is too large:\n\d+ KB, 500 KB at most\.$/);
        expect(await state()).toMatchObject({ image: '', list: [['(none)', 'Choose a file…', 'Type an address…'], 0] });

        // A small red image: in the project, on the button, in the list.
        const chooser = await choose(1);
        await chooser.setFiles({ name: 'red.png', mimeType: 'image/png', buffer: png(8, [255, 0, 0]) });
        await expect.poll(async () => (await state()).image).toBe('red.png');
        expect(await state()).toMatchObject({ selected: 'play', status: 'Added the image\n"red.png".', list: [['(none)', 'red.png', 'Choose a file…', 'Type an address…', 'Remove the image…'], 1] });
        await expect.poll(async () => (await state()).colour).toEqual([255, 0, 0]);
        await page.mouse.click(...await at('tools', 'save'));
        expect(await state()).toMatchObject({ status: 'Saved.', kept: ['red.png'] });

        // The program, at another visit: the image came with the project.
        await page.goto('/examples/screen.html');
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        expect((await state()).image).toBe('red.png');
        await expect.poll(async () => (await state()).colour).toEqual([255, 0, 0]);
        // And the editor, at another visit: it is still in the list.
        await page.goto('/examples/editor.html');
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        await page.mouse.click(...await at('screen', 'play'));
        await expect.poll(async () => (await state()).list).toEqual([['(none)', 'red.png', 'Choose a file…', 'Type an address…', 'Remove the image…'], 1]);
        // The mouse leaves the button: over it, a tint is drawn on the image.
        await page.mouse.move(5, 5);
        await expect.poll(async () => (await state()).colour).toEqual([255, 0, 0]);

        // Taken out of the project: asked first; Escape keeps it, Enter removes it.
        const remove = async () => {
            const [x, y] = await at('properties', 'p-image');
            await page.mouse.click(x, y);
            await page.mouse.click(x, y + 24 * 5);
            await expect.poll(async () => (await state()).modal).toBe('Remove the image "red.png"?\n1 control in 1 screen will show none.\nThis cannot be undone.');
        };
        await remove();
        await page.keyboard.press('Escape');
        await expect.poll(async () => (await state()).modal).toBe(null);
        expect(await state()).toMatchObject({ image: 'red.png', list: [['(none)', 'red.png', 'Choose a file…', 'Type an address…', 'Remove the image…'], 1] });
        await remove();
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).status).toBe('Removed the image\n"red.png".');
        // The button shows none any more; what is saved has no image.
        expect(await state()).toMatchObject({ modal: null, image: '', selected: 'play', list: [['(none)', 'Choose a file…', 'Type an address…'], 0] });
        await page.mouse.move(5, 5);
        await expect.poll(async () => (await state()).colour).not.toEqual([255, 0, 0]);
        await page.mouse.click(...await at('tools', 'save'));
        expect(await state()).toMatchObject({ status: 'Saved.', kept: [] });
        expect(errors).toEqual([]);
    });
    test('the editor: the line "shows" lists the names known; one click links a label to the value of a check box', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.filter(c => c.id === 'screen').at(-1);
            const list = Core.controls.find(c => c.id === 'properties')?.find('p-shows') ?? null;
            if(screen === undefined) return null;
            return { selected: Core.selection === null ? null : Core.selection.id, list: list === null ? null : [list.items, list.selectedIndex],
                title: screen.find('title').text, shows: screen.find('title').shows, sound: screen.find('sound').checked };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.filter(c => c.id === window).at(-1).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        await expect.poll(async () => (await state())?.title).toBe('Name of the player');
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        await page.mouse.click(...await at('screen', 'title'));
        await expect.poll(async () => (await state()).selected).toBe('title');
        const [items, index] = (await state()).list;
        expect([items[0], items.at(-1), index, items.includes('sound')]).toEqual(['(none)', 'Type a name…', 0, true]);
        // The list opens; the row "sound" is clicked.
        const [x, y] = await at('properties', 'p-shows');
        await page.mouse.click(x, y);
        await page.mouse.click(x, y + 24 * (items.indexOf('sound') + 1));
        await expect.poll(async () => (await state()).shows).toBe('sound');
        expect((await state()).list[1]).toBe(items.indexOf('sound'));
        // Tried: the label writes the value of the check box, and follows it.
        await page.mouse.click(...await at('tools', 'try'));
        await expect.poll(async () => (await state()).title).toBe(String((await state()).sound));
        const before = (await state()).sound;
        await page.mouse.click(...await at('screen', 'sound'));
        await expect.poll(async () => (await state()).title).toBe(String(!before));
    });
    test('the editor: a long message goes to the next line between its words, and is whole on the status line', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        await page.goto('/examples/editor.html');
        // The lines of the status line, cut with the fonts of this browser, and whether they fit its rectangle.
        const status = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { wrapLines } = await import('/draw.js');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(tools === undefined) return null;
            const label = tools.find('status');
            const rect = label.rectangle.rectangleBackground();
            const font = label.drawing.theme.text.font;
            const lines = wrapLines(label.text, rect.width, line => label.paint.measureText(line, font).width);
            return { text: label.text, wrap: label.wrap, lines, wide: lines.every(line => label.paint.measureText(line, font).width <= rect.width),
                high: lines.length * Math.round(font.size * 1.2) <= rect.height };
        });
        const at = id => page.evaluate(async id => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === 'tools').find(id);
            return [control.absolute.x + control.form.inside.x + 12, control.absolute.y + control.form.inside.y + 12];
        }, id);
        await expect.poll(async () => (await status())?.wrap).toBe(true);
        await expect.poll(async () => (await at('try'))[1]).toBeGreaterThan(100);
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(...await at('import'))]);
        await chooser.setFiles({ name: 'my saved game project.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
        await expect.poll(async () => (await status()).text).toBe('Cannot open my saved game project.json: it is not JSON.');
        const shown = await status();
        expect(shown.lines.length).toBeGreaterThan(1);
        expect(shown.lines.join(' ')).toBe(shown.text);
        expect(shown).toMatchObject({ wide: true, high: true });
    });
    test('an image: loaded from its address and drawn in its rectangle, in the editor and in the program', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        // The colour of the canvas at this point of the image "logo": its sun is there, when it is whole in its rectangle.
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const { Controls } = await import('/serialize.js');
            const screen = Core.controls.filter(c => c.id === 'screen').at(-1);
            if(screen === undefined) return null;
            const logo = screen.find('logo');
            let sun = null;
            if(logo !== null){
                const canvas = screen.paint.context.canvas;
                const ratio = canvas.width / screen.size.width;
                const [left, top] = [logo.absolute.x + logo.size.width * 176 / 240, logo.absolute.y + logo.size.height / 2 - logo.size.width / 3 + logo.size.width * 52 / 240];
                sun = [...screen.paint.context.getImageData(Math.round(left * ratio), Math.round(top * ratio), 1, 1).data].slice(0, 3);
            }
            return { title: screen.title, types: Controls.types.includes('image'), sun, logo: logo === null ? null : [logo.type, logo.image, logo.imageMode, logo.size.width, logo.size.height] };
        });
        const at = (window, id, dx = 12, dy = 12) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.filter(c => c.id === window).at(-1).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        const SUN = [246, 196, 83];
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        expect(await state()).toMatchObject({ types: true, logo: null });

        // Tried: the options hold the image.
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).title).toBe('Options');
        expect((await state()).logo).toEqual(['image', 'logo.svg', 'contain', 130, 90]);
        await expect.poll(async () => (await state()).sun).toEqual(SUN);
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(...await at('tools', 'save'));

        // The program: the same image, from the same address.
        await page.goto('/examples/screen.html');
        await expect.poll(async () => (await state())?.title).toBe('Screen');
        await page.mouse.click(...await at('screen', 'options'));
        await expect.poll(async () => (await state()).title).toBe('Options');
        await expect.poll(async () => (await state()).sun).toEqual(SUN);
        expect(errors).toEqual([]);
    });
    test('the editor: undo and redo, copy, paste and duplicate, and the order of the controls', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined || tools === undefined) return null;
            const play = screen.find('play');
            return { children: screen.children.map(c => c.id), selected: Core.selection === null ? null : Core.selection.id,
                play: play === null ? null : [play.inside.x, play.inside.y], status: tools.find('status').text };
        });
        const tool = id => page.evaluate(async id => {
            const { Core } = await import('/core.js');
            const button = Core.controls.find(c => c.id === 'tools').find(id);
            return [button.absolute.x + button.form.inside.x + 12, button.absolute.y + button.form.inside.y + 12];
        }, id);
        const START = ['title', 'play', 'sound', 'levels', 'options', 'quit'];
        await expect.poll(async () => (await state())?.children).toEqual(START);
        await expect.poll(async () => (await tool('undo'))[1]).toBeGreaterThan(100);

        // A click, even a second one, only selects: the button does not act, and the order is left alone.
        await page.mouse.click(350, 130);
        await page.mouse.click(350, 130);
        const modal = await page.evaluate(async () => (await import('/core.js')).Core.modal !== null);
        expect(modal).toBe(false);
        expect(await state()).toMatchObject({ children: START, selected: 'play' });

        // Moved by the arrows, then undone and redone with the keyboard: the control stays selected.
        await page.keyboard.press('Shift+ArrowRight');
        await expect.poll(async () => (await state()).play).toEqual([30, 60]);
        // The state is noted at the next frame.
        await page.waitForTimeout(100);
        await page.keyboard.press('Control+z');
        expect(await state()).toMatchObject({ play: [20, 60], selected: 'play', status: 'Undone.' });
        await page.keyboard.press('Control+y');
        expect(await state()).toMatchObject({ play: [30, 60], selected: 'play', status: 'Redone.' });
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Control+z');
        expect(await state()).toMatchObject({ play: [20, 60], status: 'Nothing to undo.' });

        // Duplicated, copied and pasted: new ids, each a step further.
        await page.keyboard.press('Control+d');
        expect(await state()).toMatchObject({ children: [...START, 'button1'], selected: 'button1' });
        await page.keyboard.press('Control+c');
        await page.keyboard.press('Control+v');
        await page.mouse.click(...await tool('paste'));
        expect(await state()).toMatchObject({ children: [...START, 'button1', 'button2', 'button3'], selected: 'button3' });
        const places = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            return ['button1', 'button2', 'button3'].map(id => [screen.find(id).inside.x, screen.find(id).inside.y, screen.find(id).text, screen.find(id).actions.click]);
        });
        expect(places).toEqual([[36, 76, 'Play', 'showMessage'], [52, 92, 'Play', 'showMessage'], [68, 108, 'Play', 'showMessage']]);

        // The order: to the back, to the front, with the buttons.
        await page.mouse.click(...await tool('back'));
        expect((await state()).children).toEqual(['button3', ...START, 'button1', 'button2']);
        await page.mouse.click(...await tool('front'));
        expect((await state()).children).toEqual([...START, 'button1', 'button2', 'button3']);

        // Removed by the Delete key, and brought back by "Undo".
        await page.keyboard.press('Delete');
        await expect.poll(async () => (await state()).children).toEqual([...START, 'button1', 'button2']);
        await page.waitForTimeout(100);
        await page.mouse.click(...await tool('undo'));
        expect((await state()).children).toEqual([...START, 'button1', 'button2', 'button3']);
        await page.mouse.click(...await tool('redo'));
        expect((await state()).children).toEqual([...START, 'button1', 'button2']);

        // While the screen is tried, the shortcuts of the editor rest.
        await page.mouse.click(...await tool('try'));
        await page.keyboard.press('Control+z');
        expect((await state()).children).toEqual([...START, 'button1', 'button2']);
    });

    test('the editor: a control of the program, the gauge, is added, set, saved, read again and used', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            const panel = Core.controls.find(c => c.id === 'properties');
            if(screen === undefined || tools === undefined || panel === undefined) return null;
            const gauge = screen.find('gauge1');
            return { palette: tools.find('palette').items.includes('gauge'), index: tools.find('palette').items.indexOf('gauge'),
                gauge: gauge === null ? null : [gauge.type, gauge.value, gauge.max, gauge.size.width, gauge.size.height, gauge.actions],
                lines: ['p-value', 'p-max', 'p-on-change'].map(id => panel.find(id) !== null), title: screen.title,
                selected: Core.selection === null ? null : Core.selection.id };
        });
        const at = (window, id, dx = 12, dy = 10) => page.evaluate(async ([window, id, dx, dy]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + dx, control.absolute.y + control.form.inside.y + dy];
        }, [window, id, dx, dy]);
        await expect.poll(async () => (await state())?.palette).toBe(true);
        await expect.poll(async () => (await at('tools', 'add'))[1]).toBeGreaterThan(100);

        // The gauge is chosen in the palette and added: the panel shows what it writes, and the line of its event.
        await page.evaluate(async index => {
            const { Core } = await import('/core.js');
            Core.controls.find(c => c.id === 'tools').find('palette').selectedIndex = index;
        }, (await state()).index);
        await page.mouse.click(...await at('tools', 'add'));
        expect(await state()).toMatchObject({ gauge: ['gauge', 30, 100, 160, 20, {}], lines: [true, true, true], selected: 'gauge1' });

        // Its maximum is typed; its action is chosen: the third row of the list is showInTitle.
        await page.mouse.click(...await at('properties', 'p-max', 20));
        await page.keyboard.press('Control+A');
        await page.keyboard.type('200');
        await page.keyboard.press('Enter');
        await page.mouse.click(...await at('properties', 'p-on-change'));
        const row = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const list = Core.popup.children.find(child => Array.isArray(child.items));
            const height = list.rowHeight > 0 ? list.rowHeight : (list.size.height - list.border.top - list.border.bottom) / list.items.length;
            return [list.absolute.x + Core.popup.inside.x + 20, list.absolute.y + Core.popup.inside.y + list.border.top + height * 2.5];
        });
        await page.mouse.click(...row);
        await expect.poll(async () => (await state()).gauge).toEqual(['gauge', 30, 200, 160, 20, { change: 'showInTitle' }]);

        // Saved, the page loaded again: the gauge is back. Tried: a press in its middle sets its value and calls its action.
        await page.mouse.click(...await at('tools', 'save'));
        await page.reload();
        await expect.poll(async () => (await state())?.gauge).toEqual(['gauge', 30, 200, 160, 20, { change: 'showInTitle' }]);
        await expect.poll(async () => (await at('tools', 'try'))[1]).toBeGreaterThan(100);
        await page.mouse.click(...await at('tools', 'try'));
        await page.mouse.click(...await at('screen', 'gauge1', 80, 10));
        expect(await state()).toMatchObject({ gauge: ['gauge', 100, 200, 160, 20, { change: 'showInTitle' }], title: 'gauge1: 100' });
        expect(errors).toEqual([]);
    });

    test('the editor: the screen is exported to a file and imported; the program reads it and its buttons act', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'with the mouse and the keyboard');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const tools = Core.controls.find(c => c.id === 'tools');
            if(screen === undefined) return null;
            return { children: screen.children.map(c => c.id), play: screen.find('play')?.inside.x ?? null, title: screen.title, editing: Core.editing,
                modal: Core.modal !== null, selected: Core.selection === null ? null : Core.selection.id,
                status: (tools ?? Core.controls.find(c => c.id === 'source'))?.find('status').text ?? null };
        });
        const at = (window, id) => page.evaluate(async ([window, id]) => {
            const { Core } = await import('/core.js');
            const control = Core.controls.find(c => c.id === window).find(id);
            return [control.absolute.x + control.form.inside.x + 12, control.absolute.y + control.form.inside.y + 12];
        }, [window, id]);
        const START = ['title', 'play', 'sound', 'levels', 'options', 'quit'];
        await expect.poll(async () => (await state())?.children).toEqual(START);
        await expect.poll(async () => (await at('tools', 'export'))[1]).toBeGreaterThan(100);

        // The button is moved, and the screen exported: the browser downloads a file of JSON.
        await page.mouse.click(350, 130);
        await page.keyboard.press('Shift+ArrowRight');
        const [download] = await Promise.all([page.waitForEvent('download'), page.mouse.click(...await at('tools', 'export'))]);
        expect(download.suggestedFilename()).toBe('control-demo-screen.json');
        const stream = await download.createReadStream();
        let text = '';
        for await (const chunk of stream) text += chunk.toString('utf8');
        const json = JSON.parse(text);
        expect(json.screens.map(entry => entry.name)).toEqual(['main', 'options', 'quit']);
        expect(json.screens[0].screen.control.children.map(child => [child.id, child.x])).toEqual([['title', 20], ['play', 30], ['sound', 20], ['levels', 240], ['options', 20], ['quit', 160]]);
        expect(text.includes('canMove')).toBe(false);
        expect((await state()).status).toBe('Exported as control-demo-screen.json.');

        // A new screen, then the file is imported: the screen is back, and the import can be undone.
        await page.mouse.click(...await at('tools', 'new'));
        expect((await state()).children).toEqual([]);
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(...await at('tools', 'import'))]);
        await chooser.setFiles({ name: 'menu.json', mimeType: 'application/json', buffer: Buffer.from(text) });
        await expect.poll(async () => (await state()).status).toBe('Imported menu.json.');
        expect(await state()).toMatchObject({ children: START, play: 30 });
        // A file that is not a screen is refused, and the screen is kept.
        const [again] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(...await at('tools', 'import'))]);
        await again.setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
        await expect.poll(async () => (await state()).status).toBe('Cannot open notes.txt: it is not JSON.');
        expect((await state()).children).toEqual(START);
        await page.mouse.click(...await at('tools', 'save'));

        // The program, without the editor: it reads what was saved, in use. Its buttons act; nothing is selected.
        await page.goto('/examples/screen.html');
        await expect.poll(async () => (await state())?.children).toEqual(START);
        expect(await state()).toMatchObject({ play: 30, editing: false, status: 'Showing what is saved.\n3 screens.' });
        const tools = await page.evaluate(async () => (await import('/core.js')).Core.controls.map(c => c.id).sort());
        expect(tools).toEqual(['screen', 'source']);
        // The check box is at (291, 162) in the page; the button, moved, at (301, 112).
        await page.mouse.click(302, 174);
        expect(await state()).toMatchObject({ title: 'sound: off', selected: null });
        await page.mouse.click(360, 130);
        await expect.poll(async () => (await state()).modal).toBe(true);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await state()).modal).toBe(false);

        // The same program reads the exported file.
        await expect.poll(async () => (await at('source', 'file'))[1]).toBeGreaterThan(50);
        const moved = JSON.parse(text);
        moved.screens[0].screen.control.title = 'From a file';
        moved.screens[0].screen.control.children[1].actions = { click: 'launchRocket' };
        const [file] = await Promise.all([page.waitForEvent('filechooser'), page.mouse.click(...await at('source', 'file'))]);
        await file.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(moved)) });
        await expect.poll(async () => (await state()).title).toBe('From a file');
        expect((await state()).status).toBe('Showing other.json.\n3 screens.\nNot declared: launchRocket.');
        expect(errors).toEqual([]);
    });

    test('the right click: the menu of the table when the desktop is in use, the move when it is edited', async ({ page }) => {
        await openWindowDemo(page);
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const explorer = Core.controls.find(c => c.id === 'explorer');
            if(explorer === undefined) return null;
            const files = explorer.children.find(c => c.id === 'files');
            const add = explorer.children.find(c => c.id === 'toolbar').children.find(c => c.text === 'New file');
            return { editing: Core.editing, menu: Core.popup === null ? null : Core.popup.items.map(item => item.text ?? '-'), modal: Core.modal !== null,
                files: files.items.map(item => item.name), chosen: files.selectedIndex, add: [add.inside.x, add.inside.y] };
        });
        const rightDrag = async (x, y, toX, toY) => {
            await page.mouse.move(x, y);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(toX, toY, { steps: 4 });
            await page.mouse.up({ button: 'right' });
        };
        await expect.poll(state).toEqual({ editing: false, menu: null, modal: false, files: ['Letter.txt', 'Report.txt', 'Budget.txt'], chosen: -1, add: [8, 6] });

        // In use: the right button moves nothing. On a file, it chooses it and opens its menu.
        await rightDrag(95, 122, 125, 126);
        expect(await state()).toMatchObject({ menu: null, add: [8, 6] });
        await page.mouse.click(450, 186, { button: 'right' });
        expect(await state()).toMatchObject({ menu: ['Delete "Letter.txt"', '-', 'New file'], chosen: 0 });
        // Its first item asks before deleting.
        await page.mouse.click(470, 200);
        expect(await state()).toMatchObject({ menu: null, modal: true });
        await page.keyboard.press('Enter');
        await expect.poll(state).toMatchObject({ modal: false, files: ['Report.txt', 'Budget.txt'], chosen: -1 });

        // Shift+F10 opens the menu of the control that has the focus; Escape closes it.
        await page.mouse.click(450, 186);
        await page.keyboard.press('Shift+F10');
        expect(await state()).toMatchObject({ menu: ['Delete "Report.txt"', '-', 'New file'], chosen: 0 });
        await page.keyboard.press('Escape');
        expect((await state()).menu).toBe(null);

        // Edited: the right button moves the controls of the toolbar, and opens no menu.
        await page.mouse.click(408, 122);
        expect((await state()).editing).toBe(true);
        await rightDrag(95, 122, 125, 126);
        expect((await state()).add).toEqual([38, 10]);
        await page.mouse.click(450, 186, { button: 'right' });
        expect((await state()).menu).toBe(null);
    });

    test('the menus: a sub-menu, and the shortcuts written in them', async ({ page }) => {
        await openWindowDemo(page);
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const explorer = Core.controls.find(c => c.id === 'explorer');
            if(explorer === undefined) return null;
            const [folders, files] = ['folders', 'files'].map(id => explorer.children.find(c => c.id === id));
            const popup = Core.popup;
            return { menus: Core.controls.filter(form => popup !== null && popup.holds(form)).map(form => form.items.map(item => item.text ?? '-')),
                modal: Core.modal !== null, folders: folders.items.length, files: files.items.length, maximized: explorer.maximized };
        });
        await expect.poll(state).toEqual({ menus: [], modal: false, folders: 5, files: 3, maximized: false });

        // 'View', then the mouse over 'Folders': its sub-menu opens beside the menu.
        await page.mouse.click(110, 86);
        expect((await state()).menus).toEqual([['Maximise or restore', 'Folders', '-', 'Save the toolbar', 'Reset the toolbar']]);
        await page.mouse.move(120, 101 + 28 + 14, { steps: 3 });
        await expect.poll(async () => (await state()).menus).toEqual([['Maximise or restore', 'Folders', '-', 'Save the toolbar', 'Reset the toolbar'], ['Open every folder', 'Close every folder']]);
        // Its first item opens every folder, and closes both menus.
        const menu = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            return [Core.popup.inside.x, Core.popup.inside.y];
        });
        await page.mouse.move(menu[0] + 30, menu[1] + 15, { steps: 3 });
        await page.mouse.click(menu[0] + 30, menu[1] + 15);
        await expect.poll(state).toMatchObject({ menus: [], folders: 6 });

        // The shortcuts: Alt+M maximises, Alt+N asks for the name of a new file, Del asks before deleting.
        await page.mouse.click(450, 186);
        await page.keyboard.press('Alt+m');
        await expect.poll(async () => (await state()).maximized).toBe(true);
        await page.keyboard.press('Alt+m');
        await expect.poll(async () => (await state()).maximized).toBe(false);
        await page.keyboard.press('Alt+n');
        expect((await state()).modal).toBe(true);
        await page.keyboard.press('Enter');
        await expect.poll(state).toMatchObject({ modal: false, files: 4 });
        await page.mouse.click(450, 186);
        await page.keyboard.press('Delete');
        expect((await state()).modal).toBe(true);
        await page.keyboard.press('Enter');
        await expect.poll(state).toMatchObject({ modal: false, files: 3 });
    });

    test('the toolbar is saved in JSON by the browser, and comes back when the page is loaded again', async ({ page }) => {
        await openWindowDemo(page);
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const explorer = Core.controls.find(c => c.id === 'explorer');
            if(explorer === undefined) return null;
            const toolbar = explorer.find('toolbar');
            const add = toolbar.find('add');
            const saved = localStorage.getItem('control-demo-toolbar');
            // rows: the tree has its rows once a frame has laid the window out; before that, a click would miss.
            return { editing: Core.editing, add: [add.inside.x, add.inside.y], ids: toolbar.children.map(c => c.id).sort(), checked: toolbar.find('edit').checked,
                saved: saved === null ? null : JSON.parse(saved).control.children.length, modal: Core.modal !== null, rows: explorer.find('folders').items.length };
        });
        const start = { editing: false, add: [8, 6], ids: ['add', 'edit', 'kinds', 'remove'], checked: false, saved: null, modal: false, rows: 5 };
        await expect.poll(state).toEqual(start);
        // In edit mode, the right button moves 'New file' in the toolbar.
        await page.mouse.click(408, 122);
        await page.mouse.move(95, 122);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(125, 126, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        expect(await state()).toMatchObject({ editing: true, add: [38, 10], saved: null });
        // 'View', 'Save the toolbar': it is written in the browser.
        await page.mouse.click(110, 86);
        await page.mouse.click(140, 101 + 28 * 2 + 9 + 14);
        expect((await state()).saved).toBe(4);

        // The page is loaded again: the toolbar is created from what was saved, and its controls work.
        await page.reload();
        await windowDemoReady(page);
        await expect.poll(state).toEqual({ editing: true, add: [38, 10], ids: ['add', 'edit', 'kinds', 'remove'], checked: true, saved: 4, modal: false, rows: 5 });
        await page.mouse.click(125, 126);
        expect((await state()).modal).toBe(true);
        await page.keyboard.press('Escape');
        await expect.poll(async () => (await state()).modal).toBe(false);

        // 'Reset the toolbar' forgets it.
        await page.mouse.click(110, 86);
        await page.mouse.click(140, 101 + 28 * 2 + 9 + 28 + 14);
        expect(await state()).toEqual(start);
        await page.reload();
        await windowDemoReady(page);
        await expect.poll(state).toEqual(start);
    });

    test('drag and drop: a file of the table is carried to a folder of the tree', async ({ page }) => {
        await openWindowDemo(page);
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const explorer = Core.controls.find(c => c.id === 'explorer');
            if(explorer === undefined) return null;
            const [folders, files] = ['folders', 'files'].map(id => explorer.children.find(c => c.id === id));
            const label = Core.dragDropManager.label;
            return { files: files.items.map(item => item.name), invoices: folders.roots[0].children[0].files.map(item => item.name),
                dragging: Core.dragdrop.dragging, label: label !== null && Core.controls.includes(label) ? label.text : null };
        });
        await expect.poll(state).toEqual({ files: ['Letter.txt', 'Report.txt', 'Budget.txt'], invoices: ['January.pdf', 'February.pdf'], dragging: false, label: null });

        // 'Report.txt' is pressed and dragged: a label follows the mouse. Over the table, nothing takes it.
        await page.mouse.move(300, 207);
        await page.mouse.down();
        await page.mouse.move(320, 215, { steps: 3 });
        expect(await state()).toMatchObject({ dragging: true, label: 'Report.txt' });
        await expect(page.locator('body')).toHaveCSS('cursor', 'not-allowed');
        // Over 'Documents', the folder it is in: refused. Over 'Invoices': taken.
        await page.mouse.move(140, 158, { steps: 3 });
        await expect(page.locator('body')).toHaveCSS('cursor', 'not-allowed');
        await page.mouse.move(140, 182, { steps: 3 });
        await expect(page.locator('body')).toHaveCSS('cursor', 'default');
        await page.mouse.up();
        expect(await state()).toEqual({ files: ['Letter.txt', 'Budget.txt'], invoices: ['January.pdf', 'February.pdf', 'Report.txt'], dragging: false, label: null });

        // Escape gives up: nothing moves.
        await page.mouse.move(300, 186);
        await page.mouse.down();
        await page.mouse.move(140, 182, { steps: 4 });
        expect((await state()).label).toBe('Letter.txt');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        expect(await state()).toEqual({ files: ['Letter.txt', 'Budget.txt'], invoices: ['January.pdf', 'February.pdf', 'Report.txt'], dragging: false, label: null });
    });

    test('two buttons held together are followed separately', async ({ page }) => {
        const held = () => page.evaluate(() => [window.scene.Core.mouse.left, window.scene.Core.mouse.right]);
        await page.mouse.move(...inBox);
        await page.mouse.down();
        await page.mouse.down({ button: 'right' });
        expect(await held()).toEqual([true, true]);
        await page.mouse.up();
        expect(await held()).toEqual([false, true]);
        await page.mouse.up({ button: 'right' });
        expect(await held()).toEqual([false, false]);
    });

    test('cutting then pasting goes through the system clipboard', async ({ page, browserName }) => {
        // Even an ordinary text area, without Control, then pastes an empty text.
        test.skip(browserName === 'webkit' && process.platform === 'win32', 'WebKit for Windows loses the text written by the page');
        await page.mouse.click(...inText);
        await page.keyboard.type('abc');
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.press('ControlOrMeta+x');
        expect(await textOf(page)).toBe('');
        await page.keyboard.press('ControlOrMeta+v');
        await page.keyboard.press('ControlOrMeta+v');
        await expect.poll(() => textOf(page)).toBe('abcabc');
    });

    test('the wheel scrolls the page when the control does not use it', async ({ page }) => {
        await page.mouse.move(...inBox);
        await page.mouse.wheel(0, 200);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    });
});

test.describe('with a finger', () => {
    test.skip(({ hasTouch }) => !hasTouch, 'a touch screen is needed');
    test.beforeEach(({ page }) => openScene(page));

    test('a touch is a click, and leaves no hover', async ({ page }) => {
        await page.evaluate(() => {
            window.calls = [];
            for(const name of ['leftDown', 'leftUp', 'leave']) window.scene.box.mouse[name] = () => window.calls.push(name);
        });
        await page.touchscreen.tap(...inBox);
        expect(await page.evaluate(() => [window.calls, window.scene.Core.mousehover.control])).toEqual([['leftDown', 'leftUp', 'leave'], null]);
    });

    test('a touch in a text field gives the focus to the input area', async ({ page }) => {
        await page.touchscreen.tap(...inText);
        await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('TEXTAREA');
    });

    test('dragging a control, then moving another one with a long press', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Playwright can only drag a finger in Chromium');
        const session = await page.context().newCDPSession(page);
        const finger = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });

        await finger('touchStart', [190, 50]);
        for(let i = 1; i <= 5; i++) await finger('touchMove', [190 + i * 8, 50 + i * 4]);
        expect(await page.evaluate(() => window.scene.Core.dragdrop.dragging)).toBe(true);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        await finger('touchEnd');

        await finger('touchStart', inBox);
        await page.waitForFunction(() => window.scene.Core.mouse.right);
        await finger('touchMove', [105, 80]);
        await finger('touchMove', [110, 100]);
        await finger('touchEnd');
        expect(await place(page, 'box')).toEqual([50, 40, 100, 100]);
    });
});

/**
 * Puts on the screen of the editor a panel (id 'box') holding two buttons (b1, b2). Gives, on the page, an empty
 * place of the panel, and the middle of each button.
 */
async function panelOnScreen(page){
    return page.evaluate(async () => {
        const { Core } = await import('/core.js');
        const { Factory } = await import('/factory.js');
        const { FactoryButton } = await import('/Controls/controlbutton.js');
        const screen = Core.controls.find(c => c.id === 'screen');
        const box = Object.assign(new Factory(Core).create(10, 230, 420, 60), { id: 'box' });
        screen.add(box);
        for(const [id, x] of [['b1', 10], ['b2', 120]]) box.add(Object.assign(new FactoryButton(Core).create(x, 10, 80, 30), { id, text: id }));
        const at = (control, dx, dy) => [screen.inside.x + control.absolute.x + dx, screen.inside.y + control.absolute.y + dy];
        const [b1, b2] = box.children;
        return { empty: at(box, 380, 40), b1: at(b1, 40, 15), b2: at(b2, 40, 15) };
    });
}

test.describe('the editor with a finger', () => {
    test.skip(({ hasTouch }) => !hasTouch, 'a touch screen is needed');
    test('a rectangle drawn with a finger on the screen selects several controls', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Playwright can only drag a finger in Chromium');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const state = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            if(screen === undefined || Core.controls.find(c => c.id === 'properties') === undefined) return null;
            const nothing = Core.controls.find(c => c.id === 'properties').find('nothing');
            return { selected: Core.selected.map(c => c.id), marquee: Core.marquee !== null, panel: nothing === null ? null : nothing.text.split('\n')[0] };
        });
        // On the page: a free point of the screen at its bottom right, and the middle of the first two controls.
        const points = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const screen = Core.controls.find(c => c.id === 'screen');
            const [first, second] = screen.children;
            const at = (control, dx, dy) => [screen.inside.x + control.absolute.x + dx, screen.inside.y + control.absolute.y + dy];
            return { free: at(screen, screen.size.width - 20, screen.size.height - 20),
                first: at(first, first.size.width / 2, first.size.height / 2), second: at(second, second.size.width / 2, second.size.height / 2),
                ids: [first.id, second.id], all: screen.children.map(c => c.id) };
        });
        await expect.poll(async () => (await state())?.selected).toEqual([]);
        // The windows of the editor are wider than a phone: the screen is brought to the left edge of the view.
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            Core.controls.find(c => c.id === 'screen').move.to(0, 0);
            Core.controls.find(c => c.id === 'screen').toFront();
        });
        await page.waitForTimeout(500);
        const { free, first, second, ids } = await points();
        const to = [Math.min(first[0], second[0]), Math.min(first[1], second[1])];
        const session = await page.context().newCDPSession(page);
        const touch = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
        await touch('touchStart', free);
        for(let i = 1; i <= 6; i++) await touch('touchMove', [free[0] + (to[0] - free[0]) * i / 6, free[1] + (to[1] - free[1]) * i / 6]);
        expect((await state()).marquee).toBe(true);
        await touch('touchEnd');
        const drawn = await state();
        expect(drawn.selected).toEqual(expect.arrayContaining(ids));
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        expect(errors).toEqual([]);
    });
    test('a rectangle drawn with a finger in a panel selects the controls it holds', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Playwright can only drag a finger in Chromium');
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto('/examples/editor.html');
        const selected = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            return Core.controls.find(c => c.id === 'properties') === undefined ? null : Core.selected.map(c => c.id).sort();
        });
        await expect.poll(selected).toEqual([]);
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            Core.controls.find(c => c.id === 'screen').move.to(0, 0);
            Core.controls.find(c => c.id === 'screen').toFront();
        });
        await page.waitForTimeout(500);
        const { empty, b1 } = await panelOnScreen(page);
        const session = await page.context().newCDPSession(page);
        const touch = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
        await touch('touchStart', empty);
        for(let i = 1; i <= 6; i++) await touch('touchMove', [empty[0] + (b1[0] - empty[0]) * i / 6, empty[1] + (b1[1] - empty[1]) * i / 6]);
        await touch('touchEnd');
        await expect.poll(selected).toEqual(['b1', 'b2']);
        expect(errors).toEqual([]);
    });
});
