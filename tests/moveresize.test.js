/**
 * onMove and onResize, which report what the user does, and minWidth and minHeight, which hold the user back.
 *
 * The window is at (100, 50) in the page, 600 × 400, borders of 10; item is at (30, 40) in the window,
 * so at (130, 90) in the page, 200 × 150. The right button grabs.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactorySplitter } from '../Controls/controlsplitter.js';
import { PaintRecorder, createForm, createControl, box, inside } from './helpers.js';

class FactoryWindowRecorder extends FactoryWindow {
    createPaint(){ return new PaintRecorder(); }
}

let form, item, dispatcher, log;
function listen(control){
    control.onMove = () => log.push(control.id + ' move');
    control.onResize = () => log.push(control.id + ' resize');
}
function scene(){
    form = createForm();
    item = createControl(form, 'item', 20, 30, 200, 150);
    dispatcher = new Dispatcher();
    log = [];
    listen(form);
    listen(item);
}
function drag(from, ...points){
    dispatcher.pointerMove(...from, 0);
    dispatcher.pointerDown('right');
    for(const point of points) dispatcher.pointerMove(...point, 2);
    dispatcher.pointerUp('right');
}

describe('onMove and onResize', () => {
    it('onMove is called at each step of a move by the user, and only when the place changes', () => {
        scene();
        item.canMove = true;
        drag([150, 110], [190, 140], [190, 140], [200, 140]);
        assert.deepEqual(log, ['item move', 'item move']);
        log = [];
        drag([200, 140]);
        assert.deepEqual(log, [], 'a press without a move');
        drag([200, 140], [5000, 5000], [6000, 6000]);
        assert.deepEqual(log, ['item move'], 'stopped by its parent: it no longer moves');
    });
    it('onResize alone by the right or the bottom edge; onMove too by the left or the top edge', () => {
        scene();
        item.canResize = true;
        drag([328, 160], [400, 160]);
        assert.deepEqual(log.splice(0), ['item resize']);
        drag([132, 160], [150, 160]);
        assert.deepEqual(log.splice(0), ['item move', 'item resize']);
        assert.deepEqual(box(item), [50, 40, 250, 150]);
    });
    it('a place or a size written by the code calls nothing', () => {
        scene();
        item.move.to(80, 80);
        item.resize.to(50, 50);
        form.move.to(0, 0);
        form.resize.to(300, 300);
        assert.deepEqual(log, []);
    });
    it('a fixed control passes the gesture to its parent, which is the one told', () => {
        scene();
        form.canMove = true;
        drag([150, 110], [190, 140]);
        assert.deepEqual([log, inside(form)], [['form move'], [140, 80]]);
    });
    it('a window: moved, resized, and scaled', () => {
        scene();
        form.canResize = true;
        drag([698, 250], [650, 250]);
        assert.deepEqual(log.splice(0), ['form resize']);
        drag([102, 52], [150, 80]);
        assert.deepEqual(log.splice(0), ['form move', 'form resize']);
        scene();
        item.canResize = true;
        item.canScale = true;
        drag([328, 160], [400, 160]);
        assert.deepEqual(log, ['item resize']);
    });
    it('an event that throws does not leave the resize locked', () => {
        scene();
        item.canResize = true;
        item.onResize = () => { throw new Error('refused'); };
        dispatcher.pointerMove(328, 160, 0);
        dispatcher.pointerDown('right');
        assert.throws(() => dispatcher.pointerMove(400, 160, 2), /refused/);
        item.onResize = () => log.push('again');
        dispatcher.pointerMove(420, 160, 2);
        assert.deepEqual([log, item.size.width], [['again'], 290]);
        dispatcher.pointerUp('right');
    });
});

describe('minWidth and minHeight', () => {
    it('the mouse does not make a control smaller, by any edge; 0 by default', () => {
        scene();
        assert.deepEqual([item.minWidth, item.minHeight, form.minWidth, form.minHeight], [0, 0, 0, 0]);
        Object.assign(item, { canResize: true, minWidth: 120, minHeight: 90 });
        drag([328, 238], [0, 0]);
        assert.deepEqual(box(item), [30, 40, 120, 90]);
        drag([32, 42].map((value, i) => value + [100, 50][i]), [5000, 5000]);
        assert.deepEqual(box(item), [30, 40, 120, 90], 'by the top left corner: nothing moves');
    });
    it('a minimum too small does not go under its borders and what it takes to grab the edges', () => {
        scene();
        Object.assign(item, { canResize: true, minWidth: 3, minHeight: 3 });
        drag([328, 238], [0, 0]);
        assert.deepEqual(box(item), [30, 40, 21, 21], "its borders of 10, and one pixel inside");
    });
    it('a window too', () => {
        scene();
        Object.assign(form, { canResize: true, minWidth: 300, minHeight: 200 });
        drag([698, 448], [-5000, -5000]);
        assert.deepEqual([inside(form), box(form)], [[100, 50], [0, 0, 300, 200]]);
        drag([102, 52], [5000, 5000]);
        assert.deepEqual([inside(form), box(form)], [[100, 50], [0, 0, 300, 200]]);
    });
    it('the code is not held back', () => {
        scene();
        item.minWidth = 120;
        item.resize.to(40, 40);
        assert.deepEqual(box(item), [30, 40, 40, 40]);
    });
    it('a scaled control stops at its minimum too', () => {
        scene();
        Object.assign(item, { canResize: true, canScale: true, minWidth: 100 });
        drag([328, 160], [0, 160]);
        assert.ok(Math.abs(item.size.width - 100) < 1e-9, String(item.size.width));
    });
});

describe('The standard window and the splitter', () => {
    it('the window: its title bar calls onMove; the maximise button calls both; maximize() by the code, nothing', () => {
        Core.reset();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        const w = Object.assign(new FactoryWindowRecorder().create(100, 50, 400, 300), { id: 'w' });
        dispatcher = new Dispatcher();
        log = [];
        listen(w);
        assert.deepEqual([w.minWidth, w.minHeight], [160, 80]);
        dispatcher.pointerDown('left', 200, 60);
        dispatcher.pointerMove(230, 100, 1);
        dispatcher.pointerUp('left', 230, 100);
        assert.deepEqual(log.splice(0), ['w move']);
        // The maximise button: the second from the right, in the title bar.
        const at = [130 + 400 - 46 - 23, 106];
        dispatcher.pointerDown('left', ...at);
        dispatcher.pointerUp('left', ...at);
        assert.deepEqual([log.splice(0), w.maximized], [['w move', 'w resize'], true]);
        w.restore();
        w.maximize();
        dispatcher.frame();
        assert.deepEqual(log, []);
        w.restore();
        // Its minimum, by the left button on its right edge.
        dispatcher.pointerDown('left', 529, 250);
        dispatcher.pointerMove(0, 250, 1);
        dispatcher.pointerUp('left', 0, 250);
        assert.deepEqual([w.size.width, log], [160, ['w resize']]);
        delete Core.area;
    });
    it('the splitter calls the onResize of the control it resizes, and respects its minimum', () => {
        form = createForm();
        dispatcher = new Dispatcher();
        log = [];
        const panel = createControl(form, 'panel', 0, 0, 100, 100, { dock: 'left', minWidth: 70 });
        listen(panel);
        const splitter = Object.assign(new FactorySplitter().create(), { dock: 'left' });
        splitter.onChange = () => log.push('change');
        form.add(splitter);
        dispatcher.frame();
        dispatcher.pointerDown('left', 212, 200);
        dispatcher.pointerMove(120, 200, 1);
        dispatcher.pointerUp('left', 120, 200);
        assert.deepEqual([panel.size.width, log], [70, ['panel resize', 'change']]);
    });
});
