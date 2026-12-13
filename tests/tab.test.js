/** Tab and Shift+Tab: going from one control to the next in a window. */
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
/** The controls reached by these Tabs, by their id. */
const walk = (...presses) => presses.map(mods => { dispatcher.keyDown(tab(...mods)); return Core.focus.id; });

describe('The Tab key', () => {
    it('follows the position, row by row, not the order of adding; after the last comes the first', () => {
        scene();
        button(form, 'd', 0, 100); button(form, 'c', 200, 3); button(form, 'a', 0, 5); button(form, 'b', 100, 0);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['a', 'b', 'c', 'd']);
        form.focus();
        assert.deepEqual(walk([], [], [], [], []), ['a', 'b', 'c', 'd', 'a']);
        assert.deepEqual(walk(['shift'], ['shift']), ['d', 'c']);
    });
    it('a control brought to the foreground by a click keeps its turn', () => {
        scene();
        const [a] = [button(form, 'a', 0, 0, { canMove: true }), button(form, 'b', 100, 0, { canMove: true }), button(form, 'c', 200, 0, { canMove: true })];
        a.focus();
        assert.deepEqual(ids(form.children), ['b', 'c', 'a']);
        assert.deepEqual(walk([], [], []), ['b', 'c', 'a']);
    });
    it('the controls of the same group follow each other', () => {
        scene();
        const left = createControl(form, 'left', 0, 0, 150, 150), right = createControl(form, 'right', 200, 0, 150, 150);
        button(right, 'r1', 0, 0); button(left, 'l1', 0, 0); button(right, 'r2', 0, 50); button(left, 'l2', 0, 50);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['l1', 'l2', 'r1', 'r2']);
    });
    it('skips what is disabled, invisible, without focus or without a stop; a panel does not stop it', () => {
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
    it('stays with the host if nothing has the focus, if the window has nothing else, or with Ctrl, Alt, Meta', () => {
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
    it('a button that disables itself when clicked does not block Tab', () => {
        scene();
        const a = button(form, 'a', 0, 0);
        button(form, 'b', 0, 50);
        a.focus();
        a.enabled = false;
        assert.deepEqual(walk([]), ['b']);
    });
    it('a list is a single stop, without its bar', () => {
        scene();
        const list = Object.assign(new FactoryList().create(0, 0, 100, 60), { id: 'list', items: Array(50).fill('x') });
        form.add(list);
        dispatcher.frame();
        assert.equal(list.scrollBar.visible, true);
        assert.deepEqual(ids(form.Lineage.tabStops()), ['list']);
    });
    it('a text field writes a tab, except with acceptsTab = false or when read-only', () => {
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
            // Alone in the window, it does not write the tab for all that.
            field.readonly = false; field.acceptsTab = false;
            form.remove(form.children.find(control => control.id === 'b'));
            field.focus();
            assert.equal(dispatcher.keyDown(tab()), false);
            assert.equal(field.text, '    ');
        }
    });
});
