/**
 * Snap (Editor/snap.js): a control that is designed sticks to its neighbours and to its parent while the mouse
 * moves or resizes it, and a guide shows what it is stuck to.
 *
 * The window is at (100, 50) in the page, 600 × 400, borders of 10: its inside is 580 × 380. In it: a at
 * (100, 100), 100 × 40; b at (450, 100), 60 × 40; item at (300, 200), 80 × 30, which is moved. The right button grabs.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Snap } from '../Editor/snap.js';
import { createForm, createControl, inside } from './helpers.js';

let form, a, b, item, dispatcher, snap;
function scene(){
    form = createForm({ selecting: true });
    a = createControl(form, 'a', 100, 100, 100, 40);
    b = createControl(form, 'b', 450, 100, 60, 40);
    item = createControl(form, 'item', 300, 200, 80, 30, { canMove: true, canResize: true });
    dispatcher = new Dispatcher();
    snap = new Snap(Core);
}
/** Grabs item by its middle and holds it where the mouse would put it at (x, y) in its parent. */
function hold(x, y){
    const from = [110 + item.inside.x + 40, 60 + item.inside.y + 15];
    dispatcher.pointerMove(...from, 0);
    dispatcher.pointerDown('right');
    dispatcher.pointerMove(from[0] + x - item.inside.x, from[1] + y - item.inside.y, 2);
}
const release = () => dispatcher.pointerUp('right');
/** Grabs the right edge of item, 2 pixels inside, and holds it by this many pixels to the right. */
function pull(dx){
    const from = [110 + item.inside.x + item.size.width - 2, 60 + item.inside.y + 15];
    dispatcher.pointerMove(...from, 0);
    dispatcher.pointerDown('right');
    dispatcher.pointerMove(from[0] + dx, from[1], 2);
}

describe('Snap: a control that is moved sticks to its neighbours', () => {
    it('is set on its desktop, and leaves it when it is disposed', () => {
        scene();
        assert.deepEqual([Core.snap, snap.enabled, snap.distance], [snap, true, 6]);
        snap.dispose();
        assert.equal(Core.snap, null);
        Core.reset();
        assert.equal(Core.snap, null);
    });
    it('an edge that comes close to the same edge of a neighbour takes its place; a guide runs along both', () => {
        scene();
        hold(104, 200);
        assert.deepEqual(inside(item), [100, 200]);
        // In the window: a is at (110, 110), item at (110, 210), 30 high.
        assert.deepEqual(snap.guides(form), [{ x1: 110, y1: 110, x2: 110, y2: 240 }]);
        release();
        assert.deepEqual([inside(item), snap.guides(form)], [[100, 200], []]);
    });
    it('farther than its distance, the control goes where the mouse puts it', () => {
        scene();
        // At 130: its edges are at 130 and 210, its middle at 170; the nearest line, the right edge of a (200), is 10 away.
        hold(130, 200);
        assert.deepEqual([inside(item), snap.guides(form)], [[130, 200], []]);
        release();
        snap.distance = 10;
        // Its right edge is now close enough to that of a; and its top to the middle of its parent (190).
        hold(130, 200);
        assert.deepEqual(inside(item), [120, 190]);
    });
    it('a right edge sticks to a left edge, and a middle to a middle', () => {
        scene();
        // The right edge of item (x + 80) near the left edge of b (450).
        hold(367, 200);
        assert.deepEqual(inside(item), [370, 200]);
        release();
        // The middle of item (x + 40) near the middle of a (150).
        hold(113, 200);
        assert.deepEqual(inside(item), [110, 200]);
        assert.deepEqual(snap.guides(form), [{ x1: 160, y1: 110, x2: 160, y2: 240 }]);
    });
    it('both ways at once, and to the inside of its parent: its edges and its middle', () => {
        scene();
        // The middle of the parent is at 290: item, 80 wide, is centred at 250. Its top is at 0.
        hold(247, 4);
        assert.deepEqual(inside(item), [250, 0]);
        assert.deepEqual(snap.guides(form), [{ x1: 300, y1: 10, x2: 300, y2: 390 }, { x1: 10, y1: 10, x2: 590, y2: 10 }]);
    });
    it('the nearest line wins', () => {
        scene();
        // At 196, the left edge is 4 from the right edge of a (200); at 153, 3 from its middle (150): the middle of item is then nearer to nothing.
        hold(196, 200);
        assert.deepEqual(inside(item), [200, 200]);
    });
    it('a neighbour that is hidden counts for nothing', () => {
        scene();
        a.visible = false;
        hold(104, 200);
        assert.deepEqual([inside(item), snap.guides(form)], [[104, 200], []]);
    });
    it('free with Alt held down, or when it is switched off', () => {
        scene();
        Core.modifiers.alt = true;
        hold(104, 200);
        assert.deepEqual([inside(item), snap.guides(form)], [[104, 200], []]);
        release();
        Core.modifiers.alt = false;
        snap.enabled = false;
        hold(103, 200);
        assert.deepEqual(inside(item), [103, 200]);
        release();
        snap.enabled = true;
        hold(104, 200);
        assert.deepEqual(inside(item), [100, 200]);
    });
    it('only what is designed sticks: not the controls of a window that selects nothing', () => {
        scene();
        form.selecting = false;
        hold(104, 200);
        assert.deepEqual([inside(item), snap.guides(form)], [[104, 200], []]);
    });
    it('the control still stays inside its parent', () => {
        scene();
        hold(-20, 200);
        assert.deepEqual(inside(item), [0, 200]);
    });
});

describe('Snap: an edge that is pulled, and the guides that are drawn', () => {
    it('the right edge that is pulled sticks to the left edge of a neighbour', () => {
        scene();
        // The right edge of item is at 380; pulled to 444, it takes the place of the left edge of b: 450.
        pull(66);
        assert.deepEqual([inside(item), item.size.width, item.size.height], [[300, 200], 150, 30]);
        assert.deepEqual(snap.guides(form), [{ x1: 460, y1: 110, x2: 460, y2: 240 }]);
        release();
        assert.deepEqual([item.size.width, snap.guides(form)], [150, []]);
    });
    it('farther, or with Alt, the edge goes where the mouse puts it', () => {
        scene();
        pull(62);
        assert.equal(item.size.width, 140);
        release();
        // With Alt, even 4 pixels from the left edge of b.
        scene();
        Core.modifiers.alt = true;
        pull(68);
        assert.equal(item.size.width, 146);
        Core.modifiers.alt = false;
    });
    it('the window draws the guides during the gesture, in the colour of the snap, and no more after', () => {
        scene();
        const lines = () => { form.paint.calls = []; dispatcher.frame(); return form.paint.named('drawLine').filter(call => call[4] === snap.color); };
        assert.deepEqual(lines(), []);
        hold(104, 200);
        assert.deepEqual(lines(), [[110.5, 110, 110.5, 240, snap.color, 1]]);
        release();
        assert.deepEqual(lines(), []);
        hold(247, 4);
        assert.deepEqual(lines(), [[300.5, 10, 300.5, 390, snap.color, 1], [10, 10.5, 590, 10.5, snap.color, 1]]);
    });
    it('without a snap, the desktop moves and draws as before', () => {
        scene();
        snap.dispose();
        hold(104, 200);
        dispatcher.frame();
        assert.deepEqual(inside(item), [104, 200]);
    });
});
