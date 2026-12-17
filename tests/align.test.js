/**
 * Lining up controls (Editor/align.js): on the ends of the group, in the window, each one kept inside its parent.
 *
 * The window is at (100, 50), 600 × 400, borders of 10. In it: a at (20, 20), 100 × 30; b at (200, 60), 60 × 50;
 * c at (100, 150), 80 × 20; panel at (300, 200), 200 × 150, borders of 10, with d at (10, 10) in it, 40 × 40.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALIGNMENTS, arrange, fewest } from '../Editor/align.js';
import { Core } from '../core.js';
import { nudge } from '../transformation.js';
import { createForm, createControl, inside } from './helpers.js';

let form, a, b, c, panel, d;
function scene(){
    form = createForm();
    a = createControl(form, 'a', 20, 20, 100, 30, { canMove: true });
    b = createControl(form, 'b', 200, 60, 60, 50, { canMove: true });
    c = createControl(form, 'c', 100, 150, 80, 20, { canMove: true });
    panel = createControl(form, 'panel', 300, 200, 200, 150);
    d = createControl(panel, 'd', 10, 10, 40, 40, { canMove: true });
}
const size = control => [control.size.width, control.size.height];

describe('Lining up controls', () => {
    it('left, centre, right: on the edge furthest out, or the middle of the rectangle around them all', () => {
        scene();
        assert.equal(arrange([a, b, c], 'left'), true);
        assert.deepEqual([inside(a), inside(b), inside(c)], [[20, 20], [20, 60], [20, 150]]);
        scene();
        arrange([a, b, c], 'right');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[160, 20], [200, 60], [180, 150]]);
        scene();
        // From 20 to 260: the middle is at 140.
        arrange([a, b, c], 'centre');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[90, 20], [110, 60], [100, 150]]);
    });
    it('top, middle, bottom', () => {
        scene();
        arrange([a, b, c], 'top');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[20, 20], [200, 20], [100, 20]]);
        scene();
        arrange([a, b, c], 'bottom');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[20, 140], [200, 120], [100, 150]]);
        scene();
        // From 20 to 170: the middle is at 95.
        arrange([a, b, c], 'middle');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[20, 80], [200, 70], [100, 85]]);
    });
    it('the same width, height or size: the largest, within the limits of each control', () => {
        scene();
        arrange([a, b, c], 'width');
        assert.deepEqual([size(a), size(b), size(c)], [[100, 30], [100, 50], [100, 20]]);
        scene();
        arrange([a, b, c], 'height');
        assert.deepEqual([size(a), size(b), size(c)], [[100, 50], [60, 50], [80, 50]]);
        scene();
        c.maxWidth = 90;
        b.minHeight = 60;
        const resized = [];
        b.events.on('resize', () => resized.push('b'));
        arrange([a, b, c], 'size');
        assert.deepEqual([size(a), size(b), size(c), resized], [[100, 50], [100, 60], [90, 50], ['b']]);
    });
    it('spread: equal gaps between neighbours, in their order; the first and the last stay', () => {
        scene();
        // Across: a from 20 to 120, c from 100, b from 200 to 260; 240 long, 240 wide in all: no gap.
        arrange([b, a, c], 'across');
        assert.deepEqual([inside(a), inside(c), inside(b)], [[20, 20], [120, 150], [200, 60]]);
        scene();
        // Down: a from 20 to 50, b from 60, c from 150 to 170; 150 long, 100 high in all: gaps of 25.
        arrange([c, b, a], 'down');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[20, 20], [200, 75], [100, 150]]);
    });
    it('controls of different parents line up in the window; each one stays inside its parent', () => {
        scene();
        // d is at (320, 220) in the window: a goes there, d cannot leave its panel.
        arrange([a, d], 'right');
        assert.deepEqual([inside(a), inside(d)], [[260, 20], [10, 10]]);
        arrange([a, d], 'left');
        assert.deepEqual([inside(a), inside(d)], [[260, 20], [0, 10]]);
        const moved = [];
        a.events.on('move', () => moved.push('a'));
        arrange([a, d], 'top');
        assert.deepEqual([inside(a), moved], [[260, 20], []], 'd went as high as it could');
    });
    it('selected together, they are each placed on their own: the others do not follow the main one', () => {
        scene();
        Core.select([a, b, c]);
        arrange([a, b, c], 'left');
        assert.deepEqual([inside(a), inside(b), inside(c)], [[20, 20], [20, 60], [20, 150]]);
        // Afterwards, they follow it again.
        Core.apart(() => nudge(c, 5, 0));
        nudge(c, 5, 0);
        assert.deepEqual([inside(a), inside(b), inside(c)], [[25, 20], [25, 60], [30, 150]]);
        assert.equal(Core.apart(() => 7), 7);
    });
    it('too few, or an unknown way: nothing changes', () => {
        scene();
        assert.deepEqual([arrange([a], 'left'), arrange([a, b], 'across'), arrange([a, b], 'diagonal'), inside(a), inside(b)], [false, false, false, [20, 20], [200, 60]]);
        assert.deepEqual([fewest('left'), fewest('down'), Object.keys(ALIGNMENTS).length], [2, 3, 11]);
    });
});
