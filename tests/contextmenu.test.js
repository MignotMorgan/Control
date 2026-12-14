/** The two modes of a desktop (desktop.editing) and the menu of the right click (control.contextMenu). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Events } from '../events.js';
import { Actions } from '../actions.js';
import { FactoryMenu } from '../Controls/controlmenu.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { PaintRecorder, createForm, createControl, inside } from './helpers.js';

class FactoryMenuRecorder extends FactoryMenu {
    createPaint(){ return new PaintRecorder(); }
}
class FactoryWindowRecorder extends FactoryWindow {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), 600 × 400, borders of 10. panel is at (20, 20) in it, 300 × 200, borders of 10: its
// corner is at (130, 80) in the page. child is at (30, 30) in panel, 100 × 50: its corner is at (170, 120).
let form, panel, child, other, dispatcher, menu, second;
function scene(editing = false){
    form = createForm();
    delete Core.area;
    Core.editing = editing;
    dispatcher = new Dispatcher();
    panel = createControl(form, 'panel', 20, 20, 300, 200, { canMove: true, canResize: true });
    child = createControl(panel, 'child', 30, 30, 100, 50);
    other = createControl(form, 'other', 400, 20, 100, 100);
    menu = Object.assign(new FactoryMenuRecorder().create(), { id: 'menu', items: [{ text: 'Open' }, { text: 'Delete' }] });
    second = Object.assign(new FactoryMenuRecorder().create(), { id: 'second', items: [{ text: 'Rename' }] });
}
const keys = (key, more = {}) => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false, ...more });
function rightClick(x, y){ dispatcher.pointerDown('right', x, y); dispatcher.pointerUp('right', x, y); }
const at = control => [control.inside.x, control.inside.y];

describe('The two modes of a desktop', () => {
    it('a desktop is edited by default, and reset puts it back', () => {
        scene();
        assert.equal(Core.editing, false);
        Core.reset();
        assert.equal(Core.editing, true);
    });
    it('edited: the right button moves and resizes, and opens no menu', () => {
        scene(true);
        panel.contextMenu = menu;
        dispatcher.pointerDown('right', 250, 200);
        dispatcher.pointerMove(270, 230, 2);
        dispatcher.pointerUp('right', 270, 230);
        assert.deepEqual(inside(panel), [40, 50]);
        rightClick(270, 230);
        assert.deepEqual([menu.shown, Core.popup], [false, null]);
        assert.equal(dispatcher.pointerMove(152, 200, 0), 'ew-resize', 'the left edge of panel, now at (150, 110)');
        assert.deepEqual([dispatcher.keyDown(keys('ContextMenu')), menu.shown], [false, false]);
    });
    it('in use: the right button moves nothing, and the edges are not grabbed', () => {
        scene();
        dispatcher.pointerDown('right', 250, 200);
        assert.equal(Core.transformation.control, null);
        dispatcher.pointerMove(270, 230, 2);
        dispatcher.pointerUp('right', 270, 230);
        assert.deepEqual(inside(panel), [20, 20]);
        assert.equal(dispatcher.pointerMove(132, 200, 0), 'default');
        const edges = Core.transformation;
        assert.deepEqual([edges.left, edges.top, edges.right, edges.bottom], [false, false, false, false]);
        dispatcher.pointerDown('right', 132, 200);
        dispatcher.pointerMove(100, 200, 2);
        dispatcher.pointerUp('right', 100, 200);
        assert.deepEqual([inside(panel), panel.size.width], [[20, 20], 300]);
    });
    it('in use: the controls still receive the right button', () => {
        scene();
        const calls = [];
        child.mouse.rightDown = () => calls.push('rightDown');
        child.mouse.rightUp = () => calls.push('rightUp');
        child.events.on('mouseUp', (control, event) => calls.push(event.button));
        rightClick(180, 130);
        assert.deepEqual([calls, Core.focus], [['rightDown', 'rightUp', 'right'], child]);
    });
    it('in use: a window is still moved by its title bar and resized by its edges, with the left button', () => {
        scene();
        const window = new FactoryWindowRecorder().create(200, 100, 300, 200);
        dispatcher.pointerDown('left', 300, 110);
        dispatcher.pointerMove(320, 140, 1);
        dispatcher.pointerUp('left', 320, 140);
        assert.deepEqual(at(window), [220, 130]);
        assert.equal(dispatcher.pointerMove(220, 200, 0), 'ew-resize');
        dispatcher.pointerDown('left', 220, 200);
        dispatcher.pointerMove(200, 200, 1);
        dispatcher.pointerUp('left', 200, 200);
        assert.deepEqual([at(window), window.size.width], [[200, 130], 320]);
        // The right button does neither.
        dispatcher.pointerDown('right', 300, 140);
        dispatcher.pointerMove(350, 190, 2);
        dispatcher.pointerUp('right', 350, 190);
        assert.deepEqual(at(window), [200, 130]);
    });
    it('in use: a long press moves a window by its title bar, and asks for no menu', () => {
        scene();
        const window = new FactoryWindowRecorder().create(200, 100, 300, 200);
        window.contextMenu = menu;
        // Further than 20 from the top edge, which a long press would grab.
        dispatcher.pointerDown('left', 300, 125);
        assert.equal(dispatcher.longPress(), true);
        dispatcher.pointerMove(330, 165, 2);
        dispatcher.pointerUp('right', 330, 165);
        assert.deepEqual([at(window), menu.shown], [[230, 140], false]);
    });
    it('in use: a long press elsewhere opens the menu when the finger is lifted', () => {
        scene();
        panel.contextMenu = menu;
        dispatcher.pointerDown('left', 180, 130);
        assert.equal(dispatcher.longPress(), true);
        assert.equal(Core.transformation.control, null);
        dispatcher.pointerUp('right', 180, 130);
        assert.deepEqual([menu.shown, at(menu), inside(panel)], [true, [180, 130], [20, 20]]);
    });
});

describe('The menu of the right click', () => {
    it('opens at the mouse, with the focus; the menu of a control serves what it contains', () => {
        scene();
        panel.contextMenu = menu;
        rightClick(180, 130);
        assert.deepEqual([menu.shown, Core.popup, Core.focus, at(menu)], [true, menu, menu, [180, 130]]);
        menu.close();
        assert.equal(Core.focus, child, 'the focus goes back to the control of the click');
        rightClick(135, 85);
        assert.deepEqual([menu.shown, at(menu)], [true, [135, 85]], 'on panel itself');
    });
    it('the actions of its items are called with the control that has the menu', () => {
        scene();
        const told = [];
        Actions.clear();
        Actions.register('open', (control, value, item) => told.push([control.id, item.text]));
        menu.items = [{ text: 'Open', action: 'open' }];
        panel.contextMenu = menu;
        rightClick(180, 130);
        assert.equal(menu.owner, panel);
        menu.choose(0);
        other.contextMenu = menu;
        rightClick(520, 100);
        menu.choose(0);
        assert.deepEqual(told, [['panel', 'Open'], ['other', 'Open']]);
    });
    it('the nearest menu wins, and a control without any opens nothing', () => {
        scene();
        panel.contextMenu = menu;
        child.contextMenu = second;
        rightClick(180, 130);
        assert.deepEqual([menu.shown, second.shown], [false, true]);
        second.close();
        form.contextMenu = menu;
        rightClick(520, 100);
        assert.deepEqual([menu.shown, second.shown], [true, false], 'other has none: the one of the window');
        menu.close();
        form.contextMenu = null;
        rightClick(520, 100);
        assert.equal(Core.popup, null);
    });
    it('pressed on a control and released on another: no menu', () => {
        scene();
        form.contextMenu = menu;
        dispatcher.pointerDown('right', 180, 130);
        dispatcher.pointerUp('right', 520, 100);
        assert.equal(menu.shown, false);
        dispatcher.pointerUp('right', 520, 100);
        assert.equal(menu.shown, false, 'a release without a press');
    });
    it('a right press outside an open menu closes it, and its release opens none', () => {
        scene();
        panel.contextMenu = menu;
        rightClick(180, 130);
        rightClick(200, 250);
        assert.equal(Core.popup, null);
        rightClick(200, 250);
        assert.deepEqual([menu.shown, at(menu)], [true, [200, 250]]);
    });
    it('contextMenu is told to the control that has the menu, with the control under the mouse and the place', () => {
        scene();
        panel.contextMenu = menu;
        const told = [];
        panel.onContextMenu = event => told.push(['method', event.menu, event.target, event.x, event.y, event.keyboard, event.cancel]);
        panel.events.on('contextMenu', (control, event) => told.push(['listener', control, event.target]));
        child.events.on('mouseUp', () => told.push(['mouseUp']));
        rightClick(180, 130);
        // (180, 130) is at (50, 50) from the corner of panel.
        assert.deepEqual(told, [['mouseUp'], ['method', menu, child, 50, 50, false, false], ['listener', panel, child]]);
        assert.equal(Events.has('contextMenu'), true);
    });
    it('a listener fills the menu, replaces it, moves it or refuses it', () => {
        scene();
        panel.contextMenu = menu;
        let stop = panel.events.on('contextMenu', (control, event) => { event.menu.items = [{ text: event.target.id }]; });
        rightClick(180, 130);
        assert.deepEqual(menu.items, [{ text: 'child' }]);
        menu.close(); stop();
        stop = panel.events.on('contextMenu', (control, event) => { event.menu = second; event.x = 0; event.y = 200; });
        rightClick(180, 130);
        assert.deepEqual([menu.shown, second.shown, at(second)], [false, true, [130, 280]]);
        second.close(); stop();
        stop = panel.events.on('contextMenu', (control, event) => { event.cancel = true; });
        rightClick(180, 130);
        assert.equal(Core.popup, null);
    });
    it('a control that hears contextMenu needs no menu of its own', () => {
        scene();
        form.contextMenu = menu;
        child.events.on('contextMenu', (control, event) => { if(event.menu === null) event.menu = second; });
        rightClick(180, 130);
        assert.deepEqual([menu.shown, second.shown], [false, true]);
        second.close();
        child.events.clear('contextMenu');
        child.events.on('contextMenu', () => {});
        rightClick(180, 130);
        assert.equal(Core.popup, null, 'it answers for its menu, and gives none');
    });
    it('a listener that removes the control: no menu', () => {
        scene();
        panel.contextMenu = menu;
        panel.events.on('contextMenu', control => control.dispose());
        rightClick(180, 130);
        assert.equal(menu.shown, false);
    });
});

describe('The menu of the right click, with the keyboard', () => {
    it('the Menu key and Shift+F10 open the menu of the control that has the focus, near its corner', () => {
        scene();
        panel.contextMenu = menu;
        const told = [];
        panel.events.on('contextMenu', (control, event) => told.push([event.target, event.x, event.y, event.keyboard]));
        child.focus();
        assert.equal(dispatcher.acceptsKey(keys('ContextMenu')), true);
        assert.equal(dispatcher.keyDown(keys('ContextMenu')), true);
        // 16 from the corner of child, which is at (40, 40) from the corner of panel.
        assert.deepEqual([menu.shown, at(menu), told], [true, [186, 136], [[child, 56, 56, true]]]);
        menu.close();
        assert.equal(dispatcher.keyDown(keys('F10', { shift: true })), true);
        assert.equal(menu.shown, true);
        menu.close();
        assert.deepEqual([dispatcher.keyDown(keys('F10')), dispatcher.keyDown(keys('ContextMenu', { ctrl: true })), menu.shown], [false, false, false]);
    });
    it('nothing without a menu, without the focus, or when the control uses the key itself', () => {
        scene();
        assert.deepEqual([dispatcher.acceptsKey(keys('ContextMenu')), dispatcher.keyDown(keys('ContextMenu'))], [false, false]);
        other.focus();
        assert.equal(dispatcher.keyDown(keys('ContextMenu')), false);
        other.contextMenu = menu;
        const got = [];
        other.keyboard.accepts = () => true;
        other.keyboard.keyDown = () => got.push(Core.modifiers.key);
        assert.deepEqual([dispatcher.keyDown(keys('ContextMenu')), menu.shown, got], [true, false, ['ContextMenu']]);
    });
    it('a small control: the menu opens at its middle', () => {
        scene();
        const small = createControl(form, 'small', 400, 200, 20, 10, { contextMenu: menu });
        small.focus();
        dispatcher.keyDown(keys('ContextMenu'));
        assert.deepEqual(at(menu), [110 + 400 + 10, 60 + 200 + 5]);
    });
});
