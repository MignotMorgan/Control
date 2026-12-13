/**
 * The desktops (Desktop): two desktops share neither windows, nor mouse, nor focus, nor drag and drop.
 * Core is the default desktop.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core, Desktop } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Factory } from '../factory.js';
import { Form, FactoryForm } from '../form.js';
import { FactoryText } from '../Controls/controltext.js';
import { PaintRecorder, createForm, createControl } from './helpers.js';

class FactoryFormRecorder extends FactoryForm {
    createPaint(){ return new PaintRecorder(); }
}
/** A desktop with a window at (0, 0), 400 × 300, and a control from (20, 20) to (120, 120). */
function createDesktop(){
    const desktop = new Desktop();
    const form = new FactoryFormRecorder(desktop).create(0, 0, 400, 300);
    const control = new Factory().create(10, 10, 100, 100);
    form.add(control);
    return { desktop, form, control, dispatcher: new Dispatcher(desktop) };
}

describe('Desktop: two desktops', () => {
    it('each has its windows, and the default desktop receives none', () => {
        Core.reset();
        const a = createDesktop(), b = createDesktop();
        assert.deepEqual([a.desktop.controls, b.desktop.controls, Core.controls], [[a.form], [b.form], []]);
        assert.equal(a.control.desktop, a.desktop);
        a.form.close();
        assert.deepEqual([a.desktop.controls, b.desktop.controls], [[], [b.form]]);
        a.form.open();
        assert.deepEqual(a.desktop.controls, [a.form]);
    });

    it('the mouse, the hover and the focus do not go from one to the other', () => {
        const a = createDesktop(), b = createDesktop();
        a.dispatcher.pointerDown('left', 50, 50);
        assert.deepEqual([a.desktop.focus, a.desktop.mousehover.control, a.desktop.mouse.left], [a.control, a.control, true]);
        assert.deepEqual([b.desktop.focus, b.desktop.mousehover.control, b.desktop.mouse.left], [null, null, false]);
    });

    it('a move and a drag and drop at the same time', () => {
        const a = createDesktop(), b = createDesktop();
        a.control.canMove = true; b.control.canDrag = true;
        a.dispatcher.pointerDown('right', 50, 50);
        b.dispatcher.pointerDown('left', 50, 50);
        a.dispatcher.pointerMove(60, 55, 2);
        b.dispatcher.pointerMove(90, 50, 1);
        assert.deepEqual([a.control.absolute.x, a.control.absolute.y], [30, 25]);
        assert.deepEqual([b.control.absolute.x, b.control.absolute.y], [60, 20]);
        assert.deepEqual([a.desktop.dragdrop.control, b.desktop.dragdrop.dragging], [null, true]);
        b.dispatcher.pointerCancel();
        assert.deepEqual([b.control.absolute.x, a.desktop.transformation.control], [20, a.control]);
    });

    it('reset() only clears its own', () => {
        const a = createDesktop(), b = createDesktop();
        a.control.focus(); b.control.focus();
        a.desktop.reset();
        assert.deepEqual([a.desktop.focus, a.desktop.controls.length, b.desktop.focus], [null, 0, b.control]);
    });

    it('a control that goes from one to the other is no longer held by the first', () => {
        const a = createDesktop(), b = createDesktop();
        a.dispatcher.pointerDown('middle', 50, 50);
        b.form.add(a.control);
        assert.equal(a.control.desktop, b.desktop);
        assert.deepEqual([a.desktop.focus, a.desktop.mousehover.control, a.desktop.mouse.middleControl], [null, null, null]);
        a.control.focus();
        assert.deepEqual([a.desktop.focus, b.desktop.focus], [null, a.control]);
    });
});

describe('Desktop: the default desktop and the controls without a window', () => {
    it('without a named desktop, the window goes to Core', () => {
        const form = createForm();
        assert.equal(Core instanceof Desktop, true);
        assert.deepEqual([form.desktop, Core.controls, new Form().desktop, new Dispatcher().desktop], [Core, [form], Core, Core]);
    });

    it('a control outside every window has no desktop, and nothing throws', () => {
        const control = new FactoryText().create(0, 0, 100, 100);
        assert.equal(control.desktop, null);
        control.focus();
        assert.equal(control.containsMouse(), false);
        control.update();
        control.dispose();
    });

    it('removed from its window then destroyed, it gives the focus back', () => {
        const form = createForm();
        const control = createControl(form, 'c', 0, 0, 100, 100);
        control.focus();
        form.remove(control);
        assert.equal(control.desktop, null);
        control.dispose();
        assert.equal(Core.focus, null);
    });
});
