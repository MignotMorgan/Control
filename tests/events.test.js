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
