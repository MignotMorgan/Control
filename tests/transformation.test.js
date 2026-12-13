/**
 * Moving, resizing, scaling (transformation.js, and the window versions in form.js).
 *
 * The window is at (100, 50) in the page, 600 × 400, borders of 10; item is at (20, 30) in its
 * inside, so at (30, 40) in the window and at (130, 90) in the page, 200 × 150.
 * The gestures go through the Dispatcher, like those of a user: the right button grabs.
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../dispatcher.js';
import { Factory } from '../factory.js';
import { createForm, createControl, box, inside } from './helpers.js';

let form, item, dispatcher;
function scene(){
    form = createForm();
    item = createControl(form, 'item', 20, 30, 200, 150);
    dispatcher = new Dispatcher();
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });

/** Presses the right button at from, goes through the next points, releases at the last one (positions in the page). */
function drag(from, ...points){
    dispatcher.pointerMove(...from, 0);
    dispatcher.pointerDown('right');
    for(const point of points) dispatcher.pointerMove(...point, 2);
    dispatcher.pointerUp('right');
}
function near(actual, expected){
    assert.equal(actual.length, expected.length);
    actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-9, `${actual} instead of ${expected}`));
}

describe('Move: placing a control', () => {
    it('to gives the position in the window, and deduces the one in the parent', () => {
        item.Move.to(100, 90);
        assert.deepEqual(box(item), [100, 90, 200, 150]);
        assert.deepEqual(inside(item), [90, 80]);
    });
    it('the descendants follow, without changing place in their parent', () => {
        const child = createControl(item, 'child', 5, 6, 60, 50);
        const grandchild = createControl(child, 'grandchild', 2, 3, 30, 25);
        item.Move.to(100, 90);
        assert.deepEqual(box(child), [115, 106, 60, 50]);
        assert.deepEqual(box(grandchild), [127, 119, 30, 25]);
        assert.deepEqual([inside(child), inside(grandchild)], [[5, 6], [2, 3]]);
    });
    it('without a parent, the position is the one the control will take in the next one', () => {
        const alone = createControl(null, 'alone', 0, 0, 50, 50);
        alone.Move.toIn(40, 30);
        assert.deepEqual(inside(alone), [40, 30]);
        form.add(alone);
        assert.deepEqual(box(alone), [50, 40, 50, 50]);
    });
    it('toIn keeps the control inside the parent', () => {
        item.Move.toIn(1000, 1000);
        assert.deepEqual(box(item), [390, 240, 200, 150]);
        item.Move.toIn(-1000, -1000);
        assert.deepEqual(box(item), [10, 10, 200, 150]);
    });
    it('toIn puts a control larger than its parent at the top left', () => {
        const big = createControl(form, 'big', 0, 0, 900, 900);
        big.Move.toIn(-200, 50);
        assert.deepEqual(box(big), [10, 10, 900, 900]);
    });
    it('moving a window moves its surface; its children keep their place in it', () => {
        form.Move.to(300, 200);
        assert.deepEqual(inside(form), [300, 200]);
        assert.deepEqual(form.Paint.named('move'), [[300, 200]]);
        assert.deepEqual(box(item), [30, 40, 200, 150]);
    });
});

describe('Move: with the mouse', () => {
    it('the control follows the mouse from the grabbed point', () => {
        item.canMove = true;
        drag([150, 110], [190, 140]);
        assert.deepEqual(box(item), [70, 70, 200, 150]);
    });
    it('it does not leave an ordinary parent', () => {
        item.canMove = true;
        drag([150, 110], [5000, 5000]);
        assert.deepEqual(box(item), [390, 240, 200, 150]);
    });
    it('it can leave a parent that cuts what exceeds (clip)', () => {
        form.clip = true;
        item.canMove = true;
        drag([150, 110], [50, 110]);
        assert.deepEqual(box(item), [-70, 40, 200, 150]);
    });
    it('a fixed control passes the gesture to its parent', () => {
        item.canMove = true;
        const child = createControl(item, 'child', 10, 10, 60, 50);
        drag([165, 125], [175, 125]);
        assert.deepEqual(box(item), [40, 40, 200, 150]);
        assert.deepEqual(inside(child), [10, 10]);
    });
    it('nothing that can be moved: nothing moves', () => {
        drag([150, 110], [190, 140]);
        assert.deepEqual(box(item), [30, 40, 200, 150]);
        assert.deepEqual(inside(form), [100, 50]);
    });
});

