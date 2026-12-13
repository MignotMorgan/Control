/**
 * The first tests of Control: the Dispatcher, called directly.
 *
 * No browser event, no browser.js: the Dispatcher is given
 * positions, button names and keys, as any
 * adapter would do. The windows and the controls are real; only
 * the canvas is fake, because PaintCanvas asks the document for one.
 *
 * The scene (page coordinates):
 *   - window A at (100, 100), 400 × 300, border 10;
 *   - in A, control c: page from (160, 160) to (260, 240);
 *   - window B at (300, 150), 300 × 300, above A (created after).
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';

// A fake 2D context: every method exists and does nothing.
const context = new Proxy({}, { get: (target, key) => key in target ? target[key] : () => undefined });
if(globalThis.document === undefined)
    globalThis.document = {
        body: { appendChild(){}, style: {} },
        createElement(){ return { style: {}, width: 0, height: 0, getContext(){ return context; } }; }
    };

/** Replaces the mouse and keyboard methods of a control with spies. */
function spy(control){
    const calls = [];
    for(const name of ['enter', 'leave', 'leftDown', 'leftUp', 'rightDown', 'rightUp', 'middleDown', 'middleUp', 'dragMiddle'])
        control.mouse[name] = () => calls.push(name);
    control.mouse.wheel = (dx, dy) => { calls.push(`wheel ${dx} ${dy}`); return control.wheelAnswer; };
    control.keyboard.keyDown = () => calls.push('keyDown');
    control.keyboard.keyUp = () => calls.push('keyUp');
    return calls;
}

let A, B, c, calls, dispatcher;
const outside = [5000, 5000];      // outside every window
const inC = [200, 200];
const inA = [200, 120];            // in A, far from the edges and from c
const inB = [550, 300];            // in B only
const both = [400, 300];           // in A and in B

/** Each test starts from a new scene, built at the start of the test itself. */
function scene(){
    Core.reset();
    A = new FactoryForm().create(100, 100, 400, 300);
    A.id = 'A';
    c = new Factory().create(50, 50, 100, 80);
    c.id = 'c';
    A.add(c);
    B = new FactoryForm().create(300, 150, 300, 300);
    B.id = 'B';
    calls = { A: spy(A), B: spy(B), c: spy(c) };
    dispatcher = new Dispatcher();
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });

describe('Dispatcher: hover', () => {
    it('the window on top wins, and a child wins over its window', () => {
        dispatcher.pointerMove(...both, null);
        assert.equal(Core.mousehover.control, B);
        dispatcher.pointerMove(...inC, null);
        assert.equal(Core.mousehover.control, c);
        dispatcher.pointerMove(...outside, null);
        assert.equal(Core.mousehover.control, null);
    });

    it('enter and leave are only called when the control changes', () => {
        dispatcher.pointerMove(...inB, null);
        dispatcher.pointerMove(inB[0] + 5, inB[1], null);
        dispatcher.pointerMove(...inC, null);
        assert.deepEqual(calls.B, ['enter', 'leave']);
        assert.deepEqual(calls.c, ['enter']);
    });
});

