/** The listeners of a control (events.js): several functions for one event, beside the method of the control. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Events } from '../events.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryTree } from '../Controls/controltree.js';
import { FactoryTable } from '../Controls/controltable.js';
import { FactorySplitter } from '../Controls/controlsplitter.js';
import { FactoryMenu } from '../Controls/controlmenu.js';
import { PaintRecorder, createForm, createControl } from './helpers.js';

class FactoryMenuRecorder extends FactoryMenu {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), borders of 10: a control placed at (x, y) is at (110 + x, 60 + y) in the page.
let form, dispatcher, button, log;
function scene(){
    form = createForm();
    dispatcher = new Dispatcher();
    button = Object.assign(new FactoryButton().create(0, 0, 100, 30), { id: 'button' });
    form.add(button);
    log = [];
}
function click(x, y){ dispatcher.pointerDown('left', x, y); dispatcher.pointerUp('left', x, y); }
const note = text => (control, ...values) => log.push([text, control.id, ...values]);

describe('Events: listening', () => {
    it('several listeners hear the same event, after the method of the control, in the order they were added', () => {
        scene();
        button.onClick = () => log.push(['method']);
        button.events.on('click', note('first'));
        button.events.on('click', note('second'));
        click(150, 70);
        assert.deepEqual(log, [['method'], ['first', 'button'], ['second', 'button']]);
    });
    it('on returns what removes the listener; off does it too, and tells whether it was there', () => {
        scene();
        const first = note('first'), second = note('second');
        const stop = button.events.on('click', first);
        button.events.on('click', second);
        assert.equal(button.events.count('click'), 2);
        stop();
        stop();
        click(150, 70);
        assert.deepEqual(log.splice(0), [['second', 'button']]);
        assert.deepEqual([button.events.off('click', second), button.events.off('click', second), button.events.count('click')], [true, false, 0]);
        click(150, 70);
        assert.deepEqual(log, []);
    });
    it('the same listener added twice is called once; clear removes those of one event, or all', () => {
        scene();
        const listener = note('once');
        button.events.on('click', listener);
        button.events.on('click', listener);
        button.events.on('move', listener);
        click(150, 70);
        assert.deepEqual(log.splice(0), [['once', 'button']]);
        button.events.clear('click');
        assert.deepEqual([button.events.count('click'), button.events.count('move')], [0, 1]);
        button.events.clear();
        assert.equal(button.events.count('move'), 0);
    });
    it('a listener added or removed during a call does not change that call', () => {
        scene();
        const late = note('late');
        const second = note('second');
        button.events.on('click', () => { log.push(['first']); button.events.off('click', second); button.events.on('click', late); });
        button.events.on('click', second);
        click(150, 70);
        assert.deepEqual(log.splice(0), [['first'], ['second', 'button']]);
        click(150, 70);
        assert.deepEqual(log, [['first'], ['late', 'button']]);
    });
    it('an unknown name is refused everywhere; a listener must be a function', () => {
        scene();
        assert.throws(() => button.events.on('clik', () => {}), /unknown event "clik"/);
        assert.throws(() => button.events.off('clik', () => {}), /unknown event/);
        assert.throws(() => button.events.count('clik'), /unknown event/);
        assert.throws(() => button.events.emit('clik'), /unknown event/);
        assert.throws(() => button.notify('clik'), /unknown event/);
        assert.throws(() => button.events.on('click', 'text'), /must be a function/);
        assert.equal(button.events.control, button);
    });
    it('every listener is called even if the method or one of them throws; the first error is thrown again', () => {
        scene();
        button.events.on('click', () => { log.push('first'); throw new Error('one'); });
        button.events.on('click', () => { log.push('second'); throw new Error('two'); });
        assert.throws(() => button.notify('click'), /one/);
        assert.deepEqual(log.splice(0), ['first', 'second']);
        button.onClick = () => { throw new Error('method'); };
        assert.throws(() => button.notify('click'), /method/);
        assert.deepEqual(log, ['first', 'second']);
    });
    it('notify returns what the method returned, with or without listeners', () => {
        scene();
        button.onClick = (...values) => values.length;
        assert.equal(button.notify('click', 1, 2), 2);
        button.events.on('click', note('heard'));
        assert.equal(button.notify('click', 1, 2), 2);
        assert.deepEqual(log, [['heard', 'button', 1, 2]]);
    });
    it('an event of your own: registered once, then told with notify', () => {
        scene();
        assert.equal(Events.has('launch'), false);
        Events.register('launch');
        Events.register('launch');
        assert.deepEqual([Events.has('launch'), Events.names.filter(name => name === 'launch').length, Events.method('launch')], [true, 1, 'onLaunch']);
        button.onLaunch = speed => log.push(['method', speed]);
        button.events.on('launch', note('heard'));
        button.notify('launch', 3);
        assert.deepEqual(log, [['method', 3], ['heard', 'button', 3]]);
        for(const bad of ['', 'Launch', 'two words', 'on-click', 5, null]) assert.throws(() => Events.register(bad), /is not an event name/);
    });
});

describe('Events: what the controls tell', () => {
    it('a check box: click, then change; a list and a scroll bar: change', () => {
        scene();
        const box = Object.assign(new FactoryCheckBox().create(0, 40, 100, 30), { id: 'box' });
        form.add(box);
        box.events.on('click', note('click'));
        box.events.on('change', control => log.push(['change', control.checked]));
        click(150, 110);
        assert.deepEqual(log.splice(0), [['change', true], ['click', 'box']]);

        const list = Object.assign(new FactoryList().create(0, 80, 100, 100), { id: 'list', items: ['a', 'b'] });
        form.add(list);
        list.events.on('change', control => log.push(['list', control.selectedIndex]));
        list.select(1);
        list.select(1);
        list.selectedIndex = 0;
        assert.deepEqual(log.splice(0), [['list', 1]], 'writing the property tells nothing, as before');

        const bar = Object.assign(new FactoryScrollBar().create(300, 0, 20, 200), { id: 'bar', max: 100, page: 10 });
        form.add(bar);
        bar.events.on('change', control => log.push(['bar', control.value]));
        bar.scrollTo(40);
        bar.scrollTo(40);
        bar.value = 10;
        assert.deepEqual(log, [['bar', 40]]);
    });
    it('a tree: expand, collapse and change, with the node', () => {
        scene();
        const leaf = { text: 'leaf' };
        const root = { text: 'root', children: [leaf] };
        const tree = Object.assign(new FactoryTree().create(0, 40, 200, 200), { id: 'tree', roots: [root] });
        form.add(tree);
        for(const name of ['expand', 'collapse']) tree.events.on(name, (control, node) => log.push([name, control.id, node.text]));
        tree.events.on('change', control => log.push(['change', control.selectedNode.text]));
        tree.expand(root);
        tree.selectedNode = leaf;
        tree.collapse(root);
        assert.deepEqual(log, [['expand', 'tree', 'root'], ['collapse', 'tree', 'root'], ['change', 'root']]);
    });
    it('a table: sort, with the column', () => {
        scene();
        const column = { title: 'Name', key: 'name' };
        const table = Object.assign(new FactoryTable().create(0, 40, 300, 200), { id: 'table', columns: [column] });
        form.add(table);
        table.onSort = sorted => log.push(['method', sorted.title]);
        table.events.on('sort', (control, sorted) => log.push(['heard', control.sortColumn === sorted, control.sortDescending]));
        table.sort(column);
        table.sort(column);
        assert.deepEqual(log, [['method', 'Name'], ['heard', true, false], ['method', 'Name'], ['heard', true, true]]);
    });
    it('a move and a resize by the user, with the place and the size before', () => {
        scene();
        const item = createControl(form, 'item', 20, 50, 200, 150, { canMove: true, canResize: true });
        item.onMove = before => log.push(['method', before]);
        item.events.on('move', (control, before) => log.push(['move', before, control.inside.x, control.inside.y]));
        item.events.on('resize', (control, before) => log.push(['resize', before, control.size.width, control.size.height]));
        dispatcher.pointerMove(200, 180, 0);
        dispatcher.pointerDown('right');
        dispatcher.pointerMove(230, 190, 2);
        dispatcher.pointerUp('right');
        assert.deepEqual(log.splice(0), [['method', { x: 20, y: 50 }], ['move', { x: 20, y: 50 }, 50, 60]]);
        dispatcher.pointerMove(358, 200, 0);
        dispatcher.pointerDown('right');
        dispatcher.pointerMove(388, 200, 2);
        dispatcher.pointerUp('right');
        assert.deepEqual(log, [['resize', { width: 200, height: 150 }, 228, 150]]);
    });
    it('a splitter: resize for the control it resizes, with its size before, then its own change', () => {
        scene();
        form.remove(button);
        const panel = createControl(form, 'panel', 0, 0, 100, 100, { dock: 'left' });
        const splitter = Object.assign(new FactorySplitter().create(), { id: 'splitter', dock: 'left' });
        form.add(splitter);
        dispatcher.frame();
        panel.events.on('resize', (control, before) => log.push(['resize', before, control.size.width]));
        splitter.events.on('change', note('change'));
        dispatcher.pointerDown('left', 212, 200);
        dispatcher.pointerMove(262, 200, 1);
        dispatcher.pointerUp('left', 262, 200);
        assert.deepEqual(log, [['resize', { width: 100, height: 380 }, 150], ['change', 'splitter']]);
    });
    it('a window: closed; a menu: hide, then closed', () => {
        scene();
        form.events.on('closed', note('closed'));
        form.close();
        form.close();
        assert.deepEqual(log.splice(0), [['closed', 'form']]);

        Core.reset();
        const menu = Object.assign(new FactoryMenuRecorder().create(), { id: 'menu', items: [{ text: 'A' }] });
        menu.events.on('hide', control => log.push(['hide', control.shown]));
        menu.events.on('closed', note('closed'));
        menu.show(10, 10);
        menu.close();
        assert.deepEqual(log, [['hide', false], ['closed', 'menu']]);
    });
});

describe('Events: the mouse, the keyboard and the focus of any control', () => {
    // a is at (110, 60) in the page, 100 × 100; b at (310, 60).
    let a, b;
    const ALL = ['mouseEnter', 'mouseLeave', 'mouseMove', 'mouseDown', 'mouseUp', 'mouseClick', 'mouseWheel', 'keyDown', 'keyUp', 'focus', 'blur'];
    function raw(){
        scene();
        form.remove(button);
        a = createControl(form, 'a', 0, 0, 100, 100);
        b = createControl(form, 'b', 200, 0, 100, 100);
        for(const control of [a, b, form]) for(const name of ALL)
            control.events.on(name, (heard, info) => log.push(info === undefined ? [heard.id, name] : [heard.id, name, info]));
    }
    const keys = key => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false });

    it('enter, move and leave follow the mouse, with its place in the control', () => {
        raw();
        dispatcher.pointerMove(150, 100, 0);
        dispatcher.pointerMove(160, 100, 0);
        dispatcher.pointerMove(160, 100, 0);
        dispatcher.pointerMove(350, 100, 0);
        dispatcher.pointerLeave();
        assert.deepEqual(log, [
            ['a', 'mouseEnter'], ['a', 'mouseMove', { x: 40, y: 40 }], ['a', 'mouseMove', { x: 50, y: 40 }],
            ['a', 'mouseLeave'], ['b', 'mouseEnter'], ['b', 'mouseMove', { x: 40, y: 40 }], ['b', 'mouseLeave']
        ]);
    });
    it('a left click: focus, down, up, click, after the work of the control itself', () => {
        raw();
        dispatcher.pointerMove(150, 100, 0);
        log = [];
        for(const name of ['leftDown', 'leftUp', 'click']) a.mouse[name] = () => log.push(['part', name]);
        click(150, 100);
        const at = { x: 40, y: 40 };
        assert.deepEqual(log, [['a', 'focus'], ['part', 'leftDown'], ['a', 'mouseDown', { button: 'left', ...at }],
            ['part', 'leftUp'], ['a', 'mouseUp', { button: 'left', ...at }], ['part', 'click'], ['a', 'mouseClick', { button: 'left', ...at }]]);
    });
    it('released on another control: the release goes there, and there is no click', () => {
        raw();
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(350, 100, 1);
        log = [];
        dispatcher.pointerUp('left', 350, 100);
        assert.deepEqual(log, [['b', 'mouseUp', { button: 'left', x: 40, y: 40 }]]);
    });
    it('the right and the middle buttons; the middle release goes to the control of the press', () => {
        raw();
        dispatcher.pointerMove(150, 100, 0);
        log = [];
        dispatcher.pointerDown('right', 150, 100);
        dispatcher.pointerUp('right', 150, 100);
        dispatcher.pointerDown('middle', 150, 100);
        dispatcher.pointerMove(350, 100, 4);
        dispatcher.pointerUp('middle', 350, 100);
        assert.deepEqual(log.filter(entry => /Down|Up/.test(entry[1])), [
            ['a', 'mouseDown', { button: 'right', x: 40, y: 40 }], ['a', 'mouseUp', { button: 'right', x: 40, y: 40 }],
            ['a', 'mouseDown', { button: 'middle', x: 40, y: 40 }], ['a', 'mouseUp', { button: 'middle', x: 240, y: 40 }]
        ]);
    });
    it('the wheel tells whether the control used it', () => {
        raw();
        dispatcher.pointerMove(150, 100, 0);
        log = [];
        assert.equal(dispatcher.wheel(0, 30), false);
        a.mouse.wheel = () => true;
        assert.equal(dispatcher.wheel(5, 30), true);
        assert.deepEqual(log, [['a', 'mouseWheel', { deltaX: 0, deltaY: 30, used: false, x: 40, y: 40 }], ['a', 'mouseWheel', { deltaX: 5, deltaY: 30, used: true, x: 40, y: 40 }]]);
    });
    it('the keys go to the control that has the focus; changing the given keys changes nothing for the engine', () => {
        raw();
        a.focus();
        log = [];
        const down = keys('x');
        assert.equal(dispatcher.keyDown(down), false);
        dispatcher.keyUp(keys('x'));
        assert.deepEqual(log.map(entry => [entry[0], entry[1], entry[2].key]), [['a', 'keyDown', 'x'], ['a', 'keyUp', 'x']]);
        a.events.on('keyDown', (control, info) => { info.key = 'changed'; });
        dispatcher.keyDown(down);
        assert.equal(down.key, 'x');
        assert.deepEqual(Object.keys(log[0][2]), ['key', 'keyCode', 'shift', 'ctrl', 'alt', 'meta', 'capslock', 'repeat']);
    });
    it('focus and blur: from one control to another, to none, and never twice', () => {
        raw();
        a.focus();
        a.focus();
        b.focus();
        Core.focus = null;
        Core.focus = null;
        assert.deepEqual(log, [['a', 'focus'], ['a', 'blur'], ['b', 'focus'], ['b', 'blur']]);
        log = [];
        a.focus();
        a.dispose();
        assert.deepEqual(log, [['a', 'focus'], ['a', 'blur']], 'a control that is removed loses the focus');
    });
    it('a listener of blur that gives the focus elsewhere wins', () => {
        raw();
        a.focus();
        a.events.on('blur', () => form.focus());
        log = [];
        b.focus();
        assert.deepEqual([log, Core.focus], [[['a', 'blur'], ['form', 'focus']], form]);
    });
    it('a control removed by its own click tells nothing more; a hovered control that is removed tells mouseLeave', () => {
        raw();
        dispatcher.pointerMove(150, 100, 0);
        a.mouse.leftUp = () => a.dispose();
        log = [];
        click(150, 100);
        assert.deepEqual(log.map(entry => entry[1]), ['focus', 'mouseDown', 'blur', 'mouseLeave']);
    });
    it('nothing is prepared when nothing hears: hears tells it', () => {
        scene();
        assert.deepEqual([button.hears('mouseMove'), button.hears('click'), form.hears('closing')], [false, true, true]);
        button.events.on('mouseMove', () => {});
        button.onKeyDown = () => {};
        assert.deepEqual([button.hears('mouseMove'), button.hears('keyDown')], [true, true]);
        assert.throws(() => button.hears('nothing'), /unknown event/);
    });
    it('a method of the control hears these events too', () => {
        raw();
        a.onMouseDown = info => log.push(['method', info.button]);
        dispatcher.pointerMove(150, 100, 0);
        log = [];
        dispatcher.pointerDown('right', 150, 100);
        assert.deepEqual(log.slice(1).map(entry => entry.slice(0, 2)), [['method', 'right'], ['a', 'mouseDown']]);
    });
});

describe('Events: closing, the event that can refuse', () => {
    it('a listener refuses with event.cancel = true; all are asked; closed is not told', () => {
        scene();
        let refuse = true;
        form.events.on('closing', (control, event) => { log.push(['first', event.cancel]); event.cancel = refuse; });
        form.events.on('closing', (control, event) => log.push(['second', event.cancel]));
        form.events.on('closed', note('closed'));
        assert.equal(form.close(), false);
        assert.deepEqual([log.splice(0), Core.controls.includes(form)], [[['first', false], ['second', true]], true]);
        refuse = false;
        assert.equal(form.close(), true);
        assert.deepEqual(log, [['first', false], ['second', false], ['closed', 'form']]);
    });
    it('the method still refuses by returning false, and receives the same event', () => {
        scene();
        form.onClosing = event => { log.push(['method', event.cancel]); return false; };
        form.events.on('closing', (control, event) => log.push(['heard', event.cancel]));
        assert.equal(form.close(), false);
        assert.deepEqual(log.splice(0), [['method', false], ['heard', false]]);
        form.onClosing = event => { event.cancel = true; };
        assert.equal(form.close(), false, 'or through the event');
        form.onClosing = () => {};
        assert.equal(form.close(), true);
    });
    it('dispose does not ask; a listener that throws leaves the window open', () => {
        scene();
        form.events.on('closing', () => { log.push('asked'); throw new Error('broken'); });
        assert.throws(() => form.close(), /broken/);
        assert.equal(Core.controls.includes(form), true);
        log = [];
        form.dispose();
        assert.deepEqual([log, Core.controls.includes(form)], [[], false]);
    });
});
