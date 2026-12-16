/** The basic controls: the label, the button, the check box; and the click and the keys they use. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { createForm, createControl } from './helpers.js';
import { wrapLines } from '../draw.js';

// The window is at (100, 50), edges of 10: a control placed at (x, y) is at (110 + x, 60 + y) in the page.
let form, dispatcher;
function scene(){
    form = createForm();
    dispatcher = new Dispatcher();
}
/** Adds a control from this factory, at (20, 20), 100 × 30; it is under (140, 90) in the page. */
function put(factory, flags = {}, x = 20, y = 20){
    const control = Object.assign(factory.create(x, y, 100, 30), flags);
    form.add(control);
    return control;
}
const ON = [140, 90];
const OFF = [400, 300];
const keys = (key, ...mods) => ({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta'), capslock: null, repeat: mods.includes('repeat') });
function click(at = ON){ dispatcher.pointerDown('left', ...at); dispatcher.pointerUp('left', ...at); }
/** The drawing orders of a frame. */
function drawn(){
    form.paint.calls = [];
    dispatcher.frame();
    return form.paint;
}

describe('Mouse.click: pressing and releasing on the same control', () => {
    /** Records the calls of the control placed under ON. */
    function spied(flags = {}){
        scene();
        const control = createControl(form, 'c', 20, 20, 100, 30, flags);
        const calls = [];
        for(const name of ['leftDown', 'leftUp', 'click']) control.mouse[name] = () => calls.push(name);
        return { control, calls };
    }
    it('a click comes after leftDown and leftUp', () => {
        const { calls } = spied();
        click();
        assert.deepEqual(calls, ['leftDown', 'leftUp', 'click']);
        assert.equal(Core.mouse.leftControl, null);
    });
    it('pressing on it and releasing elsewhere, or the opposite, is not a click', () => {
        const { calls } = spied();
        dispatcher.pointerDown('left', ...ON); dispatcher.pointerUp('left', ...OFF);
        dispatcher.pointerDown('left', ...OFF); dispatcher.pointerUp('left', ...ON);
        assert.deepEqual(calls, ['leftDown', 'leftUp']);
    });
    it('a long press, an interrupted gesture, a lost release or the loss of the focus are not clicks', () => {
        for(const end of [() => { dispatcher.longPress(); dispatcher.pointerUp('right', ...ON); }, () => dispatcher.pointerCancel(),
            () => dispatcher.pointerMove(...ON, 0), () => dispatcher.blur()]){
            const { calls } = spied();
            dispatcher.pointerDown('left', ...ON);
            end();
            assert.deepEqual(calls, ['leftDown', 'leftUp']);
            assert.equal(Core.mouse.leftControl, null);
        }
    });
    it('another button is not a click', () => {
        const { calls } = spied();
        for(const button of ['right', 'middle']){ dispatcher.pointerDown(button, ...ON); dispatcher.pointerUp(button, ...ON); }
        assert.deepEqual(calls, []);
    });
    it('a control that can be dragged receives the click if it has not moved, not if it was dragged', () => {
        const { calls } = spied({ canDrag: true, canMove: true });
        click();
        assert.deepEqual(calls, ['leftDown', 'leftUp', 'click']);
        calls.length = 0;
        dispatcher.pointerDown('left', ...ON);
        dispatcher.pointerMove(200, 150, 1);
        dispatcher.pointerUp('left', 200, 150);
        assert.deepEqual(calls, []);
    });
    it('a control removed or destroyed before the release does not receive the click', () => {
        for(const gone of [control => form.remove(control), control => control.dispose()]){
            const { control, calls } = spied();
            dispatcher.pointerDown('left', ...ON);
            gone(control);
            dispatcher.pointerUp('left', ...ON);
            assert.deepEqual(calls, ['leftDown']);
        }
        const { control, calls } = spied();
        control.mouse.leftUp = () => control.dispose();
        click();
        assert.deepEqual(calls, ['leftDown'], 'destroyed by its own leftUp');
    });
});

describe('usable: a disabled control, or one inside a disabled control', () => {
    it('usable follows enabled, up to the window', () => {
        scene();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        assert.deepEqual([form.usable, a.usable, b.usable], [true, true, true]);
        a.enabled = false;
        assert.deepEqual([form.usable, a.usable, b.usable], [true, false, false]);
        a.enabled = true; b.enabled = false;
        assert.deepEqual([a.usable, b.usable], [true, false]);
        form.enabled = false;
        assert.deepEqual([form.usable, a.usable], [true, true], 'a window ignores enabled');
    });
    it('it no longer receives the keys, even if it still has the focus', () => {
        scene();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const seen = [];
        a.keyboard.keyDown = () => seen.push('down');
        a.keyboard.keyUp = () => seen.push('up');
        a.focus();
        dispatcher.keyDown(keys('x')); dispatcher.keyUp(keys('x'));
        a.enabled = false;
        dispatcher.keyDown(keys('x')); dispatcher.keyUp(keys('x'));
        assert.deepEqual(seen, ['down', 'up']);
    });
});

describe('ControlLabel', () => {
    it('writes its text, aligned and cut to its rectangle, without a background', () => {
        scene();
        const label = put(new FactoryLabel(), { text: 'abc' });
        const paint = () => { const p = drawn(); return { x: p.named('drawText')[0][0], clip: p.named('clip')[0] }; };
        // The control is at (30, 30) in the window; "abc" measures 24.
        assert.deepEqual(paint(), { x: 30, clip: [30, 30, 100, 30] });
        label.align = 'center';
        assert.equal(paint().x, 68);
        label.align = 'right';
        assert.equal(paint().x, 106);
        const fills = drawn().named('fillRectangle').filter(([x, y]) => x === 30 && y === 30);
        assert.deepEqual(fills, []);
        label.text = '';
        assert.deepEqual(drawn().named('drawText'), []);
        label.text = 12;
        assert.equal(drawn().named('drawText')[0][2], '12');
    });
    it('keeps the line breaks, and centres the whole vertically', () => {
        scene();
        put(new FactoryLabel(), { text: 'a\nb' });
        const [a, b] = drawn().named('drawText');
        assert.deepEqual([a[2], b[2], b[1] - a[1]], ['a', 'b', 19]);
    });
    it('wrapLines cuts a text between its words to fit a width; its line breaks stay; a wider word is alone, whole', () => {
        const measure = text => text.length * 8;
        assert.deepEqual(wrapLines('one two three', 72, measure), ['one two', 'three']);
        assert.deepEqual(wrapLines('one two three', 104, measure), ['one two three']);
        assert.deepEqual(wrapLines('a b\nc\n', 1000, measure), ['a b', 'c', '']);
        assert.deepEqual(wrapLines('tiny enormousword x', 40, measure), ['tiny', 'enormousword', 'x']);
        assert.deepEqual(wrapLines('', 40, measure), ['']);
    });
    it('with wrap, goes to the next line between the words; too high, its first lines are shown', () => {
        scene();
        const label = put(new FactoryLabel(), { text: 'one two three four' });
        const texts = () => drawn().named('drawText').map(([x, y, text]) => [x, y, text]);
        // Without wrap: one line, cut by the rectangle.
        assert.deepEqual(texts(), [[30, 51, 'one two three four']]);
        label.wrap = true;
        // 'one two three' measures 104, more than 100: two lines, higher than 30, from the top.
        assert.deepEqual(texts(), [[30, 45, 'one two'], [30, 64, 'three four']]);
        // Room enough: centred, as without wrap.
        label.resize.to(100, 60);
        assert.deepEqual(texts(), [[30, 56, 'one two'], [30, 75, 'three four']]);
        // Written and read back with its state; a button and a check box have it too.
        assert.equal(label.writeState().wrap, true);
        const other = put(new FactoryLabel(), {}, 20, 100);
        other.readState({ wrap: true });
        assert.equal(other.wrap, true);
        assert.deepEqual([new FactoryButton().create(0, 0, 10).writeState().wrap, new FactoryCheckBox().create(0, 0, 10).writeState().wrap], [false, false]);
    });
    it('a check box wraps its text beside its box', () => {
        scene();
        const box = put(new FactoryCheckBox(), { text: 'one two three', wrap: true });
        assert.deepEqual(drawn().named('drawText').map(call => call[2]), ['one two', 'three']);
        box.wrap = false;
        assert.deepEqual(drawn().named('drawText').map(call => call[2]), ['one two three']);
    });
    it('does not take the focus: its parent has it', () => {
        scene();
        put(new FactoryLabel(), { text: 'abc' });
        click();
        assert.equal(Core.focus, form);
    });
});

describe('ControlButton', () => {
    function button(flags = {}){
        scene();
        const control = put(new FactoryButton(), { text: 'OK', ...flags });
        control.clicks = 0;
        control.onClick = () => control.clicks++;
        return control;
    }
    it('the click, Space and Enter call onClick; a held key, only once', () => {
        const b = button();
        click();
        assert.deepEqual([b.clicks, Core.focus], [1, b]);
        assert.deepEqual([keys(' '), keys('Enter')].map(k => dispatcher.keyDown(k)), [true, true]);
        assert.equal(b.clicks, 3);
        assert.equal(dispatcher.keyDown(keys(' ', 'repeat')), true, 'the page still must not scroll');
        assert.equal(b.clicks, 3);
    });
    it('the other keys and the shortcuts do not trigger it, and stay with the host', () => {
        const b = button();
        b.focus();
        for(const k of [keys('a'), keys('Escape'), keys(' ', 'ctrl'), keys('Enter', 'alt'), keys('Enter', 'meta')]) assert.equal(dispatcher.keyDown(k), false);
        assert.equal(b.clicks, 0);
    });
    it('hovered and pressed follow the mouse', () => {
        const b = button();
        const state = () => [b.hovered, b.pressed];
        assert.deepEqual(state(), [false, false]);
        dispatcher.pointerMove(...ON, 0);
        assert.deepEqual(state(), [true, false]);
        dispatcher.pointerDown('left', ...ON);
        assert.deepEqual(state(), [true, true]);
        dispatcher.pointerMove(...OFF, 1);
        assert.deepEqual(state(), [false, false]);
        dispatcher.pointerMove(...ON, 1);
        assert.deepEqual(state(), [true, true]);
        dispatcher.pointerUp('left', ...OFF);
        assert.deepEqual(state(), [false, false]);
        dispatcher.pointerDown('left', ...OFF);
        dispatcher.pointerMove(...ON, 1);
        assert.deepEqual(state(), [true, false], 'the press happened elsewhere');
        form.remove(b);
        assert.deepEqual(state(), [false, false]);
    });
    it('disabled, nothing triggers it, and it is faded', () => {
        const b = button();
        b.focus();
        b.enabled = false;
        click();
        b.focus();
        assert.equal(dispatcher.keyDown(keys('Enter')), false);
        b.click();
        assert.equal(b.clicks, 0);
        assert.deepEqual(drawn().named('withAlpha'), [[b.theme.control.disabled.alpha]]);
        const panel = createControl(form, 'p', 200, 20, 120, 50, { enabled: false });
        b.enabled = true;
        panel.add(b);
        assert.deepEqual(drawn().named('withAlpha'), [[b.theme.control.disabled.alpha]], 'inside a disabled control too');
    });
    it('is drawn with the colours of the theme: background, hover, pressed, focus', () => {
        const b = button();
        const theme = b.customTheme().control;
        theme.color = '#abcdef';
        const at = list => list.filter(([x, y, w, h]) => x === 30 && y === 30 && w === 100 && h === 30).map(call => call[4]);
        assert.deepEqual(at(drawn().named('fillRectangle')), ['#abcdef']);
        dispatcher.pointerMove(...ON, 0);
        let paint = drawn();
        assert.deepEqual([at(paint.named('fillRectangle')), paint.named('withAlpha')], [['#abcdef', theme.hover.color], [[theme.hover.alpha]]]);
        assert.deepEqual(paint.named('strokeRectangle').filter(call => call[4] === theme.focus.color), []);
        dispatcher.pointerDown('left', ...ON);
        paint = drawn();
        assert.deepEqual(paint.named('withAlpha'), [[theme.pressed.alpha]]);
        assert.deepEqual(paint.named('strokeRectangle').filter(call => call[4] === theme.focus.color), [[31, 31, 98, 28, theme.focus.color, 2]]);
        theme.rectangle.lineWidth = 0; theme.focus.lineWidth = 0;
        const strokes = drawn().named('strokeRectangle').filter(([x]) => x >= 30 && x < 130);
        assert.deepEqual(strokes, []);
    });
    it('a control that can be moved resizes and shows its handles like the others', () => {
        const b = button({ canResize: true });
        dispatcher.pointerMove(...ON, 0);
        assert.equal(drawn().named('fillRectangle').filter(call => call[4] === '#ffffff' && call[2] === 8).length, 8);
        assert.equal(b.canResize, true);
    });
});

describe('ControlCheckBox', () => {
    it('click, Space and click() check and uncheck it, and call onChange; writing checked does not call it', () => {
        scene();
        const box = put(new FactoryCheckBox(), { text: 'Son' });
        const seen = [];
        box.onChange = () => seen.push(box.checked);
        click();
        dispatcher.keyDown(keys(' '));
        box.click();
        assert.deepEqual(seen, [true, false, true]);
        box.checked = false;
        assert.equal(seen.length, 3);
        box.enabled = false;
        click(); box.click();
        assert.deepEqual([box.checked, seen.length], [false, 3]);
    });
    it('the tick is only drawn when checked; the text is on the right of the box', () => {
        scene();
        const box = put(new FactoryCheckBox(), { text: 'Son' });
        let paint = drawn();
        assert.deepEqual(paint.named('drawLine'), []);
        assert.equal(paint.named('drawText')[0][0], 34 + 16 + 8);
        box.checked = true;
        paint = drawn();
        assert.equal(paint.named('drawLine').length, 2);
        assert.ok(paint.named('fillRectangle').some(call => call[2] === 16 && call[4] === box.theme.control.accent));
    });
});