describe('Dispatcher: buttons', () => {
    it('left: focus and click on the hovered control, release on it', () => {
        dispatcher.pointerMove(...inC, null);
        assert.equal(dispatcher.pointerDown('left'), false);
        assert.equal(Core.mouse.left, true);
        assert.equal(Core.focus, c);
        dispatcher.pointerUp('left');
        assert.equal(Core.mouse.left, false);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leftUp']);
    });

    it('right: focus, grabbing the window to move it, then letting it go', () => {
        A.canMove = true;
        dispatcher.pointerMove(...inA, null);
        assert.equal(dispatcher.pointerDown('right'), false);
        assert.equal(Core.focus, A);
        assert.equal(Core.transformation.control, A);
        dispatcher.pointerMove(inA[0] + 50, inA[1] + 30, 2);
        assert.deepEqual([A.inside.x, A.inside.y], [150, 130]);
        dispatcher.pointerUp('right');
        assert.equal(Core.transformation.control, null);
        assert.deepEqual(calls.A, ['enter', 'rightDown', 'rightUp']);
    });

    it('middle: returns true, and the drag like the release go to the grabbed control', () => {
        dispatcher.pointerMove(...inC, null);
        assert.equal(dispatcher.pointerDown('middle'), true);
        assert.equal(Core.mouse.middleControl, c);
        dispatcher.pointerMove(...outside, 4);
        dispatcher.pointerUp('middle');
        assert.equal(Core.mouse.middleControl, null);
        assert.deepEqual(calls.c, ['enter', 'middleDown', 'leave', 'dragMiddle', 'middleUp']);
    });

    it('middle: the drag goes to the grabbed control, even if it leaves the focus to its window', () => {
        c.canFocus = false;
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('middle');
        assert.equal(Core.focus, A);
        dispatcher.pointerMove(inC[0] + 10, inC[1], 4);
        dispatcher.pointerUp('middle');
        assert.deepEqual(calls.c, ['enter', 'middleDown', 'dragMiddle', 'middleUp']);
        assert.deepEqual(calls.A, []);
    });

    it('middle outside every control: nothing, even for the control that has the focus', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerUp('left');
        dispatcher.pointerMove(...outside, null);
        assert.equal(dispatcher.pointerDown('middle'), true);
        dispatcher.pointerMove(outside[0] + 10, outside[1], 4);
        dispatcher.pointerUp('middle');
        assert.equal(Core.focus, c);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('another button (back, forward) does nothing', () => {
        dispatcher.pointerMove(...inC, null);
        assert.equal(dispatcher.pointerDown('other'), false);
        dispatcher.pointerUp('other');
        assert.equal(Core.mouse.left, false);
        assert.equal(Core.focus, null);
        assert.deepEqual(calls.c, ['enter']);
    });

    it('the press and the release compute the hover again at the given position', () => {
        dispatcher.pointerMove(...outside, null);
        dispatcher.pointerDown('left', ...inC);
        assert.equal(Core.focus, c);
        dispatcher.pointerUp('left', ...inA);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leave']);
        assert.deepEqual(calls.A, ['enter', 'leftUp']);
    });

    it('drag and drop armed then released without moving: a click', () => {
        c.canDrag = true;
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        assert.equal(Core.dragdrop.armed, true);
        dispatcher.pointerUp('left');
        assert.equal(Core.dragdrop.armed, false);
        assert.equal(Core.dragdrop.control, null);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leftUp']);
    });
});

describe('Dispatcher: lost releases', () => {
    it('a move without a button releases what Control believed pressed', () => {
        A.canMove = true;
        dispatcher.pointerMove(...inA, null);
        dispatcher.pointerDown('right');
        dispatcher.pointerMove(inA[0] + 50, inA[1], 0);
        assert.equal(Core.mouse.right, false);
        assert.equal(Core.transformation.control, null);
        assert.deepEqual([A.inside.x, A.inside.y], [100, 100], 'the window does not move');
        assert.deepEqual(calls.A, ['enter', 'rightDown', 'rightUp']);
    });

    it('without information on the buttons (null), nothing is released', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(inC[0] + 1, inC[1], null);
        assert.equal(Core.mouse.left, true);
    });

    it('only the missing button is released', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerDown('middle');
        dispatcher.pointerMove(inC[0] + 1, inC[1], 1);
        assert.equal(Core.mouse.left, true);
        assert.equal(Core.mouse.middle, false);
    });

    it('blur releases every button, each through its usual path', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerDown('middle');
        dispatcher.blur();
        assert.deepEqual([Core.mouse.left, Core.mouse.middle, Core.mouse.right], [false, false, false]);
        assert.equal(Core.mouse.middleControl, null);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'middleDown', 'leftUp', 'middleUp']);
    });
});

