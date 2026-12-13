/**
 * Sauvegarder et relire les thèmes : Theme.toJSON / fromJSON, Themes.toJSON / fromJSON.
 * Tout passe par du texte (JSON.stringify puis JSON.parse), comme une vraie sauvegarde.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Theme, Themes } from '../theme.js';
import { Factory } from '../factory.js';

const GROUPS = ['background', 'drag', 'control', 'text'];
const text = value => JSON.parse(JSON.stringify(value));

/** Les chemins des valeurs simples d'un thème : [['background', 'color'], ...]. */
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

/** Un thème dont chaque valeur diffère de celle d'usine. */
function modified(name){
    const theme = new Theme(name);
    PATHS.forEach((path, i) => write(theme, path, typeof read(theme, path) === 'number' ? 100 + i : `valeur_${i}`));
    return theme;
}

describe('Theme : toJSON et fromJSON', () => {
    it('un thème partagé garde son nom et toutes ses valeurs', () => {
        const source = modified('source'), json = text(source), theme = new Theme('autre');
        assert.deepEqual([json.version, json.name, 'base' in json], [1, 'source', false]);
        theme.fromJSON(json);
        assert.deepEqual(values(theme), values(source));
        assert.equal(theme.name, 'autre');
    });

    it('modifier le JSON ne modifie pas le thème', () => {
        const theme = new Theme(), json = theme.toJSON();
        json.background.border.color = 'changé';
        assert.notEqual(theme.background.border.color, 'changé');
    });

    it('une valeur absente reste comme elle est, une valeur inconnue est ignorée', () => {
        const theme = modified('a'), before = values(theme);
        theme.fromJSON({ version: 1, background: { color: 'x', inconnu: 1 }, text: { font: {} }, inconnu: {} });
        assert.equal(theme.background.color, 'x');
        assert.equal('inconnu' in theme.background, false);
        theme.background.color = before[PATHS.findIndex(path => path.join('.') === 'background.color')];
        assert.deepEqual(values(theme), before);
    });

    it('une valeur du mauvais type est refusée, sans rien changer', () => {
        for(const path of PATHS){
            const theme = modified('a'), before = values(theme), json = text(new Theme());
            write(json, path, typeof read(json, path) === 'number' ? 'texte' : 12);
            assert.throws(() => theme.fromJSON(json), { name: 'TypeError', message: new RegExp(path.join('\\.')) });
            assert.deepEqual(values(theme), before);
        }
        for(const json of [null, 'texte', {}, { version: 2 }, { version: 1, text: 5 }, { version: 1, text: { font: 'Arial' } }, { version: 1, drag: { alpha: NaN } }])
            assert.throws(() => new Theme().fromJSON(json), TypeError);
    });

    it('un thème sauvegardé avant les contrôles de base (sans control) se relit : leurs couleurs restent', () => {
        const json = text(new Theme('json-old'));
        delete json.control;
        const theme = new Theme('json-old');
        theme.control.color = '#123456';
        theme.fromJSON(json);
        assert.equal(theme.control.color, '#123456');
    });

    it('un thème posé sur un autre garde le nom de sa base et ses seules modifications', () => {
        const base = Themes.add(new Theme('json-base')), theme = base.derive();
        theme.background.border.color = 'orange';
        theme.background.rectangle.lineWidth = 0;
        const json = text(theme);
        assert.deepEqual(json, { version: 1, base: 'json-base',
            background: { image: {}, rectangle: { lineWidth: 0 }, border: { color: 'orange', rectangle: {} } },
            drag: {}, control: { rectangle: {}, hover: {}, pressed: {}, focus: {}, disabled: {} }, text: { font: {}, cursor: {}, margin: {} } });

        // Relu par un thème posé ailleurs, avec d'autres modifications : elles disparaissent.
        const other = Themes.default.derive();
        other.drag.alpha = 1;
        other.background.color = 'vert';
        other.fromJSON(json);
        assert.equal(other.base, base);
        assert.deepEqual(text(other), json);
        base.background.color = 'nouveau';
        assert.equal(other.background.color, 'nouveau');
    });

    it('une erreur laisse intact un thème posé sur un autre', () => {
        const base = Themes.add(new Theme('json-intact')), theme = base.derive();
        theme.drag.alpha = 1;
        const before = text(theme);
        assert.throws(() => theme.fromJSON({ version: 1, base: 'default', drag: { alpha: 'x' } }), TypeError);
        assert.deepEqual(text(theme), before);
        assert.equal(theme.base, base);
    });

    it('clone() d\'un thème posé sur un autre est complet et indépendant', () => {
        const base = modified('base'), theme = base.derive();
        theme.background.color = 'orange';
        const clone = theme.clone('copie'), before = values(theme);
        assert.equal(clone.base, null);
        assert.deepEqual(values(clone), before);
        base.text.font.size = 1;
        assert.notEqual(clone.text.font.size, 1);
    });
});

describe('Themes : toJSON et fromJSON', () => {
    it('contient le thème par défaut, et relit tout à l\'identique', () => {
        const shared = Themes.add(new Theme('json-partage'));
        shared.background.color = '#222';
        const saved = text(Themes.toJSON());
        assert.ok(saved.themes.some(theme => theme.name === 'default'));
        const control = new Factory().create(0, 0, 10);
        control.setTheme(shared);
        shared.background.color = 'rose';
        Themes.fromJSON(saved);
        // Modifié sur place : le contrôle suit sans qu'on lui redonne son thème.
        assert.equal(Themes.get('json-partage'), shared);
        assert.equal(control.Theme.background.color, '#222');
        assert.deepEqual(text(Themes.toJSON()), saved);
    });

    it('ajoute un thème inconnu, et laisse ceux qui sont absents du JSON', () => {
        const kept = Themes.add(new Theme('json-absent')), json = text(modified('json-nouveau'));
        Themes.fromJSON({ version: 1, themes: [json] });
        assert.deepEqual(text(Themes.get('json-nouveau')), json);
        assert.equal(Themes.get('json-absent'), kept);
    });

    it('tout ou rien : un seul mauvais thème, et aucun ne change', () => {
        Themes.add(new Theme('json-a'));
        const before = text(Themes.toJSON());
        const good = text(modified('json-a')), fresh = text(modified('json-jamais')), bad = { version: 1, name: 'json-mauvais', drag: { alpha: 'x' } };
        for(const themes of [[good, fresh, bad], [good, fresh, { version: 1 }], [good, fresh, null]]){
            assert.throws(() => Themes.fromJSON({ version: 1, themes }), TypeError);
            assert.deepEqual(text(Themes.toJSON()), before);
        }
        for(const json of [null, {}, { version: 2, themes: [] }, { version: 1 }]) assert.throws(() => Themes.fromJSON(json), TypeError);
    });

    it('refuse de partager un thème posé sur un autre', () => {
        assert.throws(() => Themes.add(new Theme('json-base2').derive('json-pose')), /clone/);
        assert.equal(Themes.get('json-pose'), null);
    });
});
