/** The control selected to be designed (desktop.selection), in a control whose selecting is true. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Events } from '../events.js';
import { Controls } from '../serialize.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { nudge } from '../transformation.js';
import { PaintRecorder, createForm, createControl, inside } from './helpers.js';

class FactoryWindowRecorder extends FactoryWindow {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), 600 × 400, borders of 10. panel is at (20, 20) in it, 300 × 200, borders of 10: its
// corner is at (130, 80) in the page. child is at (30, 30) in panel, 100 × 50: its corner is at (170, 120).
// other is beside panel, at (400, 20) in the window: its corner is at (510, 80).
let form, panel, child, other, dispatcher, calls;
function scene(editing = true){
    form = createForm();
    delete Core.area;
    Core.editing = editing;
    dispatcher = new Dispatcher();
    panel = createControl(form, 'panel', 20, 20, 300, 200);
    child = createControl(panel, 'child', 30, 30, 100, 50, { canMove: true, canResize: true });
    other = createControl(form, 'other', 400, 20, 100, 100);
    panel.selecting = true;
    calls = [];
    for(const control of [panel, child, other]){
        control.mouse.leftDown = () => calls.push(control.id + ' down');
        control.mouse.leftUp = () => calls.push(control.id + ' up');
        control.events.on('select', () => calls.push(control.id + ' select'));
        control.events.on('deselect', () => calls.push(control.id + ' deselect'));
    }
}
const keys = (key, more = {}) => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false, ...more });
function click(x, y){ dispatcher.pointerDown('left', x, y); dispatcher.pointerUp('left', x, y); }
const CHILD = [200, 140], PANEL = [300, 250], OTHER = [550, 120];

describe('The selection of a control to design', () => {
    it('nothing is selected, and no control selects, by default', () => {
        scene();
        assert.deepEqual([Core.selection, form.selecting, other.selecting], [null, false, false]);
        panel.selecting = false;
        click(...CHILD);
        assert.equal(Core.selection, null);
        assert.deepEqual(calls, ['child down', 'child up']);
        for(const name of ['select', 'deselect', 'remove']) assert.ok(Events.names.includes(name), name);
    });
    it('a click in a control that selects: the control under the mouse is selected, not used', () => {
        scene();
        other.focus();
        click(...CHILD);
        assert.equal(Core.selection, child);
        assert.deepEqual(calls, ['child select']);
        assert.equal(Core.focus, null, 'the keys go to the selection');
        assert.equal(Core.mouse.leftControl, null);
    });
    it('the control that selects is selected too, by a click on its own surface', () => {
        scene();
        click(...PANEL);
        assert.equal(Core.selection, panel);
        assert.deepEqual(calls, ['panel select']);
    });
    it('the selection passes from one control to another: deselect, then select', () => {
        scene();
        const told = [];
        Core.events.on('select', (desktop, control, before) => told.push([desktop === Core, control && control.id, before && before.id]));
        click(...CHILD);
        click(...PANEL);
        assert.deepEqual(calls, ['child select', 'child deselect', 'panel select']);
        Core.selection = null;
        Core.selection = null;
        assert.deepEqual(told, [[true, 'child', null], [true, 'panel', 'child'], [true, null, 'panel']]);
        assert.equal(calls.at(-1), 'panel deselect');
    });
    it('a click on the selected control does not use it either', () => {
        scene();
        click(...CHILD);
        calls.length = 0;
        click(...CHILD);
        assert.deepEqual(calls, []);
        assert.deepEqual([Core.selection, Core.focus], [child, null]);
    });
    it('a click outside the control that selects is an ordinary click, and keeps the selection', () => {
        scene();
        click(...CHILD);
        calls.length = 0;
        click(...OTHER);
        assert.deepEqual(calls, ['other down', 'other up']);
        assert.deepEqual([Core.selection, Core.focus], [child, other]);
    });
    it('in use, nothing is selected by the mouse', () => {
        scene(false);
        click(...CHILD);
        assert.equal(Core.selection, null);
        assert.deepEqual(calls, ['child down', 'child up']);
    });
    it('a part of a control (owned) selects the control it belongs to', () => {
        scene();
        const bar = createControl(child, 'bar', 0, 0, 20, 20);
        bar.owned = true;
        click(185, 135);
        assert.equal(Core.selection, child);
    });
    it('the code selects any control, and undefined selects nothing', () => {
        scene();
        Core.selection = other;
        assert.deepEqual(calls, ['other select']);
        Core.selection = undefined;
        assert.equal(Core.selection, null);
    });
    it('a listener of deselect that selects again is obeyed', () => {
        scene();
        Core.selection = child;
        child.events.on('deselect', () => { Core.selection = other; });
        Core.selection = panel;
        assert.equal(Core.selection, other);
        assert.ok(!calls.includes('panel select'));
    });
    it('the right button selects too, then moves the control', () => {
        scene();
        dispatcher.pointerDown('right', ...CHILD);
        assert.equal(Core.selection, child);
        dispatcher.pointerMove(210, 145, 2);
        dispatcher.pointerUp('right', 210, 145);
        assert.deepEqual(inside(child), [40, 35]);
        dispatcher.pointerDown('right', 210, 145);
        dispatcher.pointerUp('right', 210, 145);
        assert.deepEqual([Core.selection, Core.focus], [child, null], 'the keys stay with the selection');
    });
    it('the selection of a removed control, or of one inside it, is forgotten; reset forgets it', () => {
        scene();
        Core.selection = child;
        panel.dispose();
        assert.equal(Core.selection, null);
        Core.selection = other;
        let told = 0;
        Core.events.on('select', () => told++);
        Core.reset();
        assert.equal(Core.selection, null);
        Core.selection = null;
        assert.equal(told, 0, 'reset removes the listeners of the desktop');
    });
    it('in a control that selects, a click does not change the order of the controls', () => {
        scene();
        const first = createControl(panel, 'first', 150, 30, 50, 50, { canMove: true });
        assert.deepEqual(panel.children.map(control => control.id), ['child', 'first']);
        child.focus();
        assert.deepEqual(panel.children.map(control => control.id), ['child', 'first'], 'child stays behind');
        panel.selecting = false;
        child.focus();
        assert.deepEqual(panel.children.map(control => control.id), ['first', 'child'], 'elsewhere, it comes in front');
    });
    it('selecting is not written in JSON', () => {
        scene();
        assert.ok(!('selecting' in panel.write()));
        assert.ok(!JSON.stringify(Controls.toJSON(form)).includes('selecting'));
    });
});

describe('The keys of the selection', () => {
    it('the arrows move the selected control by one pixel, by ten with Shift', () => {
        scene();
        click(...CHILD);
        const moves = [];
        child.events.on('move', () => moves.push(inside(child)));
        assert.equal(dispatcher.acceptsKey(keys('ArrowRight')), true);
        assert.equal(dispatcher.keyDown(keys('ArrowRight')), true);
        dispatcher.keyDown(keys('ArrowDown', { shift: true }));
        dispatcher.keyDown(keys('ArrowLeft', { shift: true }));
        dispatcher.keyDown(keys('ArrowUp'));
        assert.deepEqual(inside(child), [21, 39]);
        assert.equal(moves.length, 4);
    });
    it('the arrows keep the control inside its parent', () => {
        scene();
        Core.selection = child;
        for(let i = 0; i < 5; i++) dispatcher.keyDown(keys('ArrowLeft', { shift: true }));
        assert.deepEqual(inside(child), [0, 30]);
    });
    it('a control that cannot be moved stays, and the arrows are not taken', () => {
        scene();
        click(...PANEL);
        assert.equal(dispatcher.acceptsKey(keys('ArrowRight')), false);
        assert.equal(dispatcher.keyDown(keys('ArrowRight')), false);
        assert.deepEqual(inside(panel), [20, 20]);
    });
    it('Delete removes the selected control, after remove has been told', () => {
        scene();
        click(...CHILD);
        const told = [];
        child.events.on('remove', (control, event) => told.push(['control', control.id, event.cancel]));
        Core.events.on('remove', (desktop, control, event) => told.push(['desktop', control.id, event.cancel]));
        assert.equal(dispatcher.keyDown(keys('Delete')), true);
        assert.deepEqual(told, [['control', 'child', false], ['desktop', 'child', false]]);
        assert.deepEqual([Core.selection, panel.children.includes(child), calls.at(-1)], [null, false, 'child deselect']);
        assert.equal(dispatcher.keyDown(keys('Delete')), false, 'nothing is selected any more');
    });
    it('a listener of remove keeps the control', () => {
        scene();
        click(...CHILD);
        Core.events.on('remove', (desktop, control, event) => { event.cancel = true; });
        dispatcher.keyDown(keys('Delete'));
        assert.deepEqual([Core.selection, panel.children.includes(child)], [child, true]);
    });
    it('Escape selects nothing', () => {
        scene();
        click(...CHILD);
        assert.equal(dispatcher.keyDown(keys('Escape')), true);
        assert.equal(Core.selection, null);
        assert.equal(dispatcher.acceptsKey(keys('Escape')), false);
    });
    it('the keys go to the control that has the focus, if there is one', () => {
        scene();
        click(...CHILD);
        click(...OTHER);
        assert.equal(dispatcher.acceptsKey(keys('Delete')), false);
        dispatcher.keyDown(keys('Delete'));
        dispatcher.keyDown(keys('ArrowRight'));
        assert.deepEqual([Core.selection, inside(child)], [child, [30, 30]]);
    });
    it('in use, and with Ctrl or Alt, the keys are left alone', () => {
        scene();
        Core.selection = child;
        assert.equal(dispatcher.acceptsKey(keys('ArrowRight', { ctrl: true })), false);
        assert.equal(dispatcher.acceptsKey(keys('Delete', { alt: true })), false);
        Core.editing = false;
        assert.equal(dispatcher.acceptsKey(keys('Delete')), false);
        dispatcher.keyDown(keys('Delete'));
        assert.equal(Core.selection, child);
    });
});

describe('The shortcuts of the program (desktop.shortcut)', () => {
    it('asked for a key nobody uses; what it returns is done', () => {
        scene();
        const asked = [];
        let done = 0;
        Core.shortcut = pressed => { asked.push(pressed.key); return pressed.ctrl && pressed.key === 'z' ? () => done++ : null; };
        assert.equal(dispatcher.acceptsKey(keys('z', { ctrl: true })), true);
        assert.equal(dispatcher.keyDown(keys('z', { ctrl: true })), true);
        assert.equal(dispatcher.keyDown(keys('q', { ctrl: true })), false);
        assert.equal(done, 1);
        assert.ok(asked.includes('q'));
    });
    it('the control that has the focus keeps the keys it uses', () => {
        scene();
        let done = 0;
        Core.shortcut = () => () => done++;
        other.focus();
        other.keyboard.accepts = () => true;
        dispatcher.keyDown(keys('z', { ctrl: true }));
        assert.equal(done, 0);
    });
    it('none by default, and reset removes it', () => {
        scene();
        assert.equal(Core.shortcut, null);
        Core.shortcut = () => null;
        Core.reset();
        assert.equal(Core.shortcut, null);
    });
});

describe('The selection on screen and in a window', () => {
    const outline = () => form.paint.named('strokeRectangle').filter(call => call[4] === form.theme.control.accent);
    it('the selected control is outlined', () => {
        scene();
        form.drawing.execute();
        assert.deepEqual(outline(), []);
        Core.selection = child;
        form.paint.calls.length = 0;
        form.drawing.execute();
        assert.deepEqual(outline(), [[70.5, 70.5, 99, 49, form.theme.control.accent, 1]]);
        Core.selection = panel;
        form.paint.calls.length = 0;
        form.drawing.execute();
        assert.deepEqual(outline(), [[30.5, 30.5, 299, 199, form.theme.control.accent, 1]]);
    });
    it('a hidden control is not outlined', () => {
        scene();
        Core.selection = child;
        child.visible = false;
        form.paint.calls.length = 0;
        form.drawing.execute();
        assert.deepEqual(outline(), []);
    });
    it('a window that selects: its title bar selects it and still moves it', () => {
        scene();
        const win = Object.assign(new FactoryWindowRecorder().create(50, 300, 300, 200), { id: 'win', title: 'Screen' });
        win.selecting = true;
        const button = createControl(win, 'button', 20, 20, 80, 30);
        let pressed = 0;
        button.mouse.leftDown = () => pressed++;
        dispatcher.pointerDown('left', 150, 315);
        assert.equal(Core.selection, win);
        dispatcher.pointerMove(170, 335, 1);
        dispatcher.pointerUp('left', 170, 335);
        assert.deepEqual([win.inside.x, win.inside.y], [70, 320]);
        click(win.inside.x + win.border.left + 30, win.inside.y + win.border.top + 30);
        assert.deepEqual([Core.selection, pressed], [button, 0]);
        assert.equal(Core.controls.at(-1), win, 'the window comes to the front');
    });
});

describe('Several controls selected together', () => {
    // second is beside child in panel, at (150, 30), 100 × 50: its corner is at (290, 120).
    let second;
    const SECOND = [330, 140];
    function group(){
        scene();
        second = createControl(panel, 'second', 150, 30, 100, 50, { canMove: true });
        second.events.on('select', () => calls.push('second select'));
        second.events.on('deselect', () => calls.push('second deselect'));
    }
    /** A click with Ctrl held down (or Cmd: meta). */
    function ctrlClick(x, y, key = 'ctrl'){
        dispatcher.keyDown(keys(key === 'ctrl' ? 'Control' : 'Meta', { [key]: true }));
        click(x, y);
        dispatcher.keyUp(keys(key === 'ctrl' ? 'Control' : 'Meta'));
    }
    it('Ctrl+click adds a control to the selection, or takes it out; the last one added is the main one', () => {
        group();
        const told = [];
        Core.events.on('select', (desktop, control, before) => told.push([control && control.id, before && before.id]));
        click(...CHILD);
        ctrlClick(...SECOND);
        assert.deepEqual([Core.selected, Core.selection], [[child, second], second]);
        assert.deepEqual(calls, ['child select', 'second select'], 'neither is used');
        ctrlClick(...CHILD, 'meta');
        assert.deepEqual([Core.selected, Core.selection], [[second], second]);
        ctrlClick(...CHILD);
        assert.deepEqual(Core.selected, [second, child]);
        assert.deepEqual(told, [['child', null], ['second', 'child'], ['second', 'second'], ['child', 'second']]);
        // A plain click selects one control alone again.
        click(...SECOND);
        assert.deepEqual([Core.selected, calls.at(-1)], [[second], 'child deselect']);
        // Ctrl+click on the control that selects does nothing; with nothing selected, it starts a selection.
        ctrlClick(...PANEL);
        assert.deepEqual(Core.selected, [second, panel]);
        Core.selection = null;
        ctrlClick(...CHILD);
        assert.deepEqual(Core.selected, [child]);
    });
    it('the window being designed is not added by Ctrl+click', () => {
        group();
        form.selecting = true;
        click(...CHILD);
        ctrlClick(form.absolute.x + 590, form.absolute.y + 390);
        assert.deepEqual(Core.selected, [child]);
    });
    it('the code selects several at once; select() with the same list tells nothing; selection = one selects it alone', () => {
        group();
        Core.select([child, null, second, child]);
        assert.deepEqual(Core.selected, [child, second]);
        calls.length = 0;
        Core.select([child, second]);
        assert.deepEqual(calls, []);
        Core.selection = child;
        assert.deepEqual([Core.selected, calls], [[child], ['second deselect']]);
        const copy = Core.selected;
        copy.push(second);
        assert.deepEqual(Core.selected, [child], 'selected is a copy');
    });
    it('the arrows move them all; each one is told move', () => {
        group();
        Core.select([child, second]);
        const moves = [];
        child.events.on('move', () => moves.push('child'));
        second.events.on('move', () => moves.push('second'));
        dispatcher.keyDown(keys('ArrowRight', { shift: true }));
        dispatcher.keyDown(keys('ArrowDown'));
        assert.deepEqual([inside(child), inside(second)], [[40, 31], [160, 31]]);
        // The others follow the main one as soon as it is told move.
        assert.deepEqual(moves, ['child', 'second', 'child', 'second']);
        // Kept inside their parent, each one: the main one is stopped first.
        for(let i = 0; i < 20; i++) dispatcher.keyDown(keys('ArrowRight', { shift: true }));
        assert.deepEqual([inside(second).at(0), inside(child).at(0)], [180, 60]);
    });
    it('moved by the mouse, the others follow the main one; Escape puts them all back', () => {
        group();
        Core.select([child, second]);
        // The right button on child: it becomes the main one, and the group stays.
        dispatcher.pointerDown('right', ...CHILD);
        assert.deepEqual(Core.selected, [second, child]);
        dispatcher.pointerMove(210, 145, 2);
        assert.deepEqual([inside(child), inside(second)], [[40, 35], [160, 35]]);
        dispatcher.keyDown(keys('Escape'));
        dispatcher.pointerUp('right', 210, 145);
        assert.deepEqual([inside(child), inside(second)], [[30, 30], [150, 30]]);
        // On a control that is not selected, the right button selects it alone.
        dispatcher.pointerDown('right', ...PANEL);
        dispatcher.pointerUp('right', ...PANEL);
        assert.deepEqual(Core.selected, [panel]);
    });
    it('a control inside another one selected with it moves with it, not twice; in use, the others do not follow', () => {
        group();
        child.canMove = false;
        panel.canMove = true;
        panel.selecting = false;
        form.selecting = true;
        Core.select([child, panel]);
        // child is the one that cannot move; the main one is panel.
        dispatcher.keyDown(keys('ArrowRight'));
        assert.deepEqual([inside(panel), inside(child)], [[21, 20], [30, 30]]);
        Core.select([panel, second]);
        Core.editing = false;
        nudge(second, 5, 0);
        assert.deepEqual([inside(panel), inside(second)], [[21, 20], [155, 30]]);
    });
    it('Delete removes them all, each one asked first; one kept by its listener stays selected', () => {
        group();
        Core.select([child, second]);
        const told = [];
        Core.events.on('remove', (desktop, control, event) => { told.push(control.id); if(control === second) event.cancel = true; });
        dispatcher.keyDown(keys('Delete'));
        assert.deepEqual([told, panel.children.includes(child), panel.children.includes(second), Core.selected], [['child', 'second'], false, true, [second]]);
        // A control inside another one is removed with it, and asked nothing.
        told.length = 0;
        Core.select([child, panel]);
        Core.select([second, panel]);
        dispatcher.keyDown(keys('Delete'));
        assert.deepEqual([told, form.children.includes(panel), Core.selected], [['panel'], false, []]);
    });
    it('each one is outlined; removing one keeps the others; reset forgets them all', () => {
        group();
        Core.select([child, second]);
        form.paint.calls.length = 0;
        form.drawing.execute();
        const outline = form.paint.named('strokeRectangle').filter(call => call[4] === form.theme.control.accent);
        assert.deepEqual(outline, [[70.5, 70.5, 99, 49, form.theme.control.accent, 1], [190.5, 70.5, 99, 49, form.theme.control.accent, 1]]);
        second.dispose();
        assert.deepEqual(Core.selected, [child]);
        Core.select([child, panel]);
        Core.reset();
        assert.deepEqual([Core.selected, Core.selection], [[], null]);
    });
});

