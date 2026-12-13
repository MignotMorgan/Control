/** The scroll bar and the list. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryList } from '../Controls/controllist.js';
import { createForm, createControl, box } from './helpers.js';

// The window is at (100, 50), borders of 10: a control placed at (x, y) is at (110 + x, 60 + y) in the page.
let form, dispatcher;
const keys = (key, ...mods) => ({ key, keyCode: 0, shift: false, ctrl: mods.includes('ctrl'), alt: false, meta: false, capslock: null });
const press = (...names) => names.map(name => dispatcher.keyDown(keys(name)));
const down = (x, y) => dispatcher.pointerDown('left', x, y);
const move = (x, y) => dispatcher.pointerMove(x, y, 1);
const up = (x, y) => dispatcher.pointerUp('left', x, y);
function drawn(){
    form.paint.calls = [];
    dispatcher.frame();
    return form.paint;
}

describe('ControlScrollBar', () => {
    /** A bar of 20 × 200 at (110, 60) in the page; max 100, page 100: the thumb is half of it, 1 pixel is worth 1. */
    function bar(flags = {}, width = 20, height = 200){
        form = createForm();
        dispatcher = new Dispatcher();
        const control = Object.assign(new FactoryScrollBar().create(0, 0, width, height), { max: 100, page: 100, ...flags });
        control.changes = 0;
        control.onChange = () => control.changes++;
        form.add(control);
        return control;
    }
    it('value stays between 0 and max, in whatever order they are written; writing it does not call onChange', () => {
        const b = bar({ max: 0 });
        b.value = 50;
        assert.equal(b.value, 0);
        b.max = 80;
        assert.equal(b.value, 50);
        b.max = 30;
        assert.equal(b.value, 30);
        for(const bad of [-5, NaN, undefined]){ b.value = bad; assert.equal(b.value, 0); }
        assert.equal(b.changes, 0);
    });
    it('the thumb tells the visible part and the position; nothing to scroll, no thumb', () => {
        const b = bar();
        assert.deepEqual(b.thumb(), { start: 0, length: 100 });
        b.value = 100;
        assert.deepEqual(b.thumb(), { start: 100, length: 100 });
        b.max = 1e6;
        assert.equal(b.thumb().length, 16, 'never too small to be grabbed');
        for(const max of [0, -5]){ b.max = max; assert.equal(b.thumb(), null); }
        down(120, 100); up(120, 100);
        assert.equal(b.changes, 0);
        drawn();
    });
    it('dragging the thumb follows the mouse, even outside the bar, until the release', () => {
        const b = bar();
        down(120, 80);
        assert.deepEqual([b.value, b.changes, b.dragging], [0, 0, true], 'grabbing moves nothing');
        move(120, 110);
        assert.deepEqual([b.value, b.changes], [30, 1]);
        move(400, 140); dispatcher.frame();
        assert.equal(b.value, 60);
        move(400, 900); dispatcher.frame();
        assert.equal(b.value, 100);
        up(400, 900); dispatcher.frame();
        dispatcher.pointerMove(120, 70, 0); dispatcher.frame();
        assert.deepEqual([b.value, b.dragging], [100, false]);
    });
    it('released outside the bar before any frame, the thumb still takes the last move', () => {
        const b = bar();
        down(120, 80);
        move(400, 140);
        up(400, 140);
        assert.deepEqual([b.value, b.changes], [60, 1]);
        dispatcher.frame();
        assert.equal(b.dragging, false);
    });
    it('pressing beside the thumb brings it under the mouse, and holds it', () => {
        const b = bar();
        down(120, 210);
        assert.equal(b.value, 100);
        move(120, 190);
        assert.equal(b.value, 80);
        up(120, 190);
    });
    it('an abandoned press, a removal or a disabling stop the drag', () => {
        for(const stop of [() => dispatcher.longPress(), b => form.remove(b), b => { b.enabled = false; }]){
            const b = bar();
            down(120, 80);
            stop(b);
            b.mouseDrag();
            move(120, 150); dispatcher.frame();
            assert.deepEqual([b.value, b.dragging], [0, false]);
        }
    });
    it('the wheel moves by three steps per notch, and lets the page scroll at the end', () => {
        const b = bar({ step: 2 });
        dispatcher.pointerMove(120, 100, 0);
        assert.deepEqual([dispatcher.wheel(0, -100), b.value], [false, 0]);
        assert.deepEqual([dispatcher.wheel(0, 100), b.value, b.changes], [true, 6, 1]);
        b.value = 100;
        assert.equal(dispatcher.wheel(0, 100), false);
    });
    it('the keys: arrows, pages, start and end; the others stay with the host', () => {
        const b = bar({ page: 10, step: 2 });
        b.focus();
        const after = name => { const [used] = press(name); return [used, b.value]; };
        assert.deepEqual(after('ArrowDown'), [true, 2]);
        assert.deepEqual(after('ArrowRight'), [true, 4]);
        assert.deepEqual(after('ArrowUp'), [true, 2]);
        assert.deepEqual(after('ArrowLeft'), [true, 0]);
        assert.deepEqual(after('PageDown'), [true, 10]);
        assert.deepEqual(after('PageUp'), [true, 0]);
        assert.deepEqual(after('End'), [true, 100]);
        assert.deepEqual(after('Home'), [true, 0]);
        assert.deepEqual(after('a'), [false, 0]);
        assert.equal(dispatcher.keyDown(keys('End', 'ctrl')), false);
        assert.equal(b.value, 0);
    });
    it('horizontal: everything happens along the width', () => {
        const b = bar({ horizontal: true }, 200, 20);
        assert.deepEqual(b.thumb(), { start: 0, length: 100 });
        down(120, 70); move(150, 70); up(150, 70);
        assert.equal(b.value, 30);
        dispatcher.pointerMove(120, 70, 0);
        dispatcher.wheel(100, 0);
        assert.equal(b.value, 33);
        assert.ok(drawn().named('fillRectangle').some(call => call[0] === 43 && call[2] === 100 && call[3] === 16));
    });
});

