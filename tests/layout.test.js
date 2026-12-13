/** The layout by docking (layout.js): a docked control is placed and sized by its parent at each frame. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../dispatcher.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';
import { createForm, createControl, box, inside } from './helpers.js';

// The window is at (100, 50), 600 × 400, borders of 10: its inside is 580 × 380, from (10, 10) in the window.
let form, dispatcher;
function scene(){
    form = createForm();
    dispatcher = new Dispatcher();
}
function docked(parent, id, dock, width = 50, height = 30, flags = {}){
    return createControl(parent, id, 5, 5, width, height, { dock, ...flags });
}

describe('Docking: the five places', () => {
    it('top and bottom take the width and keep their height; left and right take the height and keep their width', () => {
        scene();
        const top = docked(form, 'top', 'top'), bottom = docked(form, 'bottom', 'bottom'), left = docked(form, 'left', 'left'), right = docked(form, 'right', 'right');
        dispatcher.frame();
        assert.deepEqual(box(top), [10, 10, 580, 30]);
        assert.deepEqual(box(bottom), [10, 360, 580, 30]);
        assert.deepEqual(box(left), [10, 40, 50, 320]);
        assert.deepEqual(box(right), [540, 40, 50, 320]);
        assert.deepEqual(inside(left), [0, 30]);
    });
    it('fill takes all that is left', () => {
        scene();
        docked(form, 'top', 'top'); docked(form, 'left', 'left');
        const fill = docked(form, 'fill', 'fill');
        dispatcher.frame();
        assert.deepEqual(box(fill), [60, 40, 530, 350]);
    });
    it('the first child takes its edge whole: the order of the children decides', () => {
        scene();
        const left = docked(form, 'left', 'left'), top = docked(form, 'top', 'top');
        dispatcher.frame();
        assert.deepEqual(box(left), [10, 10, 50, 380]);
        assert.deepEqual(box(top), [60, 10, 530, 30]);
    });
    it('a child that is not docked stays where it is; an unknown value counts as none', () => {
        scene();
        const free = createControl(form, 'free', 100, 100, 40, 40);
        const odd = docked(form, 'odd', 'middle');
        docked(form, 'top', 'top');
        dispatcher.frame();
        assert.deepEqual(box(free), [110, 110, 40, 40]);
        assert.deepEqual(box(odd), [15, 15, 50, 30]);
    });
    it('an invisible child takes no room, and takes it back when shown', () => {
        scene();
        const top = docked(form, 'top', 'top'), fill = docked(form, 'fill', 'fill');
        top.visible = false;
        dispatcher.frame();
        assert.deepEqual(box(fill), [10, 10, 580, 380]);
        top.visible = true;
        dispatcher.frame();
        assert.deepEqual(box(fill), [10, 40, 580, 350]);
    });
});

describe('Docking: what is followed, with nothing to call', () => {
    it('the parent changes size', () => {
        scene();
        const bottom = docked(form, 'bottom', 'bottom'), fill = docked(form, 'fill', 'fill');
        dispatcher.frame();
        form.resize.to(400, 300);
        dispatcher.frame();
        assert.deepEqual(box(bottom), [10, 260, 380, 30]);
        assert.deepEqual(box(fill), [10, 10, 380, 250]);
    });
    it('a docked child changes its own size, is removed, or changes place', () => {
        scene();
        const top = docked(form, 'top', 'top'), fill = docked(form, 'fill', 'fill');
        dispatcher.frame();
        top.resize.to(top.size.width, 100);
        dispatcher.frame();
        assert.deepEqual(box(fill), [10, 110, 580, 280]);
        top.dock = 'left';
        dispatcher.frame();
        assert.deepEqual(box(top), [10, 10, 580, 380], 'it keeps the width it was given');
        form.remove(top);
        dispatcher.frame();
        assert.deepEqual(box(fill), [10, 10, 580, 380]);
    });
    it('a docked panel lays out its own children in the same frame, and they move with it', () => {
        scene();
        const top = docked(form, 'top', 'top', 50, 40);
        const panel = docked(form, 'panel', 'fill');
        const side = docked(panel, 'side', 'right', 60), rest = docked(panel, 'rest', 'fill');
        dispatcher.frame();
        // The panel is at (10, 50), 580 × 340, with borders of 10.
        assert.deepEqual(box(side), [520, 60, 60, 320]);
        assert.deepEqual(box(rest), [20, 60, 500, 320]);
        top.visible = false;
        dispatcher.frame();
        assert.deepEqual(box(rest), [20, 20, 500, 360]);
    });
    it('a layout that does not change moves and sizes nothing', () => {
        scene();
        const fill = docked(form, 'fill', 'fill');
        dispatcher.frame();
        let calls = 0;
        fill.move.to = () => calls++;
        fill.resize.to = () => calls++;
        dispatcher.frame();
        assert.equal(calls, 0);
    });
});

describe('Docking: too little room', () => {
    it('sizes are never negative, and what comes last gets nothing', () => {
        scene();
        form.resize.to(60, 50);   // inside: 40 × 30
        const top = docked(form, 'top', 'top', 50, 100), left = docked(form, 'left', 'left'), fill = docked(form, 'fill', 'fill');
        dispatcher.frame();
        assert.deepEqual(box(top), [10, 10, 40, 100], 'it keeps its height');
        assert.deepEqual([left.size.height, fill.size.width, fill.size.height], [0, 0, 0]);
    });
    it('a text field, a rich text field and a list given no room are drawn without an error', () => {
        for(const factory of [new FactoryText(), new FactoryRichText(), new FactoryList()]){
            scene();
            form.resize.to(21, 21);
            const control = Object.assign(factory.create(0, 0, 100, 100), { dock: 'fill' });
            if(control.insertAtCursor) control.insertAtCursor('some text on\nseveral lines');
            else control.items = ['a', 'b'];
            form.add(control);
            dispatcher.frame();
            form.resize.to(20, 20);
            dispatcher.frame();
            assert.deepEqual([control.size.width, control.size.height], [0, 0]);
        }
    });
});
