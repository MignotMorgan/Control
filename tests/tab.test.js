/** Tab et Maj+Tab : passer d'un contrôle à l'autre dans une fenêtre. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryList } from '../Controls/controllist.js';
import { createForm, createControl, ids } from './helpers.js';

const tab = (...mods) => ({ key: 'Tab', keyCode: 9, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta'), capslock: null });
let form, dispatcher;
function scene(){ form = createForm(); dispatcher = new Dispatcher(); }
const button = (parent, id, x, y, flags = {}) => {
    const control = Object.assign(new FactoryButton().create(x, y, 60, 20), { id, text: id }, flags);
    parent.add(control);
    return control;
};
/** Les contrôles atteints par ces Tab, par leur id. */
const walk = (...presses) => presses.map(mods => { dispatcher.keyDown(tab(...mods)); return Core.focus.id; });

describe('La touche Tab', () => {
    it('suit la position, rangée par rangée, pas l\'ordre d\'ajout ; après le dernier vient le premier', () => {
        scene();
        button(form, 'd', 0, 100); button(form, 'c', 200, 3); button(form, 'a', 0, 5); button(form, 'b', 100, 0);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['a', 'b', 'c', 'd']);
        form.focus();
        assert.deepEqual(walk([], [], [], [], []), ['a', 'b', 'c', 'd', 'a']);
        assert.deepEqual(walk(['shift'], ['shift']), ['d', 'c']);
    });
    it('un contrôle mis au premier plan par un clic garde son tour', () => {
        scene();
        const [a] = [button(form, 'a', 0, 0, { canMove: true }), button(form, 'b', 100, 0, { canMove: true }), button(form, 'c', 200, 0, { canMove: true })];
        a.focus();
        assert.deepEqual(ids(form.children), ['b', 'c', 'a']);
        assert.deepEqual(walk([], [], []), ['b', 'c', 'a']);
    });
    it('les contrôles d\'un même groupe se suivent', () => {
        scene();
        const left = createControl(form, 'left', 0, 0, 150, 150), right = createControl(form, 'right', 200, 0, 150, 150);
        button(right, 'r1', 0, 0); button(left, 'l1', 0, 0); button(right, 'r2', 0, 50); button(left, 'l2', 0, 50);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['l1', 'l2', 'r1', 'r2']);
    });
    it('saute ce qui est désactivé, invisible, sans focus ou sans arrêt ; un panneau n\'arrête pas', () => {
        scene();
        button(form, 'ok', 0, 0);
        button(form, 'off', 0, 30, { enabled: false });
        button(form, 'hidden', 0, 60, { visible: false });
        button(form, 'noFocus', 0, 90, { canFocus: false });
        button(form, 'noStop', 0, 120, { tabStop: false });
        const panel = createControl(form, 'panel', 100, 0, 150, 100, { enabled: false });
        button(panel, 'inside', 0, 0);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['ok']);
        panel.enabled = true;
        assert.deepEqual(ids(form.Lineage.tabStops()), ['ok', 'inside']);
    });
    it('reste au support si rien n\'a le focus, si la fenêtre n\'a rien d\'autre, ou avec Ctrl, Alt, Meta', () => {
        scene();
        const a = button(form, 'a', 0, 0);
        Core.focus = null;
        assert.equal(dispatcher.keyDown(tab()), false);
        a.focus();
        assert.equal(dispatcher.keyDown(tab()), false);
        button(form, 'b', 0, 50);
        for(const mod of ['ctrl', 'alt', 'meta']) assert.equal(dispatcher.keyDown(tab(mod)), false);
        assert.deepEqual([Core.focus, dispatcher.acceptsKey(tab())], [a, true]);
        assert.equal(dispatcher.keyDown(tab()), true);
        assert.equal(Core.focus.id, 'b');
    });
    it('un bouton qui se désactive au clic ne bloque pas Tab', () => {
        scene();
        const a = button(form, 'a', 0, 0);
        button(form, 'b', 0, 50);
        a.focus();
        a.enabled = false;
        assert.deepEqual(walk([]), ['b']);
    });
    it('une liste est un seul arrêt, sans sa barre', () => {
        scene();
        const list = Object.assign(new FactoryList().create(0, 0, 100, 60), { id: 'list', items: Array(50).fill('x') });
        form.add(list);
        dispatcher.frame();
        assert.equal(list.scrollBar.visible, true);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['list']);
    });
    it('un champ de texte écrit une tabulation, sauf avec acceptsTab = false ou en lecture seule', () => {
        for(const factory of [new FactoryText(), new FactoryRichText()]){
            scene();
            const field = factory.create(0, 0, 150, 60);
            field.id = 'field';
            form.add(field);
            button(form, 'b', 0, 100);
            field.focus();
            assert.deepEqual(walk([]), ['field']);
            assert.equal(field.text, '    ');
            field.acceptsTab = false;
            assert.deepEqual(walk([], [], ['shift']), ['b', 'field', 'b']);
            field.acceptsTab = true; field.readonly = true;
            assert.deepEqual(walk([], []), ['field', 'b']);
            assert.equal(field.text, '    ');
            // Seul dans la fenêtre, il n'écrit pas la tabulation pour autant.
            field.readonly = false; field.acceptsTab = false;
            form.remove(form.children.find(control => control.id === 'b'));
            field.focus();
            assert.equal(dispatcher.keyDown(tab()), false);
            assert.equal(field.text, '    ');
        }
    });
});
