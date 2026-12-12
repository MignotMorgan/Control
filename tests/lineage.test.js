/** L'arbre des contrôles (lineage.js) : qui est dans qui, dans quel ordre, et dans quelle fenêtre. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createForm, createControl, box, ids } from './helpers.js';

const make = (id, flags) => createControl(null, id, 0, 0, 50, 50, flags);

describe('Lineage : ajouter et retirer', () => {
    it('un contrôle ajouté a un parent, et toute sa branche a la fenêtre', () => {
        const form = createForm();
        const a = make('a'), b = make('b');
        assert.equal(a.add(b), true);
        assert.deepEqual([a.form, b.form, b.parent], [null, null, a]);
        assert.equal(form.add(a), true);
        assert.deepEqual([a.parent, a.form, b.form], [form, form, form]);
        assert.deepEqual([form.parent, form.form], [null, form]);
    });
    it('il se place dans son parent, avec ses enfants', () => {
        const form = createForm();
        const a = createControl(null, 'a', 20, 30, 200, 150);
        const b = createControl(a, 'b', 5, 6, 60, 50);
        form.add(a);
        assert.deepEqual([box(a), box(b)], [[30, 40, 200, 150], [45, 56, 60, 50]]);
    });
    it('retiré, il perd son parent, et sa branche sa fenêtre', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        assert.equal(form.remove(a), true);
        assert.deepEqual([a.parent, a.form, b.form, b.parent], [null, null, null, a]);
        assert.deepEqual(form.children, []);
    });
    it('retirer ce qui n\'est pas là ne fait rien', () => {
        const form = createForm();
        assert.deepEqual([form.remove(make('a')), form.remove(null)], [false, false]);
    });
    it('ajouté ailleurs, il quitte d\'abord son ancien parent, et les deux réactions se suivent', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        const child = make('child');
        const calls = [];
        child.Lineage.onAdded = () => calls.push('added ' + child.parent.id);
        child.Lineage.onRemoved = () => calls.push('removed ' + child.parent);
        a.add(child);
        b.add(child);
        assert.deepEqual(calls, ['added a', 'removed null', 'added b']);
        assert.deepEqual([ids(a.children), ids(b.children)], [[], ['child']]);
    });
});

describe('Lineage : ce qu\'un contrôle accepte', () => {
    it('ni rien, ni une fenêtre, ni lui-même, ni un de ses ancêtres', () => {
        const other = createForm();
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        for(const refused of [null, undefined, other, form, b, a]) assert.equal(b.add(refused), false);
        assert.deepEqual([ids(form.children), ids(a.children), ids(b.children)], [['a'], ['b'], []]);
    });
    it('setMax limite le nombre d\'enfants ; ceux déjà là restent', () => {
        const form = createForm();
        const a = make('a'), b = make('b'), c = make('c');
        form.Lineage.setMax(2);
        assert.deepEqual([form.add(a), form.add(b), form.add(c)], [true, true, false]);
        assert.equal(form.add(a), true, 'un enfant déjà là est toujours accepté');
        form.Lineage.none();
        assert.deepEqual([ids(form.children), form.add(c)], [['a', 'b'], false]);
        form.Lineage.unlimited();
        assert.equal(form.add(c), true);
    });
    it('un refus laisse l\'enfant chez son parent', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        const child = createControl(a, 'child', 0, 0, 50, 50);
        b.Lineage.none();
        assert.equal(b.add(child), false);
        assert.deepEqual([child.parent, ids(a.children)], [a, ['child']]);
    });
    it('setMax refuse ce qui n\'est pas un entier à partir de -1', () => {
        const form = createForm();
        for(const value of [-2, 1.5, '3', null, NaN]) assert.throws(() => form.Lineage.setMax(value), /integer/);
        assert.equal(form.Lineage.max, -1);
    });
    it('un contrôle qui a un parent ne devient pas une fenêtre', () => {
        const a = createControl(createForm(), 'a', 0, 0, 100, 100);
        assert.throws(() => a.Lineage.becomeForm(), /has a parent/);
    });
});

describe('Lineage : l\'ordre, de l\'arrière à l\'avant', () => {
    it('un enfant fixe se range derrière les déplaçables', () => {
        const form = createForm();
        for(const [id, canMove] of [['m1', true], ['f1', false], ['m2', true], ['f2', false]]) form.add(make(id, { canMove }));
        assert.deepEqual(ids(form.children), ['f1', 'f2', 'm1', 'm2']);
    });
    it('focus met au premier plan un enfant déplaçable, et son parent de même', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100, { canMove: true });
        createControl(form, 'b', 0, 0, 100, 100, { canMove: true });
        const a1 = createControl(a, 'a1', 0, 0, 50, 50, { canMove: true });
        createControl(a, 'a2', 0, 0, 50, 50, { canMove: true });
        a1.focus();
        assert.deepEqual([ids(form.children), ids(a.children)], [['b', 'a'], ['a2', 'a1']]);
    });
    it('un enfant fixe garde sa place', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        createControl(form, 'b', 0, 0, 100, 100);
        a.focus();
        assert.deepEqual(ids(form.children), ['a', 'b']);
    });
});

describe('Lineage : parcourir', () => {
    it('isWithin : vrai pour lui-même et ses ancêtres seulement', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        const c = createControl(form, 'c', 0, 0, 50, 50);
        assert.deepEqual([b, a, form, c].map(container => b.Lineage.isWithin(container)), [true, true, true, false]);
        assert.equal(a.Lineage.isWithin(b), false);
    });
    it('update passe chez chaque enfant, même si l\'un se retire pendant ce temps', () => {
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
