/** The tree of controls (lineage.js): who is in whom, in which order, and in which window. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createForm, createControl, box, ids } from './helpers.js';

const make = (id, flags) => createControl(null, id, 0, 0, 50, 50, flags);

describe('Lineage: adding and removing', () => {
    it('an added control has a parent, and its whole branch has the window', () => {
        const form = createForm();
        const a = make('a'), b = make('b');
        assert.equal(a.add(b), true);
        assert.deepEqual([a.form, b.form, b.parent], [null, null, a]);
        assert.equal(form.add(a), true);
        assert.deepEqual([a.parent, a.form, b.form], [form, form, form]);
        assert.deepEqual([form.parent, form.form], [null, form]);
    });
    it('it takes its place in its parent, with its children', () => {
        const form = createForm();
        const a = createControl(null, 'a', 20, 30, 200, 150);
        const b = createControl(a, 'b', 5, 6, 60, 50);
        form.add(a);
        assert.deepEqual([box(a), box(b)], [[30, 40, 200, 150], [45, 56, 60, 50]]);
    });
    it('removed, it loses its parent, and its branch its window', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        assert.equal(form.remove(a), true);
        assert.deepEqual([a.parent, a.form, b.form, b.parent], [null, null, null, a]);
        assert.deepEqual(form.children, []);
    });
    it('removing what is not there does nothing', () => {
        const form = createForm();
        assert.deepEqual([form.remove(make('a')), form.remove(null)], [false, false]);
    });
    it('added elsewhere, it first leaves its former parent, and the two reactions follow each other', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        const child = make('child');
        const calls = [];
        child.lineage.onAdded = () => calls.push('added ' + child.parent.id);
        child.lineage.onRemoved = () => calls.push('removed ' + child.parent);
        a.add(child);
        b.add(child);
        assert.deepEqual(calls, ['added a', 'removed null', 'added b']);
        assert.deepEqual([ids(a.children), ids(b.children)], [[], ['child']]);
    });
});

describe('Lineage: what a control accepts', () => {
    it('not nothing, nor a window, nor itself, nor one of its ancestors', () => {
        const other = createForm();
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        for(const refused of [null, undefined, other, form, b, a]) assert.equal(b.add(refused), false);
        assert.deepEqual([ids(form.children), ids(a.children), ids(b.children)], [['a'], ['b'], []]);
    });
    it('setMax limits the number of children; those already there stay', () => {
        const form = createForm();
        const a = make('a'), b = make('b'), c = make('c');
        form.lineage.setMax(2);
        assert.deepEqual([form.add(a), form.add(b), form.add(c)], [true, true, false]);
        assert.equal(form.add(a), true, 'a child already there is always accepted');
        form.lineage.none();
        assert.deepEqual([ids(form.children), form.add(c)], [['a', 'b'], false]);
        form.lineage.unlimited();
        assert.equal(form.add(c), true);
    });
    it('a refusal leaves the child with its parent', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        const child = createControl(a, 'child', 0, 0, 50, 50);
        b.lineage.none();
        assert.equal(b.add(child), false);
        assert.deepEqual([child.parent, ids(a.children)], [a, ['child']]);
    });
    it('setMax refuses what is not an integer from -1 up', () => {
        const form = createForm();
        for(const value of [-2, 1.5, '3', null, NaN]) assert.throws(() => form.lineage.setMax(value), /integer/);
        assert.equal(form.lineage.max, -1);
    });
    it('a control that has a parent does not become a window', () => {
        const a = createControl(createForm(), 'a', 0, 0, 100, 100);
        assert.throws(() => a.lineage.becomeForm(), /has a parent/);
    });
});

describe('Lineage: the order, from back to front', () => {
    it('a fixed child goes behind the ones that can be moved', () => {
        const form = createForm();
        for(const [id, canMove] of [['m1', true], ['f1', false], ['m2', true], ['f2', false]]) form.add(make(id, { canMove }));
        assert.deepEqual(ids(form.children), ['f1', 'f2', 'm1', 'm2']);
    });
    it('focus brings a child that can be moved to the foreground, and its parent likewise', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100, { canMove: true });
        createControl(form, 'b', 0, 0, 100, 100, { canMove: true });
        const a1 = createControl(a, 'a1', 0, 0, 50, 50, { canMove: true });
        createControl(a, 'a2', 0, 0, 50, 50, { canMove: true });
        a1.focus();
        assert.deepEqual([ids(form.children), ids(a.children)], [['b', 'a'], ['a2', 'a1']]);
    });
    it('a fixed child keeps its place', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        createControl(form, 'b', 0, 0, 100, 100);
        a.focus();
        assert.deepEqual(ids(form.children), ['a', 'b']);
    });
});

describe('Lineage: walking through', () => {
    it('isWithin: true for itself and its ancestors only', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        const c = createControl(form, 'c', 0, 0, 50, 50);
        assert.deepEqual([b, a, form, c].map(container => b.lineage.isWithin(container)), [true, true, true, false]);
        assert.equal(a.lineage.isWithin(b), false);
    });
    it('update goes through each child, even if one removes itself meanwhile', () => {
        const form = createForm();
        const seen = [];
        for(const id of ['a', 'b', 'c']){
            const control = createControl(form, id, 0, 0, 50, 50);
            control.tick = () => { seen.push(id); if(id === 'a') control.dispose(); };
        }
        form.update();
        assert.deepEqual([seen, ids(form.children)], [['a', 'b', 'c'], ['b', 'c']]);
    });
});