describe('A rectangle drawn on the window being designed selects what it touches', () => {
    // On the page: panel from (130, 80) to (430, 280), other from (510, 80) to (610, 180); the window from (100, 50).
    function drag(from, to, more = () => {}){
        dispatcher.pointerDown('left', ...from);
        dispatcher.pointerMove(...to.map((value, index) => (value + from[index]) / 2), 1);
        dispatcher.pointerMove(...to, 1);
        more();
        dispatcher.pointerUp('left', ...to);
    }
    function designed(){
        scene();
        panel.selecting = false;
        form.selecting = true;
    }
    it('pressed on the window and drawn: the controls it touches, even in part; the one in front is the main one', () => {
        designed();
        let during = null;
        drag([115, 300], [450, 250], () => { during = { ...Core.marquee }; });
        assert.deepEqual(during, { form, x: 15, y: 200, width: 335, height: 50 });
        assert.deepEqual([Core.selected, Core.marquee], [[panel], null]);
        drag([115, 300], [560, 60]);
        assert.deepEqual([Core.selected, Core.selection], [[panel, other], other]);
        assert.deepEqual(calls.filter(call => call.endsWith('down') || call.endsWith('up')), [], 'nothing is pressed');
    });
    it('a click without moving selects the window, as before; a rectangle that touches nothing too', () => {
        designed();
        Core.selection = other;
        drag([115, 300], [118, 302]);
        assert.deepEqual([Core.selected, Core.marquee], [[form], null]);
        drag([115, 300], [125, 440]);
        assert.deepEqual(Core.selected, [form]);
    });
    it('with Ctrl, what it touches is added to the selection; the window itself leaves it', () => {
        designed();
        Core.selection = child;
        dispatcher.keyDown(keys('Control', { ctrl: true }));
        drag([680, 300], [560, 150]);
        dispatcher.keyUp(keys('Control'));
        assert.deepEqual(Core.selected, [child, other]);
        Core.selection = form;
        dispatcher.keyDown(keys('Meta', { meta: true }));
        drag([680, 300], [560, 150]);
        assert.deepEqual(Core.selected, [other]);
        // A Ctrl+click without moving changes nothing.
        drag([680, 300], [680, 300]);
        dispatcher.keyUp(keys('Meta'));
        assert.deepEqual(Core.selected, [other]);
    });
    it('Escape gives back the selection of before, and the release does nothing more; so does a cancelled gesture', () => {
        designed();
        Core.selection = other;
        drag([115, 300], [450, 250], () => {
            assert.deepEqual(Core.selected, [panel]);
            assert.equal(dispatcher.keyDown(keys('Escape')), true);
            assert.deepEqual([Core.selected, Core.marquee], [[other], null]);
        });
        assert.deepEqual(Core.selected, [other]);
        dispatcher.pointerDown('left', 115, 300);
        dispatcher.pointerMove(450, 250, 1);
        dispatcher.pointerCancel();
        assert.deepEqual([Core.selected, Core.marquee], [[other], null]);
        // The window removed while the rectangle is drawn: it is drawn no more.
        dispatcher.pointerDown('left', 115, 300);
        dispatcher.pointerMove(450, 250, 1);
        form.dispose();
        dispatcher.pointerMove(460, 260, 1);
        assert.deepEqual([Core.selected, Core.marquee], [[], null]);
        dispatcher.pointerUp('left', 460, 260);
    });
    it('kept inside the window; drawn over everything, lightly filled and outlined', () => {
        designed();
        dispatcher.pointerDown('left', 600, 300);
        dispatcher.pointerMove(900, 700, 1);
        assert.deepEqual(Core.marquee, { form, x: 500, y: 250, width: 100, height: 150 });
        form.paint.calls.length = 0;
        form.drawing.execute();
        const accent = form.theme.control.accent;
        assert.deepEqual(form.paint.named('fillRectangle').filter(call => call[4] === accent), [[500, 250, 100, 150, accent]]);
        assert.ok(form.paint.named('strokeRectangle').some(call => call[0] === 500.5 && call[2] === 100 && call[4] === accent));
        dispatcher.pointerUp('left', 900, 700);
        form.paint.calls.length = 0;
        form.drawing.execute();
        assert.deepEqual(form.paint.named('fillRectangle').filter(call => call[4] === accent), []);
    });
    it('not on a control that holds none, nor on a window that does not select, nor in use', () => {
        designed();
        drag(OTHER, [450, 250]);
        assert.deepEqual([Core.selected, inside(other)], [[other], [400, 20]]);
        assert.deepEqual(calls.filter(call => call.endsWith('down')), [], 'nothing is pressed');
        form.selecting = false;
        panel.selecting = true;
        drag([135, 270], [600, 300]);
        assert.deepEqual(Core.selected, [panel]);
        form.selecting = true;
        Core.editing = false;
        Core.selection = null;
        drag([115, 300], [450, 250]);
        assert.deepEqual([Core.selected, Core.marquee], [[], null]);
    });
});