describe('Move.scroll: scrolling the children', () => {
    // The visible inside of item measures 180 × 130.
    it('scrolls to the end of the content, and comes back to the start', () => {
        item.clip = true;
        const long = createControl(item, 'long', 0, 0, 400, 300);
        item.Move.scroll(-30, -50);
        assert.deepEqual(inside(long), [-30, -50]);
        item.Move.scroll(-5000, -5000);
        assert.deepEqual(inside(long), [180 - 400, 130 - 300]);
        item.Move.scroll(5000, 5000);
        assert.deepEqual(inside(long), [0, 0]);
    });
    it('a content that fits does not scroll', () => {
        item.clip = true;
        const child = createControl(item, 'child', 10, 10, 60, 50);
        item.Move.scroll(-30, -50);
        item.Move.scroll(30, 50);
        assert.deepEqual(inside(child), [10, 10]);
    });
    it('without clip, nothing scrolls', () => {
        const child = createControl(item, 'child', 10, 10, 60, 50);
        item.Size.height = 40;
        item.Move.scroll(0, -20);
        assert.deepEqual(inside(child), [10, 10]);
    });
});

// In the page, the edges of item are x = 130 and 330, y = 90 and 240.
describe('Resize: with the mouse', () => {
    it('each edge follows the mouse, the opposite edge does not move', () => {
        const cases = [
            [[328, 160], [400, 160], [30, 40, 270, 150]],      // right
            [[200, 238], [200, 300], [30, 40, 200, 210]],      // bottom
            [[132, 160], [150, 160], [50, 40, 180, 150]],      // left
            [[200, 92], [200, 70], [30, 20, 200, 170]],        // top
            [[328, 238], [400, 300], [30, 40, 270, 210]],      // bottom right corner
            [[132, 92], [150, 70], [50, 20, 180, 170]]         // top left corner
        ];
        for(const [from, to, expected] of cases){
            scene();
            item.canResize = true;
            drag(from, to);
            assert.deepEqual(box(item), expected);
        }
    });
    it('it stops at the edges of the parent', () => {
        item.canResize = true;
        drag([328, 238], [5000, 5000]);
        assert.deepEqual(box(item), [30, 40, 560, 350]);
        scene();
        item.canResize = true;
        drag([132, 92], [-5000, -5000]);
        assert.deepEqual(box(item), [10, 10, 220, 180]);
    });
    it('it keeps enough to show its inside: its borders plus one pixel', () => {
        item.canResize = true;
        drag([328, 238], [-5000, -5000]);
        assert.deepEqual(box(item), [30, 40, 21, 21]);
        scene();
        item.canResize = true;
        drag([132, 92], [5000, 5000]);
        assert.deepEqual(box(item), [209, 169, 21, 21]);
    });
    it('without clip, it does not cut its children', () => {
        item.canResize = true;
        createControl(item, 'child', 50, 40, 60, 50);
        drag([328, 238], [-5000, -5000]);
        assert.deepEqual(box(item), [30, 40, 130, 110]);
        scene();
        item.canResize = true;
        createControl(item, 'child', 50, 40, 60, 50);
        drag([132, 92], [5000, 5000]);
        assert.deepEqual(box(item), [100, 80, 130, 110]);
    });
    it('with clip, it can become smaller than its children', () => {
        item.canResize = true;
        item.clip = true;
        const child = createControl(item, 'child', 50, 40, 60, 50);
        drag([328, 160], [200, 160]);
        assert.deepEqual(box(item), [30, 40, 70, 150]);
        assert.deepEqual([inside(child), child.Size.width], [[50, 40], 60]);
    });
    it('with clip, a quick gesture stops at the smallest size: its borders plus two pixels', () => {
        item.canResize = true;
        item.clip = true;
        drag([328, 238], [-5000, -5000]);
        assert.deepEqual(box(item), [30, 40, 22, 22]);
        scene();
        item.canResize = true;
        item.clip = true;
        drag([132, 92], [5000, 5000]);
        assert.deepEqual(box(item), [208, 168, 22, 22]);
    });
    it('to tells the children', () => {
        const child = createControl(item, 'child', 10, 10, 60, 50);
        let calls = 0;
        child.Resize.parentResize = () => calls++;
        item.Resize.to(120, 110);
        assert.deepEqual([box(item), calls], [[30, 40, 120, 110], 1]);
    });
});

