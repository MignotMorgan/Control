/** The splitter (ControlSplitter): a docked bar that resizes the docked control before it. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../dispatcher.js';
import { FactorySplitter } from '../Controls/controlsplitter.js';
import { createForm, createControl, box } from './helpers.js';

// The window is at (100, 50), 600 × 400, borders of 10: its inside is 580 × 380, from (110, 60) in the page.
let form, dispatcher, panel, splitter, rest, changes;
function scene(dock = 'left', flags = {}){
    form = createForm();
    dispatcher = new Dispatcher();
    panel = createControl(form, 'panel', 0, 0, 100, 100, { dock });
    splitter = Object.assign(new FactorySplitter().create(), { id: 'splitter', dock, ...flags });
    form.add(splitter);
    rest = createControl(form, 'rest', 0, 0, 10, 10, { dock: 'fill' });
    changes = 0;
    splitter.onChange = () => changes++;
    dispatcher.frame();
}
// Away from the bar, it follows the mouse at each frame, like the thumb of a scroll bar.
function moveTo(x, y){
    dispatcher.pointerMove(x, y, 1);
    dispatcher.frame();
}
function drag(from, to){
    dispatcher.pointerDown('left', ...from);
    moveTo(...to);
    dispatcher.pointerUp('left', ...to);
    dispatcher.frame();
}

describe('ControlSplitter', () => {
    it('docked after a panel, it is a bar of five pixels along it', () => {
        scene();
        assert.deepEqual(box(splitter), [110, 10, 5, 380]);
        assert.deepEqual(box(rest), [115, 10, 475, 380]);
        assert.equal(splitter.resized(), panel);
        assert.equal(dispatcher.pointerMove(212, 200, 0), 'ew-resize');
    });
    it('dragged, it resizes the panel, and the docking lays out the rest', () => {
        scene();
        drag([212, 200], [262, 300]);
        assert.deepEqual(box(panel), [10, 10, 150, 380]);
        assert.deepEqual(box(splitter), [160, 10, 5, 380]);
        assert.deepEqual(box(rest), [165, 10, 425, 380]);
        assert.equal(changes, 1);
        dispatcher.pointerMove(400, 200, 0);
        dispatcher.frame();
        assert.equal(panel.size.width, 150, 'released: nothing follows any more');
    });
    it('the rest is laid out at once, without waiting for the next frame', () => {
        scene();
        dispatcher.pointerDown('left', 212, 200);
        dispatcher.pointerMove(262, 300, 1);
        dispatcher.pointerUp('left', 262, 300);
        assert.deepEqual([box(panel), box(splitter), box(rest)], [[10, 10, 150, 380], [160, 10, 5, 380], [165, 10, 425, 380]]);
    });
    it('it follows the mouse outside the bar, between min and max, and never leaves its parent', () => {
        scene('left', { min: 60, max: 300 });
        dispatcher.pointerDown('left', 212, 200);
        moveTo(50, 200);
        assert.equal(panel.size.width, 60);
        moveTo(900, 200);
        assert.equal(panel.size.width, 300);
        splitter.max = Infinity;
        moveTo(901, 200);
        assert.equal(panel.size.width, 575, 'the inside, less the bar');
        dispatcher.pointerUp('left', 901, 200);
    });
    it('released away from the bar before any frame, it still takes the last move', () => {
        scene();
        dispatcher.pointerDown('left', 212, 200);
        dispatcher.pointerMove(262, 300, 1);
        dispatcher.pointerUp('left', 262, 300);
        assert.deepEqual([panel.size.width, changes], [150, 1]);
    });
    it('on the right and at the bottom, the panel grows when the mouse goes back', () => {
        scene('right');
        assert.deepEqual(box(splitter), [485, 10, 5, 380]);
        drag([587, 200], [537, 200]);
        assert.deepEqual(box(panel), [440, 10, 150, 380]);
        scene('bottom');
        assert.equal(dispatcher.pointerMove(300, 337, 0), 'ns-resize');
        drag([300, 337], [300, 287]);
        assert.deepEqual(box(panel), [10, 240, 580, 150]);
        scene('top');
        drag([300, 162], [300, 192]);
        assert.deepEqual(box(panel), [10, 10, 580, 130]);
    });
    it('target names another control; without anything to resize, nothing happens', () => {
        scene();
        const other = createControl(form, 'other', 300, 100, 50, 50);
        splitter.target = other;
        drag([212, 200], [232, 200]);
        assert.deepEqual([other.size.width, panel.size.width], [70, 100]);
        scene();
        panel.visible = false;
        dispatcher.frame();
        assert.equal(splitter.resized(), null);
        drag([112, 200], [200, 200]);
        assert.equal(changes, 0);
    });
    it('an abandoned press or a disabled bar stop the drag', () => {
        for(const stop of [() => dispatcher.pointerCancel(), () => { splitter.enabled = false; }]){
            scene();
            dispatcher.pointerDown('left', 212, 200);
            stop();
            dispatcher.pointerMove(300, 200, 0);
            dispatcher.frame();
            assert.equal(panel.size.width, 100);
            assert.equal(splitter.dragging, false);
        }
    });
});