describe('Dispatcher: resizing and cursor', () => {
    it('the cursor follows the hovered edge or corner', () => {
        A.canResize = true;
        assert.equal(dispatcher.pointerMove(103, 200, null), 'ew-resize');
        assert.equal(dispatcher.pointerMove(200, 103, null), 'ns-resize');
        assert.equal(dispatcher.pointerMove(103, 103, null), 'nwse-resize');
        assert.equal(dispatcher.pointerMove(497, 103, null), 'nesw-resize');
        assert.equal(dispatcher.pointerMove(...inA, null), 'default');
        // Outside every control: the cursor is given back to the host once (""), then left alone (null).
        assert.equal(dispatcher.pointerMove(...outside, null), '');
        assert.equal(dispatcher.pointerMove(...outside, null), null);
        assert.equal(dispatcher.pointerMove(...inA, null), 'default');
    });

    it('a right press on an edge resizes the window', () => {
        A.canResize = true;
        dispatcher.pointerMove(103, 200, null);
        dispatcher.pointerDown('right');
        assert.equal(Core.transformation.resize, true);
        dispatcher.pointerMove(90, 200, 2);
        assert.deepEqual([A.inside.x, A.size.width], [90, 410]);
        dispatcher.pointerUp('right');
        assert.equal(Core.transformation.resize, false);
    });

    it('during a locked resize, the cursor does not change (null)', () => {
        A.canResize = true;
        Object.assign(Core.transformation, { control: A, resize: true, lock: true });
        assert.equal(dispatcher.pointerMove(...inA, null), null);
    });
});

describe('Dispatcher: wheel', () => {
    it('goes to the hovered control, and returns what it answers', () => {
        dispatcher.pointerMove(...inC, null);
        c.wheelAnswer = true;
        assert.equal(dispatcher.wheel(0, -100), true);
        c.wheelAnswer = undefined;
        assert.equal(dispatcher.wheel(0, -100), false, 'only true counts');
        assert.deepEqual(calls.c, ['enter', 'wheel 0 -100', 'wheel 0 -100']);
    });

    it('outside every control, to nobody, even to the control that has the focus', () => {
        dispatcher.pointerMove(...outside, null);
        assert.equal(dispatcher.wheel(0, 50), false);
        Core.focus = c;
        c.wheelAnswer = true;
        assert.equal(dispatcher.wheel(0, 50), false);
        assert.deepEqual(calls.c, []);
    });
});

describe('Dispatcher: keyboard', () => {
    const keys = (key, more = {}) => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, ...more });

    it('composes the shortcut and tells the control that has the focus', () => {
        Core.focus = c;
        dispatcher.keyDown(keys('a', { keyCode: 65, shift: true, ctrl: true }));
        assert.equal(Core.modifiers.shortcut, 'Ctrl+Shift+a');
        assert.equal(Core.modifiers.keyCode, 65);
        dispatcher.keyUp(keys('a', { keyCode: 65 }));
        assert.equal(Core.modifiers.shift, false);
        assert.deepEqual(calls.c, ['keyDown', 'keyUp']);
    });

    it('capslock follows the state given by the host, and does not move if it does not tell', () => {
        dispatcher.keyDown(keys('CapsLock', { capslock: true }));
        dispatcher.keyDown(keys('CapsLock', { capslock: true }));    // the held key repeats
        assert.equal(Core.modifiers.capslock, true);
        dispatcher.keyUp(keys('CapsLock'));
        assert.equal(Core.modifiers.capslock, true);
        dispatcher.keyDown(keys('a', { capslock: false }));
        assert.equal(Core.modifiers.capslock, false);
    });

    it('the shortcut does not repeat a modifier, and follows the release', () => {
        dispatcher.keyDown(keys('Shift', { shift: true }));
        assert.equal(Core.modifiers.shortcut, 'Shift');
        dispatcher.keyUp(keys('Shift'));
        assert.equal(Core.modifiers.shortcut, '');
    });

    it('losing the focus releases the modifiers', () => {
        dispatcher.keyDown(keys('Shift', { shift: true, ctrl: true }));
        dispatcher.blur();
        assert.deepEqual([Core.modifiers.shift, Core.modifiers.ctrl, Core.modifiers.shortcut], [false, false, '']);
    });

    it('without focus, the key is recorded without an error', () => {
        dispatcher.keyDown(keys('Enter'));
        assert.equal(Core.modifiers.shortcut, 'Enter');
    });
});

