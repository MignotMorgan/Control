/** The drop-down list (ControlDropDown) and the window that opens over everything (ControlPopup). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryDropDown } from '../Controls/controldropdown.js';
import { FactoryPopup } from '../Controls/controlpopup.js';
import { PaintRecorder, createForm, createControl, ids, inside } from './helpers.js';

class FactoryPopupRecorder extends FactoryPopup {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), borders of 10. The drop-down list is at (110, 60 + y) in the page, 150 × 30.
// Its list opens just below: rows of 24, inside a border of 1 (the window) and of 2 (the list).
let form, dispatcher, drop, other, log;
function scene(y = 0, flags = {}){
    form = createForm();
    dispatcher = new Dispatcher();
    drop = Object.assign(new FactoryDropDown().create(0, y, 150), { id: 'drop', items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] }, flags);
    drop.createPopup = () => Object.assign(new FactoryPopupRecorder().create(), { id: 'popup' });
    form.add(drop);
    other = createControl(form, 'other', 300, 0, 100, 100);
    other.calls = 0;
    other.mouse.leftDown = () => other.calls++;
    log = [];
    drop.onChange = () => log.push(drop.selectedIndex);
    dispatcher.frame();
}
const keys = (key, alt = false) => ({ key, keyCode: 0, shift: false, ctrl: false, alt, meta: false, capslock: null, repeat: false });
const press = (...list) => list.map(key => dispatcher.keyDown(keys(key)));
function click(x, y){ dispatcher.pointerDown('left', x, y); dispatcher.pointerUp('left', x, y); }
const row = index => [150, 90 + 3 + 24 * index + 12];
const place = control => [control.inside.x, control.inside.y, control.size.width, control.size.height];

describe('ControlDropDown: choosing', () => {
    it('selectedIndex and selectedItem; writing the index does not call onChange, select does', () => {
        scene();
        assert.deepEqual([drop.selectedIndex, drop.selectedItem, drop.opened, drop.list], [-1, null, false, null]);
        drop.selectedIndex = 2;
        assert.deepEqual([drop.selectedItem, log], ['c', []]);
        drop.select(4);
        drop.select(4);
        drop.select(99);
        assert.deepEqual([drop.selectedIndex, log], [4, [4]]);
        for(const bad of [-1, 10, 1.5, null]){ drop.selectedIndex = bad; assert.equal(drop.selectedIndex, -1); }
        drop.selectedIndex = 9;
        drop.items = ['x'];
        assert.equal(drop.selectedIndex, -1, 'the items changed: the index no longer fits');
    });
    it('a press opens its list just below it, with the chosen row and the focus', () => {
        scene();
        drop.selectedIndex = 1;
        dispatcher.pointerDown('left', 150, 75);
        const popup = Core.popup;
        assert.deepEqual([drop.opened, ids(Core.controls), place(popup)], [true, ['form', 'popup'], [110, 90, 150, 8 * 24 + 4 + 2]]);
        assert.deepEqual([drop.list.items, drop.list.selectedIndex, Core.focus], [drop.items, 1, drop.list]);
        assert.deepEqual([drop.list.size.width, drop.list.size.height, drop.list.scrollBar.visible], [148, 196, true], 'in place at once; ten items for eight rows');
        dispatcher.pointerUp('left', 150, 75);
        assert.equal(drop.opened, true);
    });
    it('a click on a row chooses it, closes the list and gives the focus back', () => {
        scene();
        click(150, 75);
        click(...row(2));
        assert.deepEqual([drop.selectedIndex, log, drop.opened, Core.focus, ids(Core.controls)], [2, [2], false, drop, ['form']]);
        click(150, 75);
        click(...row(2));
        assert.deepEqual(log, [2], 'the same row again: no change');
    });
    it('a press elsewhere closes the list and goes no further; a press on the control closes it too', () => {
        scene();
        click(150, 75);
        click(450, 100);
        assert.deepEqual([drop.opened, other.calls, log], [false, 0, []]);
        click(150, 75);
        click(150, 75);
        assert.equal(drop.opened, false);
        click(150, 75);
        assert.equal(drop.opened, true);
        dispatcher.blur();
        assert.equal(drop.opened, false);
    });
    it('the keyboard, closed: the arrows, Home and End choose; Enter, Space and Alt+Down open', () => {
        scene();
        drop.focus();
        assert.deepEqual(press('ArrowDown', 'ArrowDown', 'ArrowUp', 'End', 'ArrowDown', 'Home', 'ArrowUp', 'x'), [true, true, true, true, true, true, true, false]);
        assert.deepEqual([log, drop.opened], [[0, 1, 0, 9, 0], false]);
        for(const open of [() => press('Enter'), () => press(' '), () => dispatcher.keyDown(keys('ArrowDown', true))]){
            open();
            assert.equal(drop.opened, true);
            drop.close();
            assert.equal(Core.focus, drop);
        }
    });
    it('the keyboard, open: the arrows move in the list, Enter or Space choose, Escape closes without choosing', () => {
        scene();
        drop.focus();
        press('Enter', 'ArrowDown', 'ArrowDown');
        assert.deepEqual([drop.list.selectedIndex, drop.selectedIndex, log], [1, -1, []]);
        press('Enter');
        assert.deepEqual([drop.selectedIndex, log, drop.opened, Core.focus], [1, [1], false, drop]);
        press(' ', 'End', 'Escape');
        assert.deepEqual([drop.selectedIndex, log, drop.opened, Core.focus], [1, [1], false, drop]);
        press(' ', 'ArrowDown', ' ');
        assert.deepEqual(log, [1, 2]);
    });
    it('listeners hear change too', () => {
        scene();
        const heard = [];
        drop.events.on('change', control => heard.push(control.selectedItem));
        click(150, 75);
        click(...row(3));
        assert.deepEqual(heard, ['d']);
    });
});

describe('ControlDropDown: its list', () => {
    it('shows no more rows than its items, nor than maxRows', () => {
        scene(0, { items: ['a', 'b'] });
        drop.open();
        assert.equal(Core.popup.size.height, 2 * 24 + 6);
        drop.close();
        drop.items = ['a', 'b', 'c', 'd', 'e'];
        drop.maxRows = 3;
        drop.open();
        assert.equal(Core.popup.size.height, 3 * 24 + 6);
    });
    it('opens above when there is not enough room below, and stays in the area', () => {
        scene(300);
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 500 });
        drop.open();
        assert.deepEqual(place(Core.popup), [110, 360 - 198, 150, 198]);
        drop.close();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 420 });
        drop.maxRows = 20;
        drop.open();
        assert.deepEqual(place(Core.popup), [110, 360 - 246, 150, 246], 'ten rows: still above');
        drop.close();
        Core.area = () => ({ x: 0, y: 200, width: 800, height: 220 });
        drop.open();
        assert.deepEqual(place(Core.popup), [110, 200, 150, 246], 'no room on either side: from the top of the area');
        delete Core.area;
    });
    it('empty, disabled or out of a window, it does not open', () => {
        scene(0, { items: [] });
        drop.open();
        click(150, 75);
        assert.deepEqual([drop.opened, Core.popup], [false, null]);
        scene(0, { enabled: false });
        drop.open();
        assert.equal(drop.opened, false);
        const alone = new FactoryDropDown().create(0, 0, 100);
        alone.items = ['a'];
        alone.open();
        assert.equal(alone.opened, false);
    });
    it('itemText serves the control and its list; the items may be objects', () => {
        scene(0, { items: [{ name: 'One' }, { name: 'Two' }] });
        drop.itemText = item => item.name;
        drop.selectedIndex = 1;
        form.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual(form.paint.named('drawText').map(call => call[2]), ['Two']);
        drop.open();
        dispatcher.frame();
        assert.deepEqual(Core.popup.paint.named('drawText').map(call => call[2]), ['One', 'Two']);
    });
    it('destroyed, it destroys the window of its list', () => {
        scene();
        drop.open();
        const popup = Core.popup;
        drop.dispose();
        assert.deepEqual([popup.paint.named('dispose').length, Core.popup, ids(Core.controls)], [1, null, ['form']]);
    });
});

describe('ControlPopup', () => {
    it('is created closed; show places it in the area; only one is open at a time; closed, onHide is told', () => {
        form = createForm();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        const first = Object.assign(new FactoryPopupRecorder().create(), { id: 'first' });
        const second = Object.assign(new FactoryPopupRecorder().create(), { id: 'second' });
        const hidden = [];
        first.onHide = () => hidden.push('first');
        second.events.on('hide', control => hidden.push(control.id));
        assert.deepEqual([ids(Core.controls), first.shown], [['form'], false]);
        first.show(750, 590, 100, 50);
        assert.deepEqual([place(first), first.shown, Core.popup], [[700, 550, 100, 50], true, first]);
        second.show(10, 10, 50, 50);
        assert.deepEqual([first.shown, second.shown, ids(Core.controls), hidden], [false, true, ['form', 'second'], ['first']]);
        second.close();
        assert.deepEqual([Core.popup, hidden], [null, ['first', 'second']]);
        delete Core.area;
    });
});
