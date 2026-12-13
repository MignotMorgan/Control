/** The geometry (geometric.js), the hover (input.js), and the reset of Core. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { createForm, createControl } from './helpers.js';

/** The id of the hovered control when the mouse is at (x, y) in the page. */
function hovered(x, y){
    new Dispatcher().pointerMove(x, y, 0);
    return Core.mousehover.control === null ? null : Core.mousehover.control.id;
}

describe('Rectangle', () => {
    it('contains takes the first pixel and leaves the last', () => {
        const a = createControl(createForm(), 'a', 20, 30, 100, 80);      // (130, 90) in the page
        assert.deepEqual([a.contains(130, 90), a.contains(229, 169)], [true, true]);
        assert.deepEqual([a.contains(129, 90), a.contains(130, 89), a.contains(230, 169), a.contains(229, 170)], [false, false, false, false]);
    });
    it('rectangleBackground is the inside, borders excluded', () => {
        const a = createControl(createForm(), 'a', 20, 30, 100, 80);
        assert.deepEqual(a.rectangle.rectangleBackground(), { x: 40, y: 50, width: 80, height: 60 });
    });
    it('right and bottom are the edges in the window', () => {
        const a = createControl(createForm(), 'a', 20, 30, 100, 80);
        assert.deepEqual([a.right, a.bottom], [130, 120]);
    });
});

describe('Survol', () => {
    it('the deepest control wins, and the last of the list among its siblings', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 200, 150);
        createControl(a, 'a1', 10, 10, 100, 80);
        createControl(a, 'a2', 60, 10, 100, 80);
        assert.deepEqual([hovered(135, 95), hovered(155, 115), hovered(215, 115), hovered(105, 55), hovered(50, 50)], ['a', 'a1', 'a2', 'form', null]);
    });
    it('a disabled control is passed through; an invisible control remains usable', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 200, 150);
        assert.equal(hovered(150, 110), 'a');
        a.visible = false;
        assert.equal(hovered(150, 110), 'a');
        a.enabled = false;
        assert.equal(hovered(150, 110), 'form');
    });
    it('with clip, what exceeds the inside cannot be touched', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 200, 150, { clip: true });      // x from 130 to 330 in the page
        createControl(a, 'a1', 100, 10, 300, 80);
        assert.deepEqual([hovered(300, 120), hovered(325, 120), hovered(400, 120)], ['a1', 'a', 'form']);
    });
    it('position gives the mouse inside the control', () => {
        const a = createControl(createForm(), 'a', 20, 30, 200, 150);
        hovered(150, 110);
        assert.deepEqual(a.mouse.position(), { x: 20, y: 20 });
    });
});

describe('Core.reset', () => {
    const state = () => {
        const { downTime, upTime, ...mouse } = Core.mouse;
        return structuredClone({ mouse, mousehover: Core.mousehover, modifiers: Core.modifiers, dragdrop: Core.dragdrop,
            transformation: Core.transformation, focus: Core.focus, controls: Core.controls });
    };
    it('restores the initial state, without changing the objects the other parts hold', () => {
        Core.reset();
        const initial = state();
        const held = [Core.controls, Core.mouse, Core.mousehover, Core.modifiers, Core.dragdrop, Core.transformation];
        // Each value is changed, whatever it is: a setting added later and forgotten in reset() will show.
        for(const object of held.slice(1)) for(const key of Object.keys(object)) object[key] = 'changed';
        Core.controls.push('changed');
        Core.focus = 'changed';
        Core.reset();
        assert.deepEqual(state(), initial);
        assert.ok([Core.controls, Core.mouse, Core.mousehover, Core.modifiers, Core.dragdrop, Core.transformation].every((object, i) => object === held[i]));
    });
    it('forgets the windows without destroying them', () => {
        const form = createForm();
        Core.reset();
        assert.deepEqual([Core.controls.length, form.paint.named('dispose').length], [0, 0]);
    });
    it('two resets do not share the data of the drop', () => {
        Core.reset();
        Core.dragdrop.data.text = 'welcome';
        Core.reset();
        assert.equal(Core.dragdrop.data.text, '');
    });
});