describe('Dispatcher: drag and drop of a control', () => {
    /**
     * In A (B is removed, it would cover the box): a box that accepts
     * drops, page (310..460, 260..380), and a control m to drag,
     * page (130..190, 270..330).
     */
    function dndScene(max){
        Core.controls.splice(Core.controls.indexOf(B), 1);
        const box = new Factory().create(200, 150, 150, 120);
        box.id = 'box';
        box.canDrop = true;
        box.lineage.setMax(max);
        A.add(box);
        const m = new Factory().create(20, 160, 60, 60);
        m.id = 'm';
        m.canDrag = true;
        m.canMove = true;
        A.add(m);
        return { box, m };
    }
    /** Grabs m, drags it and drops it at (x, y). */
    function dragTo(x, y){
        dispatcher.pointerMove(160, 300, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(200, 300, 1);
        dispatcher.pointerMove(x, y, 1);
        dispatcher.pointerUp('left');
    }

    it('dropped on a target that has room, it goes in', () => {
        const { box, m } = dndScene(-1);
        dragTo(400, 320);
        assert.equal(m.parent, box);
        assert.ok(box.children.includes(m));
        assert.ok(!A.children.includes(m));
    });

    it('dropped on a full target, it stays in its parent, at its place and rank', () => {
        const { box, m } = dndScene(1);
        box.add(new Factory().create(10, 10, 20, 20));
        const before = { rank: A.children.indexOf(m), x: m.absolute.x, y: m.absolute.y };
        dragTo(400, 320);
        assert.equal(m.parent, A);
        assert.deepEqual({ rank: A.children.indexOf(m), x: m.absolute.x, y: m.absolute.y }, before);
        assert.equal(box.children.length, 1);
    });

    it('dropped on a target that can have no child (max = 0), it stays in its parent', () => {
        const { box, m } = dndScene(0);
        dragTo(400, 320);
        assert.equal(m.parent, A);
        assert.ok(A.children.includes(m));
    });

    it('moved inside its own full parent, it stays there and changes place', () => {
        const { box, m } = dndScene(1);
        box.add(m);
        const before = [m.absolute.x, m.absolute.y];
        // m is now in the box: page (330..390, 270..330 or so).
        dispatcher.pointerMove(before[0] + 100 + 10, before[1] + 100 + 10, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(before[0] + 100 + 40, before[1] + 100 + 10, 1);
        dispatcher.pointerMove(before[0] + 100 + 50, before[1] + 100 + 20, 1);
        dispatcher.pointerUp('left');
        assert.equal(m.parent, box);
        assert.notDeepEqual([m.absolute.x, m.absolute.y], before);
    });

    it('a control accepts neither itself nor one of its ancestors', () => {
        const { box, m } = dndScene(-1);
        const inner = new Factory().create(5, 5, 10, 10);
        m.add(inner);
        assert.equal(m.lineage.accepts(m), false);
        assert.equal(inner.lineage.accepts(m), false);
        assert.equal(inner.lineage.accepts(A), false);
        assert.equal(m.lineage.accepts(box), true);
        assert.equal(inner.lineage.add(m), false);
        assert.equal(m.parent, A);
    });
});

describe('Windows: closing, reopening, destroying', () => {
    const shown = form => form.paint.canvas.style.display !== 'none';

    it('closed, it is no longer in the list, its surface is hidden, the mouse goes through it', () => {
        A.close();
        assert.ok(!Core.controls.includes(A));
        assert.equal(shown(A), false);
        dispatcher.pointerMove(...inC, null);
        assert.equal(Core.mousehover.control, null);
        dispatcher.pointerMove(...both, null);
        assert.equal(Core.mousehover.control, B);
    });

    it('the focus is released if it was on it or on one of its children, kept elsewhere', () => {
        Core.focus = c;
        A.close();
        assert.equal(Core.focus, null);
        A.open();
        Core.focus = B;
        A.close();
        assert.equal(Core.focus, B);
    });

    it('the hovered control receives leave, and the hover is empty', () => {
        dispatcher.pointerMove(...inC, null);
        A.close();
        assert.equal(Core.mousehover.control, null);
        assert.deepEqual(calls.c, ['enter', 'leave']);
    });

    it('a pan with the middle button ends: middleUp, then no more dragging', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('middle');
        A.close();
        assert.equal(Core.mouse.middleControl, null);
        dispatcher.pointerMove(inC[0] + 20, inC[1], 4);
        dispatcher.pointerUp('middle');
        assert.deepEqual(calls.c, ['enter', 'middleDown', 'leave', 'middleUp']);
    });

    it('a move with the right button stops', () => {
        A.canMove = true;
        dispatcher.pointerMove(...inA, null);
        dispatcher.pointerDown('right');
        A.close();
        assert.equal(Core.transformation.control, null);
        dispatcher.pointerMove(inA[0] + 50, inA[1] + 30, 2);
        assert.deepEqual([A.inside.x, A.inside.y], [100, 100]);
    });

    it('a dragged control goes back to its place, and the drag and drop is reset', () => {
        c.canDrag = true;
        const before = [c.absolute.x, c.absolute.y];
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(inC[0] + 20, inC[1], 1);
        assert.equal(Core.dragdrop.dragging, true);
        A.close();
        assert.equal(Core.dragdrop.control, null);
        assert.equal(Core.dragdrop.dragging, false);
        assert.deepEqual([c.absolute.x, c.absolute.y], before);
        assert.equal(c.parent, A);
    });

    it('reopened, it comes back to the foreground, shown, reachable, with all its state', () => {
        A.close();
        A.open();
        assert.equal(Core.controls[Core.controls.length - 1], A);
        assert.equal(shown(A), true);
        assert.deepEqual([A.inside.x, A.inside.y, A.size.width, A.size.height], [100, 100, 400, 300]);
        assert.deepEqual(A.children, [c]);
        dispatcher.pointerMove(...both, null);
        assert.equal(Core.mousehover.control, A, 'in the foreground, in front of B');
    });

    it('closing or opening twice changes nothing', () => {
        A.close();
        A.close();
        assert.equal(Core.controls.filter(f => f === A).length, 0);
        A.open();
        A.open();
        assert.equal(Core.controls.filter(f => f === A).length, 1);
    });

    it('destroyed, its surface is released and it can no longer be reopened', () => {
        A.dispose();
        assert.ok(!Core.controls.includes(A));
        assert.equal(A.paint.canvas, null);
        assert.throws(() => A.open(), /disposed/);
        A.dispose();
    });

    it('a window that closes during its update does not prevent the next one from being drawn', () => {
        const order = [];
        for(const form of [A, B]){
            form.paint.clear = () => order.push(form.id + ' clear');
            form.update = () => order.push(form.id + ' update');
            form.draw = () => order.push(form.id + ' draw');
        }
        A.update = () => { order.push('A update'); A.close(); };
        dispatcher.frame();
        assert.deepEqual(order.filter(s => s.startsWith('B')), ['B clear', 'B update', 'B draw']);
    });
});

describe('Windows: being told about the closing', () => {
    const shown = form => form.paint.canvas.style.display !== 'none';
    /** Records the onClosing and onClosed calls of A; closing: the answer of onClosing. */
    function watch(closing = true){
        const log = [];
        A.onClosing = () => { log.push('closing'); return closing; };
        A.onClosed = () => log.push('closed');
        return log;
    }

    it('onClosing refuses: close() returns false, the window stays open, intact', () => {
        const log = watch(false);
        dispatcher.pointerMove(...inC, null);
        Core.focus = c;
        assert.equal(A.close(), false);
        assert.deepEqual(log, ['closing']);
        assert.ok(Core.controls.includes(A));
        assert.equal(shown(A), true);
        assert.equal(Core.focus, c);
        assert.equal(Core.mousehover.control, c);
        assert.deepEqual(calls.c, ['enter'], 'no leave');
    });

    it('onClosing accepts: onClosing is called with the window open, onClosed with it closed, once each', () => {
        const seen = [];
        A.onClosing = () => { seen.push(['closing', Core.controls.includes(A), shown(A)]); return true; };
        A.onClosed = () => seen.push(['closed', Core.controls.includes(A), shown(A)]);
        Core.focus = c;
        assert.equal(A.close(), true);
        assert.deepEqual(seen, [['closing', true, true], ['closed', false, false]]);
        assert.equal(Core.focus, null, 'already released when onClosed is called');
    });

    it('only an explicit false refuses: an onClosing that returns nothing lets it close', () => {
        A.onClosing = () => {};
        assert.equal(A.close(), true);
        assert.ok(!Core.controls.includes(A));
    });

    it('already closed: close() returns false, without any call', () => {
        A.close();
        const log = watch();
        assert.equal(A.close(), false);
        assert.deepEqual(log, []);
    });

    it('dispose() does not ask: never onClosing, onClosed only if it was open', () => {
        const log = watch(false);
        A.dispose();
        assert.deepEqual(log, ['closed']);
        assert.ok(!Core.controls.includes(A));
        const logB = [];
        B.close();
        B.onClosing = () => { logB.push('closing'); return true; };
        B.onClosed = () => logB.push('closed');
        B.dispose();
        assert.deepEqual(logB, []);
    });

    it('close() called from onClosing is ignored: no loop', () => {
        const log = [];
        A.onClosing = () => { log.push('closing'); log.push(A.close()); return true; };
        A.onClosed = () => log.push('closed');
        assert.equal(A.close(), true);
        assert.deepEqual(log, ['closing', false, 'closed']);
    });

    it('dispose() called from onClosing closes the window only once', () => {
        const log = [];
        A.onClosing = () => { log.push('closing'); A.dispose(); return true; };
        A.onClosed = () => log.push('closed');
        assert.equal(A.close(), false, 'already closed by dispose');
        assert.deepEqual(log, ['closing', 'closed']);
        assert.ok(!Core.controls.includes(A));
        assert.equal(A.paint.canvas, null);
    });

    it('open() called from onClosed reopens the window', () => {
        A.onClosed = () => A.open();
        assert.equal(A.close(), true);
        assert.equal(Core.controls[Core.controls.length - 1], A);
        assert.equal(shown(A), true);
    });

    it('open() called from onClosed during dispose() throws, and the surface is released anyway', () => {
        A.onClosed = () => A.open();
        assert.throws(() => A.dispose(), /disposed/);
        assert.ok(!Core.controls.includes(A));
        assert.equal(A.paint.canvas, null);
    });

    it('onClosing throws: the window stays open, and a later close() works', () => {
        A.onClosing = () => { throw new Error('refus'); };
        assert.throws(() => A.close(), /refus/);
        assert.ok(Core.controls.includes(A));
        A.onClosing = () => true;
        assert.equal(A.close(), true);
        assert.ok(!Core.controls.includes(A));
    });
});

describe('Controls: destroying with dispose(), moving with remove()', () => {
    /** A control d in c: page (180..210, 180..210). */
    function withChild(){
        const d = new Factory().create(10, 10, 30, 30);
        d.id = 'd';
        c.add(d);
        calls.d = spy(d);
        return d;
    }
    const inD = [195, 195];

    it('focus on the destroyed control: released, and it no longer receives the keys', () => {
        Core.focus = c;
        c.dispose();
        dispatcher.keyDown({ key: 'x', keyCode: 88, shift: false, ctrl: false, alt: false, meta: false });
        assert.equal(Core.focus, null);
        assert.deepEqual(calls.c, []);
    });

    it('focus on a descendant of the destroyed control: released too', () => {
        const d = withChild();
        Core.focus = d;
        c.dispose();
        assert.equal(Core.focus, null);
    });

    it('focus elsewhere: kept', () => {
        Core.focus = B;
        c.dispose();
        assert.equal(Core.focus, B);
    });

    it('a hovered descendant receives leave, and the hover is empty', () => {
        withChild();
        dispatcher.pointerMove(...inD, null);
        c.dispose();
        assert.equal(Core.mousehover.control, null);
        assert.deepEqual(calls.d, ['enter', 'leave']);
    });

    it('a middle button pan on a descendant ends, then no more dragging', () => {
        withChild();
        dispatcher.pointerMove(...inD, null);
        dispatcher.pointerDown('middle');
        c.dispose();
        dispatcher.pointerMove(inD[0] + 30, inD[1], 4);
        dispatcher.pointerUp('middle');
        assert.deepEqual(calls.d, ['enter', 'middleDown', 'leave', 'middleUp']);
    });

    it('the destroyed control leaves its parent', () => {
        c.dispose();
        assert.equal(c.parent, null);
        assert.ok(!A.children.includes(c));
    });

    it('remove only moves: the control keeps the focus when it changes parent', () => {
        Core.focus = c;
        A.remove(c);
        B.add(c);
        assert.equal(Core.focus, c);
        assert.equal(c.parent, B);
    });

    it('the window, when closing, always releases its descendants', () => {
        const d = withChild();
        Core.focus = d;
        A.close();
        assert.equal(Core.focus, null);
    });
});

describe('Controls outside every window: contains', () => {
    it('never added: no point, without an error', () => {
        const lone = new Factory().create(10, 10, 50, 50);
        assert.equal(lone.contains(20, 20), false);
        Object.assign(Core.mouse, { x: 20, y: 20 });
        assert.equal(lone.containsMouse(), false);
    });

    it('removed with remove: no point, neither for it nor for its descendants', () => {
        const d = new Factory().create(10, 10, 30, 30);
        c.add(d);
        assert.equal(c.contains(...inC), true);
        assert.equal(d.contains(195, 195), true);
        A.remove(c);
        assert.equal(c.contains(...inC), false);
        assert.equal(d.contains(195, 195), false);
    });

    it('destroyed with dispose: no point', () => {
        c.dispose();
        assert.equal(c.contains(...inC), false);
    });

    it('put in another window: it answers according to its new place', () => {
        A.remove(c);
        B.add(c);
        assert.equal(c.form, B);
        assert.equal(c.contains(410, 250), true);
        assert.equal(c.contains(...inC), false);
    });

    it('a window and a displayed control answer as before', () => {
        assert.equal(A.contains(...inA), true);
        assert.equal(A.contains(...outside), false);
        assert.equal(c.contains(...inC), true);
        assert.equal(c.contains(...inA), false);
    });
});

describe('Dispatcher: drop coming from the host', () => {
    /** Records the Drop hooks of a control; drop records the received text too. */
    function hooks(control, log){
        control.drop.enter = () => log.push(control.id + ' enter');
        control.drop.over = () => log.push(control.id + ' over');
        control.drop.leave = () => log.push(control.id + ' leave');
        control.drop.drop = () => log.push(control.id + ' drop ' + Core.dragdrop.data.text);
    }

    it('drop updates the position, gives the text to the target, then forgets it', () => {
        const log = [];
        A.id = 'A'; c.id = 'c'; c.canDrop = true;
        hooks(c, log);
        dispatcher.drop(...inC, { text: 'welcome', files: [] });
        assert.deepEqual([Core.mouse.x, Core.mouse.y], inC);
        assert.equal(Core.mousehover.control, c);
        assert.deepEqual(log, ['c enter', 'c drop welcome']);
        assert.equal(Core.dragdrop.data.text, '');
        assert.equal(Core.dragdrop.target, null);
    });

    it('the target is told when the drag arrives, moves, changes target and leaves the host', () => {
        const log = [];
        A.id = 'A'; c.id = 'c'; A.canDrop = true; c.canDrop = true;
        hooks(A, log); hooks(c, log);
        dispatcher.dropEnter(...inA);
        dispatcher.dropOver(...inA);
        dispatcher.dropOver(...inC);
        dispatcher.dropOver(...outside);
        dispatcher.dropOver(...inC);
        dispatcher.dropLeave();
        assert.deepEqual(log, ['A enter', 'A over', 'A over', 'A leave', 'c enter', 'c over', 'c leave', 'c enter', 'c over', 'c leave']);
    });

    it('without a target under the mouse, the drop tells nobody', () => {
        const log = [];
        hooks(A, log); hooks(c, log);
        dispatcher.dropOver(...inC);
        dispatcher.drop(...inC, { text: 'perdu', files: [] });
        assert.deepEqual(log, []);
        assert.equal(Core.dragdrop.data.text, '');
    });

    it('a drop without readable data (null) keeps the previous data', () => {
        dispatcher.drop(...inC, null);
        assert.equal(Core.dragdrop.data.text, '');
    });
});

describe('Dispatcher: frame', () => {
    it('a window destroyed during an update is no longer drawn, and nothing throws', () => {
        let draws = 0;
        A.tick = () => { A.dispose(); B.dispose(); };
        A.draw = B.draw = () => draws++;
        dispatcher.frame();
        assert.deepEqual([draws, Core.controls.length], [0, 0]);
    });

    it('frame clears, updates then draws each window, in order', () => {
        const order = [];
        for(const form of [A, B]){
            form.paint.clear = () => order.push(form.id + ' clear');
            form.update = () => order.push(form.id + ' update');
            form.draw = () => order.push(form.id + ' draw');
        }
        dispatcher.frame();
        assert.deepEqual(order, ['A clear', 'A update', 'A draw', 'B clear', 'B update', 'B draw']);
    });
});

describe('Dispatcher: the left release away from the control of the press', () => {
    it('leftUpOutside tells the control of the press, after the leftUp of the other; not when released on itself', async () => {
        const { createForm, createControl } = await import('./helpers.js');
        const { Dispatcher } = await import('../dispatcher.js');
        const form = createForm();
        const dispatcher = new Dispatcher();
        const calls = [];
        const [a, b] = [createControl(form, 'a', 0, 0, 100, 100), createControl(form, 'b', 200, 0, 100, 100)];
        for(const control of [a, b]) for(const name of ['leftUp', 'leftUpOutside', 'click']) control.mouse[name] = () => calls.push(control.id + ' ' + name);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerUp('left', 150, 100);
        assert.deepEqual(calls.splice(0), ['a leftUp', 'a click']);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(350, 100, 1);
        dispatcher.pointerUp('left', 350, 100);
        assert.deepEqual(calls.splice(0), ['b leftUp', 'a leftUpOutside']);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(5, 5, 1);
        dispatcher.pointerUp('left', 5, 5);
        assert.deepEqual(calls.splice(0), ['a leftUpOutside'], 'released outside every window');
    });
});