describe('A rectangle drawn in a control that holds others selects what it touches there', () => {
    // panel from (130, 80) to (430, 280) on the page, (30, 30) to (330, 230) in its window; child from (170, 120).
    function drag(from, to, more = () => {}){
        dispatcher.pointerDown('left', ...from);
        dispatcher.pointerMove(...to.map((value, index) => (value + from[index]) / 2), 1);
        dispatcher.pointerMove(...to, 1);
        more();
        dispatcher.pointerUp('left', ...to);
    }
    function designed(){
        scene();
        panel.selecting = false;
        form.selecting = true;
    }
    const EMPTY = [400, 250];
    it('pressed on an empty place of it: kept inside it, its controls it touches; nothing touched, it', () => {
        designed();
        let during = null;
        drag(EMPTY, CHILD, () => { during = { ...Core.marquee }; });
        assert.deepEqual(during, { form, x: 100, y: 90, width: 200, height: 110 });
        assert.deepEqual([Core.selected, Core.marquee, inside(panel), inside(child)], [[child], null, [20, 20], [30, 30]]);
        drag(EMPTY, [900, 700], () => { during = { ...Core.marquee }; });
        assert.deepEqual([during, Core.selected], [{ form, x: 300, y: 200, width: 30, height: 30 }, [panel]]);
        assert.deepEqual(calls.filter(call => call.endsWith('down') || call.endsWith('up')), [], 'nothing is pressed');
    });
    it('with Ctrl, what it touches is added; it and what holds it leave the selection; a Ctrl+click adds it or takes it out', () => {
        designed();
        Core.selection = other;
        dispatcher.keyDown(keys('Control', { ctrl: true }));
        drag(EMPTY, CHILD);
        assert.deepEqual(Core.selected, [other, child]);
        Core.select([form, panel, other]);
        drag(EMPTY, CHILD);
        assert.deepEqual(Core.selected, [other, child]);
        Core.selection = other;
        drag(EMPTY, EMPTY);
        assert.deepEqual(Core.selected, [other, panel]);
        drag(EMPTY, EMPTY);
        dispatcher.keyUp(keys('Control'));
        assert.deepEqual(Core.selected, [other]);
        // Escape: the selection of before, and the release adds nothing.
        dispatcher.keyDown(keys('Control', { ctrl: true }));
        drag(EMPTY, CHILD, () => { dispatcher.keyDown(keys('Escape', { ctrl: true })); });
        dispatcher.keyUp(keys('Control'));
        assert.deepEqual(Core.selected, [other]);
    });
    it('not from a control that holds none, nor one that says no (Mouse.selectsInside); it ends if the control is removed', () => {
        designed();
        const empty = createControl(panel, 'empty', 150, 120, 100, 60);
        drag([300, 220], [200, 140]);
        assert.deepEqual([Core.selected, Core.marquee], [[empty], null]);
        panel.mouse.selectsInside = () => false;
        drag(EMPTY, CHILD);
        assert.deepEqual(Core.selected, [panel]);
        delete panel.mouse.selectsInside;
        // Its children made by itself (owned) are not controls placed on it.
        assert.equal(createControl(form, 'parts', 0, 0, 10, 10).mouse.selectsInside(), false);
        dispatcher.pointerDown('left', ...EMPTY);
        dispatcher.pointerMove(300, 200, 1);
        panel.dispose();
        dispatcher.pointerMove(200, 140, 1);
        assert.equal(Core.marquee, null);
        dispatcher.pointerUp('left', 200, 140);
    });
});