describe('ControlList', () => {
    /** A list at (110, 60) in the page, 200 × 104, borders of 2: five rows of 20. */
    function list(count, flags = {}){
        form = createForm();
        dispatcher = new Dispatcher();
        const control = Object.assign(new FactoryList().create(0, 0, 200, 104), { rowHeight: 20, items: Array.from({ length: count }, (_, i) => 'row ' + i), ...flags });
        control.changes = [];
        control.onChange = () => control.changes.push(control.selectedIndex);
        form.add(control);
        dispatcher.frame();
        return control;
    }
    const click = (x, y) => { down(x, y); up(x, y); };
    const rowY = i => 62 + i * 20 + 10;
    const texts = () => drawn().named('drawText').map(call => call[2]);

    it('clicking a row chooses it; the void below the last one changes nothing', () => {
        const l = list(3);
        assert.deepEqual([l.selectedIndex, l.selectedItem], [-1, null]);
        click(130, rowY(1));
        assert.deepEqual([l.selectedIndex, l.selectedItem, l.changes], [1, 'row 1', [1]]);
        click(130, rowY(1));
        click(130, rowY(4));
        click(110, 60);
        assert.deepEqual([l.selectedIndex, l.changes], [1, [1]]);
        assert.equal(Core.focus, l);
    });
    it('the keys: arrows, pages, start, end; the chosen row stays visible', () => {
        const l = list(20);
        l.focus();
        assert.deepEqual(press('ArrowDown', 'ArrowDown', 'ArrowUp'), [true, true, true]);
        assert.deepEqual(l.changes, [0, 1, 0]);
        press('ArrowUp');
        assert.equal(l.changes.length, 3, 'already at the top');
        press('PageDown');
        assert.equal(l.selectedIndex, 4);
        press('End');
        assert.deepEqual([l.selectedIndex, l.scrollBar.value], [19, 15]);
        press('PageUp', 'PageUp');
        assert.deepEqual([l.selectedIndex, l.scrollBar.value], [11, 11]);
        press('Home');
        assert.deepEqual([l.selectedIndex, l.scrollBar.value], [0, 0]);
        assert.deepEqual(press('a', 'Enter', ' '), [false, false, false]);
        l.selectedIndex = -1;
        press('ArrowUp');
        assert.equal(l.selectedIndex, 19);
    });
    it('writing selectedIndex shows the row without calling onChange; a row that does not exist: none', () => {
        const l = list(20);
        l.selectedIndex = 10;
        assert.deepEqual([l.selectedIndex, l.scrollBar.value, l.changes], [10, 6, []]);
        for(const bad of [20, -3, 1.5, 'a']){ l.selectedIndex = bad; assert.equal(l.selectedIndex, -1); }
        l.select(99);
        assert.deepEqual(l.changes, []);
    });
    it('only the visible rows are drawn, even in the middle of ten thousand', () => {
        const l = list(10000);
        assert.deepEqual(texts(), ['row 0', 'row 1', 'row 2', 'row 3', 'row 4']);
        l.scrollBar.value = 5000.5;
        assert.deepEqual(texts(), ['row 5000', 'row 5001', 'row 5002', 'row 5003', 'row 5004', 'row 5005']);
        l.scrollBar.value = 1e9;
        assert.equal(texts().at(-1), 'row 9999');
    });
    it('the bar only exists if there is something to scroll, and follows the size, the place and the theme of the list', () => {
        const l = list(3);
        assert.deepEqual([l.scrollBar.visible, l.scrollBar.enabled, l.rowsRectangle().width], [false, false, 196]);
        for(let i = 0; i < 10; i++) l.items.push('x');
        dispatcher.frame();
        assert.deepEqual([l.scrollBar.visible, l.scrollBar.max, l.scrollBar.page, l.rowsRectangle().width], [true, 8, 5, 182]);
        assert.deepEqual(box(l.scrollBar), [194, 12, 14, 100]);
        l.resize.to(150, 64); l.move.to(50, 40);
        l.customTheme().control.color = '#123456';
        dispatcher.frame();
        assert.deepEqual(box(l.scrollBar), [184, 42, 14, 60]);
        assert.equal(l.scrollBar.theme, l.theme);
    });
    it('the wheel and the bar scroll; the focus stays on the list; the row shown is the one chosen', () => {
        const l = list(20);
        dispatcher.pointerMove(130, rowY(0), 0);
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(l.scrollBar.value, 3);
        click(130, rowY(0));
        assert.equal(l.selectedIndex, 3);
        down(300, 160); up(300, 160);
        assert.deepEqual([l.scrollBar.value, Core.focus, l.selectedIndex], [15, l, 3]);
        assert.equal(dispatcher.wheel(0, 100), false);
    });
    it('the items can be objects, and disappear', () => {
        const l = list(0, { items: [{ name: 'Ana' }, { name: 'Bo' }] });
        l.itemText = user => user.name;
        assert.deepEqual(texts(), ['Ana', 'Bo']);
        l.select(1);
        assert.equal(l.selectedItem.name, 'Bo');
        l.items.pop();
        assert.deepEqual([l.selectedIndex, l.selectedItem], [-1, null]);
        l.items = [];
        press('ArrowDown', 'End', 'PageDown', 'Home');
        assert.equal(l.selectedIndex, -1);
        assert.deepEqual(texts(), []);
    });
    it('the chosen row and the hovered row can be seen', () => {
        const l = list(3);
        const theme = l.theme.control;
        l.selectedIndex = 0;
        dispatcher.pointerMove(130, rowY(2), 0);
        const paint = drawn();
        assert.deepEqual(paint.named('fillRectangle').filter(call => call[4] === theme.accent), [[12, 12, 196, 20, theme.accent]]);
        assert.deepEqual(paint.named('fillRectangle').filter(call => call[4] === theme.hover.color), [[12, 52, 196, 20, theme.hover.color]]);
        assert.equal(paint.named('drawText')[0][3].color, theme.accentText);
    });
    it('disabled, or inside a disabled control, nothing changes it', () => {
        const l = list(20);
        l.focus();
        l.enabled = false;
        click(130, rowY(1)); press('End');
        assert.deepEqual([l.selectedIndex, l.scrollBar.usable], [-1, false]);
        const panel = createControl(form, 'p', 250, 0, 220, 130, { enabled: false });
        l.enabled = true;
        panel.add(l);
        l.focus();
        press('End');
        assert.equal(l.selectedIndex, -1);
        drawn();
    });
});