describe('Resize: a window', () => {
    it('by the left and the top: the window and its surface move and change size', () => {
        form.canResize = true;
        drag([102, 52], [150, 80]);
        assert.deepEqual([inside(form), box(form)], [[150, 80], [0, 0, 550, 370]]);
        assert.deepEqual(form.Paint.named('move').at(-1), [150, 80]);
        assert.deepEqual(form.Paint.named('resize').at(-1), [550, 370]);
    });
    it('it keeps a size that can still be grabbed', () => {
        form.canResize = true;
        drag([698, 448], [-5000, -5000]);
        assert.deepEqual([inside(form), box(form)], [[100, 50], [0, 0, 21, 21]]);
    });
});

describe('Scale: scaling', () => {
    it('the size, the borders, the children and their places follow the same ratio', () => {
        const child = createControl(item, 'child', 50, 40, 60, 50);
        item.Scale.to(2, 0.5);
        assert.deepEqual(box(item), [30, 40, 400, 75]);
        assert.deepEqual({ ...item.Border }, { top: 5, right: 20, bottom: 5, left: 20 });
        assert.deepEqual(inside(child), [100, 20]);
        assert.deepEqual(box(child), [150, 65, 120, 25]);
        assert.deepEqual({ ...child.Border }, { top: 5, right: 20, bottom: 5, left: 20 });
    });
    it('with the mouse, by the right then by the left', () => {
        item.canResize = true;
        item.canScale = true;
        const child = createControl(item, 'child', 50, 40, 60, 50);
        drag([328, 160], [430, 160]);
        near(box(item), [30, 40, 300, 150]);
        near(box(child), [30 + 15 + 75, 90, 90, 50]);
        drag([132, 160], [280, 160]);
        near(box(item), [180, 40, 150, 150]);
        near(box(child), [180 + 7.5 + 37.5, 90, 45, 50]);
    });
    it('a window scales its surface too', () => {
        form.canResize = true;
        form.canScale = true;
        drag([102, 250], [400, 250]);
        near([...inside(form), ...box(form)], [400, 50, 0, 0, 300, 400]);
        near(form.Paint.named('move').at(-1), [400, 50]);
        near(form.Paint.named('resize').at(-1), [300, 400]);
        near([...inside(item), item.Size.width], [10, 30, 100]);
    });
    it('minimumScale refuses a ratio that would make the control or a descendant disappear', () => {
        const child = createControl(item, 'child', 50, 40, 10, 50);
        assert.deepEqual(item.Scale.minimumScale({ width: 0.5, height: 0.5 }), { width: 0.5, height: 0.5 });
        assert.deepEqual(item.Scale.minimumScale({ width: 0.1, height: 0.5 }), { width: 1, height: 0.5 });
        assert.deepEqual(child.Scale.minimumScale({ width: 0.5, height: 0.01 }), { width: 0.5, height: 1 });
    });
    it('minimumScale does not change the ratio it receives', () => {
        const ratio = { width: 0.001, height: 1 };
        item.Scale.minimumScale(ratio);
        assert.deepEqual(ratio, { width: 0.001, height: 1 });
    });
});

describe('Transformation: the parts of a control without a window', () => {
    it('placing, sizing and scaling work before being added', () => {
        const alone = new Factory().create(5, 5, 100, 80);
        alone.Move.to(10, 20);
        alone.Resize.to(50, 40);
        alone.Scale.to(2, 2);
        alone.Scale.moveToScale(7, 8);
        assert.deepEqual([box(alone), inside(alone)], [[7, 8, 100, 80], [7, 8]]);
    });
});
