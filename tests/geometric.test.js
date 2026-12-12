/** La géométrie (geometric.js), le survol (input.js), et la remise à zéro de Core. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { createForm, createControl } from './helpers.js';

/** L'id du contrôle survolé quand la souris est en (x, y) dans la page. */
function hovered(x, y){
    new Dispatcher().pointerMove(x, y, 0);
    return Core.mousehover.control === null ? null : Core.mousehover.control.id;
}

describe('Rectangle', () => {
    it('contains prend le premier pixel et laisse le dernier', () => {
        const a = createControl(createForm(), 'a', 20, 30, 100, 80);      // (130, 90) dans la page
        assert.deepEqual([a.contains(130, 90), a.contains(229, 169)], [true, true]);
        assert.deepEqual([a.contains(129, 90), a.contains(130, 89), a.contains(230, 169), a.contains(229, 170)], [false, false, false, false]);
    });
    it('rectangleBackground est l\'intérieur, bords exclus', () => {
        const a = createControl(createForm(), 'a', 20, 30, 100, 80);
        assert.deepEqual(a.Rectangle.rectangleBackground(), { x: 40, y: 50, width: 80, height: 60 });
    });
    it('right et bottom sont les bords dans la fenêtre', () => {
        const a = createControl(createForm(), 'a', 20, 30, 100, 80);
        assert.deepEqual([a.right, a.bottom], [130, 120]);
    });
});

describe('Survol', () => {
    it('le contrôle le plus profond gagne, et le dernier de la liste parmi ses frères', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 200, 150);
        createControl(a, 'a1', 10, 10, 100, 80);
        createControl(a, 'a2', 60, 10, 100, 80);
        assert.deepEqual([hovered(135, 95), hovered(155, 115), hovered(215, 115), hovered(105, 55), hovered(50, 50)], ['a', 'a1', 'a2', 'form', null]);
    });
    it('un contrôle désactivé est traversé ; un contrôle invisible reste utilisable', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 200, 150);
        assert.equal(hovered(150, 110), 'a');
        a.visible = false;
        assert.equal(hovered(150, 110), 'a');
        a.enabled = false;
        assert.equal(hovered(150, 110), 'form');
    });
    it('avec clip, ce qui dépasse de l\'intérieur ne se touche pas', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 200, 150, { clip: true });      // x de 130 à 330 dans la page
        createControl(a, 'a1', 100, 10, 300, 80);
        assert.deepEqual([hovered(300, 120), hovered(325, 120), hovered(400, 120)], ['a1', 'a', 'form']);
    });
    it('position donne la souris dans le contrôle', () => {
        const a = createControl(createForm(), 'a', 20, 30, 200, 150);
        hovered(150, 110);
        assert.deepEqual(a.Mouse.position(), { x: 20, y: 20 });
    });
});

describe('Core.reset', () => {
    const state = () => {
        const { downTime, upTime, ...mouse } = Core.mouse;
        return structuredClone({ mouse, mousehover: Core.mousehover, modifiers: Core.modifiers, dragdrop: Core.dragdrop,
            transformation: Core.transformation, focus: Core.focus, controls: Core.controls });
    };
    it('rend l\'état de départ, sans changer les objets que les autres pièces tiennent', () => {
        Core.reset();
        const initial = state();
        const held = [Core.controls, Core.mouse, Core.mousehover, Core.modifiers, Core.dragdrop, Core.transformation];
        // Chaque valeur est changée, quelle qu'elle soit : un réglage ajouté plus tard et oublié dans reset() se verra.
        for(const object of held.slice(1)) for(const key of Object.keys(object)) object[key] = 'changé';
        Core.controls.push('changé');
        Core.focus = 'changé';
        Core.reset();
        assert.deepEqual(state(), initial);
        assert.ok([Core.controls, Core.mouse, Core.mousehover, Core.modifiers, Core.dragdrop, Core.transformation].every((object, i) => object === held[i]));
    });
    it('oublie les fenêtres sans les détruire', () => {
        const form = createForm();
        Core.reset();
        assert.deepEqual([Core.controls.length, form.Paint.named('dispose').length], [0, 0]);
    });
    it('deux remises à zéro ne partagent pas les données du dépôt', () => {
        Core.reset();
        Core.dragdrop.data.text = 'bonjour';
        Core.reset();
        assert.equal(Core.dragdrop.data.text, '');
    });
});
