/**
 * Theme.clone: the clone must take all the values of
 * the original, and stay independent from it.
 *
 * The test walks the families of settings (GROUPS)
 * leaf by leaf: a setting added later to one of them and
 * forgotten in clone() will make the test fail.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Theme } from '../theme.js';

const GROUPS = ['background', 'drag', 'control', 'text'];

/** Lists the paths of the simple values of an object: [['font', 'size'], ...]. */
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

/** A theme whose every value differs from the factory one. */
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

describe('Theme.clone', () => {
    it('takes all the values, those of the text included', () => {
        const source = modifiedTheme();
        const clone = source.clone('copie');
        for(const group of GROUPS)
            for(const path of leaves(source[group]))
                assert.equal(read(clone[group], path), read(source[group], path), `${group}.${path.join('.')}`);
    });

    it('keeps the requested name, or that of the original', () => {
        const source = new Theme('source');
        assert.equal(source.clone('copie').name, 'copie');
        assert.equal(source.clone().name, 'source');
    });

    it('shares no object with the original', () => {
        const source = modifiedTheme();
        const before = modifiedTheme();
        const clone = source.clone('copie');
        for(const group of GROUPS)
            for(const path of leaves(clone[group])) write(clone[group], path, 'changed');
        for(const group of GROUPS)
            for(const path of leaves(source[group]))
                assert.equal(read(source[group], path), read(before[group], path), `${group}.${path.join('.')}`);
    });
});
