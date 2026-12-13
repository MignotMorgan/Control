/**
 * The finger, seen from the dispatcher: the long press that counts as the right button, the edges easier
 * to grab, the interrupted gesture. Without a browser: runtime.test.js checks the events.
 *
 * The window is at (100, 50), 600 × 400, borders of 10. In the page, control c is at (210, 160), 200 × 160.
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { createForm, createControl, box } from './helpers.js';

let form, c, calls, dispatcher;
function scene(){
    form = createForm();
    c = createControl(form, 'c', 100, 100, 200, 160);
    calls = [];
    for(const name of ['leftDown', 'leftUp', 'rightDown', 'rightUp', 'leave']) c.mouse[name] = () => calls.push(name);
    dispatcher = new Dispatcher();
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });
/** A finger held at (x, y) long enough. */
function hold(x, y){
    dispatcher.pointerDown('left', x, y);
    return dispatcher.longPress();
}
const slide = (x, y) => dispatcher.pointerMove(x, y, 2);

describe('Long press: moving', () => {
    it('the control follows the finger', () => {
        c.canMove = true;
        assert.equal(hold(310, 240), true);
        slide(330, 250);
        assert.deepEqual(box(c), [130, 120, 200, 160]);
        assert.deepEqual(calls, ['leftDown', 'leftUp', 'rightDown']);
    });

    it('a control that cannot be moved has its window moved', () => {
        form.canMove = true;
        hold(310, 240); slide(330, 250);
        assert.deepEqual([form.inside.x, form.inside.y], [120, 60]);
    });

    it('a drag and drop control receives neither click nor drop, and moves', () => {
        c.canMove = true; c.canDrag = true; form.canDrop = true;
        assert.equal(hold(310, 240), true);
        assert.deepEqual([calls, Core.dragdrop.control], [['rightDown'], null]);
        slide(330, 250); dispatcher.pointerUp('right', 330, 250);
        assert.deepEqual(box(c), [130, 120, 200, 160]);
        assert.deepEqual(calls, ['rightDown', 'rightUp']);
    });

    it('nothing changes outside every control, without a press, or during a drag and drop', () => {
        assert.equal(dispatcher.longPress(), false);
        assert.equal(hold(5000, 5000), false);
        assert.equal(Core.mouse.left, true);
        dispatcher.pointerUp('left');
        c.canDrag = true;
        dispatcher.pointerDown('left', 310, 240); dispatcher.pointerMove(330, 240, 1);
        assert.equal(dispatcher.longPress(), false);
        assert.deepEqual([Core.dragdrop.dragging, Core.mouse.right], [true, false]);
    });
});

describe('Long press: resizing', () => {
    it('the edge is grabbed from 20 pixels away, and keeps its distance to the finger', () => {
        c.canResize = true;
        hold(395, 240);                       // the right edge is at 410
        assert.equal(Core.transformation.resize, true);
        slide(395, 240);
        assert.deepEqual(box(c), [110, 110, 200, 160], 'without a move, nothing jumps');
        slide(425, 240);
        assert.deepEqual(box(c), [110, 110, 230, 160]);
    });

    it('the four edges', () => {
        for(const [x, y, expected] of [[225, 240, [120, 110, 190, 160]], [395, 240, [110, 110, 210, 160]], [310, 175, [110, 115, 200, 155]], [310, 305, [110, 110, 200, 165]]]){
            scene(); c.canResize = true;
            hold(x, y); slide(x + 10, y + 5);
            assert.deepEqual(box(c), expected);
        }
    });

    it('the window too, by a corner', () => {
        form.canResize = true;
        hold(112, 62); slide(102, 57);
        assert.deepEqual([form.inside.x, form.inside.y, form.size.width, form.size.height], [90, 45, 610, 405]);
        scene(); form.canResize = true;
        hold(688, 438); slide(698, 443);
        assert.deepEqual([form.inside.x, form.inside.y, form.size.width, form.size.height], [100, 50, 610, 405]);
    });

    it('a small control keeps a middle to be moved by', () => {
        const small = createControl(form, 'small', 400, 100, 40, 40, { canMove: true, canResize: true });
        hold(530, 180);
        assert.deepEqual([Core.transformation.control, Core.transformation.resize], [small, false]);
    });

    it('the mouse keeps its 5 pixel edge, and the edge comes under it, even after a long press', () => {
        c.canResize = true;
        hold(395, 240); dispatcher.pointerUp('right', 395, 240);
        dispatcher.pointerMove(395, 240, 0);
        assert.equal(Core.transformation.right, false);
        dispatcher.pointerDown('right', 407, 240); slide(420, 240);
        assert.deepEqual(box(c), [110, 110, 210, 160]);
    });
});

describe('Interrupted gesture and lifted finger', () => {
    it('a control grabbed but not yet dragged receives no click', () => {
        c.canDrag = true;
        dispatcher.pointerDown('left', 310, 240); dispatcher.pointerCancel();
        assert.deepEqual([calls, Core.mouse.left, Core.dragdrop.control], [[], false, null]);
    });

    it('a control removed while it is dragged does not come back', () => {
        c.canDrag = true;
        dispatcher.pointerDown('left', 310, 240); dispatcher.pointerMove(330, 240, 1);
        form.lineage.remove(c);
        dispatcher.pointerCancel();
        assert.deepEqual([c.form, Core.dragdrop.control, Core.mouse.left], [null, null, false]);
    });

    it('pointerLeave: the hovered control is left only once', () => {
        dispatcher.pointerMove(310, 240, 0);
        dispatcher.pointerLeave(); dispatcher.pointerLeave();
        assert.deepEqual([calls, Core.mousehover.control], [['leave'], null]);
    });
});
