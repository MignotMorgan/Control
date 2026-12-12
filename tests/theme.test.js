/**
 * Theme.clone (point 24) : le clone doit reprendre toutes les valeurs de
 * l'original, et rester indépendant de lui.
 *
 * Le test parcourt les trois familles de réglages (background, drag, text)
 * feuille par feuille : un réglage ajouté plus tard dans l'une d'elles et
 * oublié dans clone() fera échouer le test.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Theme } from '../theme.js';

const GROUPS = ['background', 'drag', 'text'];

/** Liste les chemins des valeurs simples d'un objet : [['font', 'size'], ...]. */
function leaves(object, path = []){
    const list = [];
    for(const key of Object.keys(object)){
        const value = object[key];
        if(value !== null && typeof value === 'object') list.push(...leaves(value, [...path, key]));
        else list.push([...path, key]);
    }
    return list;
}
function read(object, path){ return path.reduce((o, k) => o[k], object); }
function write(object, path, value){ read(object, path.slice(0, -1))[path[path.length - 1]] = value; }

/** Un thème dont chaque valeur diffère de celle d'usine. */
function modifiedTheme(){
    const theme = new Theme('source');
    let n = 0;
    for(const group of GROUPS)
        for(const path of leaves(theme[group])){
            const old = read(theme[group], path);
            write(theme[group], path, typeof old === 'number' ? old + 1 + n++ : `valeur_${n++}`);
        }
    return theme;
}

describe('Theme.clone (point 24)', () => {
    it('reprend toutes les valeurs, y compris celles du texte', () => {
        const source = modifiedTheme();
        const clone = source.clone('copie');
        for(const group of GROUPS)
            for(const path of leaves(source[group]))
                assert.equal(read(clone[group], path), read(source[group], path), `${group}.${path.join('.')}`);
    });

    it('garde le nom demandé, ou celui de l\'original', () => {
        const source = new Theme('source');
        assert.equal(source.clone('copie').name, 'copie');
        assert.equal(source.clone().name, 'source');
    });

    it('ne partage aucun objet avec l\'original', () => {
        const source = modifiedTheme();
        const before = modifiedTheme();
        const clone = source.clone('copie');
        for(const group of GROUPS)
            for(const path of leaves(clone[group])) write(clone[group], path, 'changé');
        for(const group of GROUPS)
            for(const path of leaves(source[group]))
                assert.equal(read(source[group], path), read(before[group], path), `${group}.${path.join('.')}`);
    });
});
