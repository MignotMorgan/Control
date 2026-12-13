/**
 * Saving and reading the themes back: Theme.toJSON / fromJSON, Themes.toJSON / fromJSON.
 * Everything goes through text (JSON.stringify then JSON.parse), like a real save.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Theme, Themes } from '../theme.js';
import { Factory } from '../factory.js';

const GROUPS = ['background', 'drag', 'control', 'text'];
const text = value => JSON.parse(JSON.stringify(value));

/** The paths of the simple values of a theme: [['background', 'color'], ...]. */
function leaves(object, path = []){
    const list = [];
    for(const key in object){
        if(typeof object[key] === 'object') list.push(...leaves(object[key], [...path, key]));
        else list.push([...path, key]);
    }
    return list;
}
const PATHS = GROUPS.flatMap(group => leaves(new Theme()[group], [group]));
const read = (object, path) => path.reduce((o, k) => o[k], object);
const write = (object, path, value) => { read(object, path.slice(0, -1))[path[path.length - 1]] = value; };
const values = theme => PATHS.map(path => read(theme, path));

/** A theme whose every value differs from the factory one. */
function modified(name){
    const theme = new Theme(name);
    PATHS.forEach((path, i) => write(theme, path, typeof read(theme, path) === 'number' ? 100 + i : `valeur_${i}`));
    return theme;
}

describe('Theme: toJSON and fromJSON', () => {
    it('a shared theme keeps its name and all its values', () => {
        const source = modified('source'), json = text(source), theme = new Theme('autre');
        assert.deepEqual([json.version, json.name, 'base' in json], [1, 'source', false]);
        theme.fromJSON(json);
        assert.deepEqual(values(theme), values(source));
        assert.equal(theme.name, 'autre');
    });

    it('changing the JSON does not change the theme', () => {
        const theme = new Theme(), json = theme.toJSON();
        json.background.border.color = 'changed';
        assert.notEqual(theme.background.border.color, 'changed');
    });

    it('a missing value stays as it is, an unknown value is ignored', () => {
        const theme = modified('a'), before = values(theme);
        theme.fromJSON({ version: 1, background: { color: 'x', unknown: 1 }, text: { font: {} }, unknown: {} });
        assert.equal(theme.background.color, 'x');
        assert.equal('unknown' in theme.background, false);
        theme.background.color = before[PATHS.findIndex(path => path.join('.') === 'background.color')];
        assert.deepEqual(values(theme), before);
    });

    it('a value of the wrong type is refused, without changing anything', () => {
        for(const path of PATHS){
            const theme = modified('a'), before = values(theme), json = text(new Theme());
            write(json, path, typeof read(json, path) === 'number' ? 'text' : 12);
            assert.throws(() => theme.fromJSON(json), { name: 'TypeError', message: new RegExp(path.join('\\.')) });
            assert.deepEqual(values(theme), before);
        }
        for(const json of [null, 'text', {}, { version: 2 }, { version: 1, text: 5 }, { version: 1, text: { font: 'Arial' } }, { version: 1, drag: { alpha: NaN } }])
            assert.throws(() => new Theme().fromJSON(json), TypeError);
    });

    it('a theme saved before the basic controls (without control) can be read: their colours stay', () => {
        const json = text(new Theme('json-old'));
        delete json.control;
        const theme = new Theme('json-old');
        theme.control.color = '#123456';
        theme.fromJSON(json);
        assert.equal(theme.control.color, '#123456');
    });

    it('a theme laid over another keeps the name of its base and only its changes', () => {
        const base = Themes.add(new Theme('json-base')), theme = base.derive();
        theme.background.border.color = 'orange';
        theme.background.rectangle.lineWidth = 0;
        const json = text(theme);
        assert.deepEqual(json, { version: 1, base: 'json-base',
            background: { image: {}, rectangle: { lineWidth: 0 }, border: { color: 'orange', rectangle: {} } },
            drag: {}, control: { rectangle: {}, hover: {}, pressed: {}, focus: {}, disabled: {}, shade: {} }, text: { font: {}, cursor: {}, margin: {} } });

        // Read by a theme laid elsewhere, with other changes: they disappear.
        const other = Themes.default.derive();
        other.drag.alpha = 1;
        other.background.color = 'vert';
        other.fromJSON(json);
        assert.equal(other.base, base);
        assert.deepEqual(text(other), json);
        base.background.color = 'nouveau';
        assert.equal(other.background.color, 'nouveau');
    });

    it('an error leaves intact a theme laid over another', () => {
        const base = Themes.add(new Theme('json-intact')), theme = base.derive();
        theme.drag.alpha = 1;
        const before = text(theme);
        assert.throws(() => theme.fromJSON({ version: 1, base: 'default', drag: { alpha: 'x' } }), TypeError);
        assert.deepEqual(text(theme), before);
        assert.equal(theme.base, base);
    });

    it('clone() of a theme laid over another is complete and independent', () => {
        const base = modified('base'), theme = base.derive();
        theme.background.color = 'orange';
        const clone = theme.clone('copie'), before = values(theme);
        assert.equal(clone.base, null);
        assert.deepEqual(values(clone), before);
        base.text.font.size = 1;
        assert.notEqual(clone.text.font.size, 1);
    });
});

describe('Themes: toJSON and fromJSON', () => {
    it('contains the default theme, and reads everything back identically', () => {
        const shared = Themes.add(new Theme('json-partage'));
        shared.background.color = '#222';
        const saved = text(Themes.toJSON());
        assert.ok(saved.themes.some(theme => theme.name === 'default'));
        const control = new Factory().create(0, 0, 10);
        control.setTheme(shared);
        shared.background.color = 'rose';
        Themes.fromJSON(saved);
        // Changed in place: the control follows without being given its theme again.
        assert.equal(Themes.get('json-partage'), shared);
        assert.equal(control.theme.background.color, '#222');
        assert.deepEqual(text(Themes.toJSON()), saved);
    });

    it('adds an unknown theme, and leaves those missing from the JSON', () => {
        const kept = Themes.add(new Theme('json-absent')), json = text(modified('json-nouveau'));
        Themes.fromJSON({ version: 1, themes: [json] });
        assert.deepEqual(text(Themes.get('json-nouveau')), json);
        assert.equal(Themes.get('json-absent'), kept);
    });

    it('all or nothing: a single bad theme, and none changes', () => {
        Themes.add(new Theme('json-a'));
        const before = text(Themes.toJSON());
        const good = text(modified('json-a')), fresh = text(modified('json-never')), bad = { version: 1, name: 'json-bad', drag: { alpha: 'x' } };
        for(const themes of [[good, fresh, bad], [good, fresh, { version: 1 }], [good, fresh, null]]){
            assert.throws(() => Themes.fromJSON({ version: 1, themes }), TypeError);
            assert.deepEqual(text(Themes.toJSON()), before);
        }
        for(const json of [null, {}, { version: 2, themes: [] }, { version: 1 }]) assert.throws(() => Themes.fromJSON(json), TypeError);
    });

    it('refuses to share a theme laid over another', () => {
        assert.throws(() => Themes.add(new Theme('json-base2').derive('json-pose')), /clone/);
        assert.equal(Themes.get('json-pose'), null);
    });
});
