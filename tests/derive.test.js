/**
 * Theme.derive: a blank theme laid over another. It only keeps what is written
 * in it, and answers for the rest with the values of its base.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Theme, Themes } from '../theme.js';
import { Factory } from '../factory.js';

const GROUPS = ['background', 'drag', 'control', 'text'];

/** The paths of the simple values, inherited ones included (for...in). */
function leaves(object, path = []){
    const list = [];
    for(const key in object){
        if(typeof object[key] === 'object') list.push(...leaves(object[key], [...path, key]));
        else list.push([...path, key]);
    }
    return list;
}
const parent = (object, path) => path.slice(0, -1).reduce((o, k) => o[k], object);
const last = path => path[path.length - 1];
const each = fn => { for(const group of GROUPS) for(const path of leaves(new Theme()[group])) fn(group, path, `${group}.${path.join('.')}`); };

describe('Theme.derive', () => {
    it('reads all the values of the base, and follows them when it changes', () => {
        const base = new Theme('base'), theme = base.derive();
        let count = 0;
        each((group, path, label) => {
            parent(base[group], path)[last(path)] = 'nouveau ' + label;
            assert.equal(parent(theme[group], path)[last(path)], 'nouveau ' + label, label);
            count++;
        });
        assert.ok(count >= 18);
    });

    it('writing changes neither the base nor another theme laid over it; deleting brings the base back', () => {
        const base = new Theme('base'), theme = base.derive(), other = base.derive(), factory = new Theme();
        each((group, path, label) => {
            const value = parent(factory[group], path)[last(path)];
            parent(theme[group], path)[last(path)] = 'changed';
            assert.equal(parent(theme[group], path)[last(path)], 'changed', label);
            assert.equal(parent(base[group], path)[last(path)], value, label);
            assert.equal(parent(other[group], path)[last(path)], value, label);
            delete parent(theme[group], path)[last(path)];
            assert.equal(parent(theme[group], path)[last(path)], value, label);
        });
    });

    it('keeps 0 and an empty string as changes', () => {
        const base = new Theme('base');
        base.background.image.url = 'fond.png';
        const theme = base.derive();
        theme.background.rectangle.lineWidth = 0;
        theme.background.image.url = '';
        assert.deepEqual([theme.background.rectangle.lineWidth, theme.background.image.url], [0, '']);
    });

    it('only contains the changes', () => {
        const theme = new Theme('base').derive();
        theme.background.border.color = 'orange';
        assert.equal(JSON.stringify(theme.background), '{"image":{},"rectangle":{},"border":{"rectangle":{},"color":"orange"}}');
        assert.equal(JSON.stringify(theme.text), '{"font":{},"cursor":{},"margin":{}}');
    });

    it('refuses to replace a whole group, in the base as in the theme laid over it', () => {
        const base = new Theme('base');
        for(const theme of [base, base.derive(), base.clone()]){
            assert.throws(() => { theme.text.font = { size: 5 }; }, TypeError);
            assert.throws(() => { theme.background.border.rectangle = {}; }, TypeError);
        }
    });
});

describe('Control.customTheme', () => {
    it('gives the control its own theme, always the same one, without registering it in Themes', t => {
        Themes.default; // registers itself the first time
        const added = t.mock.method(Themes, 'add');
        const factory = new Factory(), a = factory.create(0, 0, 10), b = factory.create(0, 0, 10);
        const color = Themes.default.background.color;
        a.customTheme().background.color = 'orange';
        assert.equal(a.customTheme(), a.Theme);
        assert.notEqual(a.Theme, b.Theme);
        assert.deepEqual([a.Theme.background.color, b.Theme.background.color, Themes.default.background.color], ['orange', color, color]);
        assert.equal(added.mock.callCount(), 0);
    });
});

describe('Theme.setBase', () => {
    it('reads and follows the new base, no longer the old one, and keeps the changes', () => {
        const first = new Theme('a'), second = new Theme('b'), theme = first.derive();
        theme.background.border.color = 'orange';
        each((group, path, label) => { parent(second[group], path)[last(path)] = 'b ' + label; });
        assert.equal(theme.base, first);
        theme.setBase(second);
        assert.equal(theme.base, second);
        each((group, path, label) => {
            parent(first[group], path)[last(path)] = 'ancien';
            const expected = label === 'background.border.color' ? 'orange' : 'b ' + label;
            assert.equal(parent(theme[group], path)[last(path)], expected, label);
        });
        second.drag.alpha = 1;
        assert.equal(theme.drag.alpha, 1);
        assert.equal(JSON.stringify(theme.background), '{"image":{},"rectangle":{},"border":{"rectangle":{},"color":"orange"}}');
        delete theme.background.border.color;
        assert.equal(theme.background.border.color, 'b background.border.color');
    });

    it('refuses a theme without a base, and being laid over itself, without damaging anything', () => {
        const base = new Theme('a'), theme = base.derive();
        assert.equal(base.base, null);
        assert.equal(base.clone().base, null);
        assert.throws(() => base.setBase(new Theme('b')), /no base/);
        assert.throws(() => theme.setBase(theme), TypeError);
        assert.equal(theme.base, base);
        assert.equal(theme.text.font.size, base.text.font.size);
    });
});

describe('Control.setTheme', () => {
    it('gives the shared theme to a simple control; a customised control keeps its theme and its changes', () => {
        const factory = new Factory(), a = factory.create(0, 0, 10), b = factory.create(0, 0, 10), dark = new Theme('dark');
        dark.background.color = '#222';
        dark.background.border.color = '#555';
        a.customTheme().background.border.color = 'orange';
        const own = a.Theme;
        a.setTheme(dark);
        b.setTheme(dark);
        assert.equal(a.Theme, own);
        assert.equal(b.Theme, dark);
        assert.deepEqual([a.Theme.background.color, a.Theme.background.border.color], ['#222', 'orange']);
        // Customised afterwards: laid over the dark theme, which does not change.
        b.customTheme().background.color = 'rouge';
        assert.deepEqual([b.Theme.background.border.color, b.Theme.base, dark.background.color], ['#555', dark, '#222']);
    });

    it('refuses the own theme of another control', () => {
        const factory = new Factory(), a = factory.create(0, 0, 10), b = factory.create(0, 0, 10);
        const before = b.Theme;
        assert.throws(() => b.setTheme(a.customTheme()), /another control/);
        assert.equal(b.Theme, before);
    });
});
