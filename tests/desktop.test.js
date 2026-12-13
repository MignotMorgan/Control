/**
 * Les bureaux (Desktop) : deux bureaux ne partagent ni fenêtres, ni souris, ni focus, ni glisser-déposer.
 * Core est le bureau par défaut.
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
/** Un bureau avec une fenêtre en (0, 0), 400 × 300, et un contrôle de (20, 20) à (120, 120). */
function createDesktop(){
    const desktop = new Desktop();
    const form = new FactoryFormRecorder(desktop).create(0, 0, 400, 300);
    const control = new Factory().create(10, 10, 100, 100);
    form.add(control);
    return { desktop, form, control, dispatcher: new Dispatcher(desktop) };
}

describe('Desktop : deux bureaux', () => {
    it('chacun a ses fenêtres, et le bureau par défaut n\'en reçoit aucune', () => {
        Core.reset();
        const a = createDesktop(), b = createDesktop();
        assert.deepEqual([a.desktop.controls, b.desktop.controls, Core.controls], [[a.form], [b.form], []]);
        assert.equal(a.control.desktop, a.desktop);
        a.form.close();
        assert.deepEqual([a.desktop.controls, b.desktop.controls], [[], [b.form]]);
        a.form.open();
        assert.deepEqual(a.desktop.controls, [a.form]);
    });

    it('la souris, le survol et le focus ne passent pas de l\'un à l\'autre', () => {
        const a = createDesktop(), b = createDesktop();
        a.dispatcher.pointerDown('left', 50, 50);
        assert.deepEqual([a.desktop.focus, a.desktop.mousehover.control, a.desktop.mouse.left], [a.control, a.control, true]);
        assert.deepEqual([b.desktop.focus, b.desktop.mousehover.control, b.desktop.mouse.left], [null, null, false]);
    });

    it('un déplacement et un glisser-déposer en même temps', () => {
        const a = createDesktop(), b = createDesktop();
        a.control.canMove = true; b.control.canDrag = true;
        a.dispatcher.pointerDown('right', 50, 50);
        b.dispatcher.pointerDown('left', 50, 50);
        a.dispatcher.pointerMove(60, 55, 2);
        b.dispatcher.pointerMove(90, 50, 1);
        assert.deepEqual([a.control.Absolute.x, a.control.Absolute.y], [30, 25]);
        assert.deepEqual([b.control.Absolute.x, b.control.Absolute.y], [60, 20]);
        assert.deepEqual([a.desktop.dragdrop.control, b.desktop.dragdrop.dragging], [null, true]);
        b.dispatcher.pointerCancel();
        assert.deepEqual([b.control.Absolute.x, a.desktop.transformation.control], [20, a.control]);
    });

    it('reset() n\'efface que le sien', () => {
        const a = createDesktop(), b = createDesktop();
        a.control.focus(); b.control.focus();
        a.desktop.reset();
        assert.deepEqual([a.desktop.focus, a.desktop.controls.length, b.desktop.focus], [null, 0, b.control]);
    });

    it('un contrôle qui passe de l\'un à l\'autre n\'est plus tenu par le premier', () => {
        const a = createDesktop(), b = createDesktop();
        a.dispatcher.pointerDown('middle', 50, 50);
        b.form.add(a.control);
        assert.equal(a.control.desktop, b.desktop);
        assert.deepEqual([a.desktop.focus, a.desktop.mousehover.control, a.desktop.mouse.middleControl], [null, null, null]);
        a.control.focus();
        assert.deepEqual([a.desktop.focus, b.desktop.focus], [null, a.control]);
    });
});

describe('Desktop : le bureau par défaut et les contrôles sans fenêtre', () => {
    it('sans bureau nommé, la fenêtre va dans Core', () => {
        const form = createForm();
        assert.equal(Core instanceof Desktop, true);
        assert.deepEqual([form.desktop, Core.controls, new Form().desktop, new Dispatcher().desktop], [Core, [form], Core, Core]);
    });

    it('un contrôle hors de toute fenêtre n\'a pas de bureau, et rien ne lève', () => {
        const control = new FactoryText().create(0, 0, 100, 100);
        assert.equal(control.desktop, null);
        control.focus();
        assert.equal(control.containsMouse(), false);
        control.update();
        control.dispose();
    });

    it('retiré de sa fenêtre puis supprimé, il rend le focus', () => {
        const form = createForm();
        const control = createControl(form, 'c', 0, 0, 100, 100);
        control.focus();
        form.remove(control);
        assert.equal(control.desktop, null);
        control.dispose();
        assert.equal(Core.focus, null);
    });
});
