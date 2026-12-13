/** La barre de défilement et la liste. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryList } from '../Controls/controllist.js';
import { createForm, createControl, box } from './helpers.js';

// La fenêtre est en (100, 50), bords de 10 : un contrôle posé en (x, y) est en (110 + x, 60 + y) dans la page.
let form, dispatcher;
const keys = (key, ...mods) => ({ key, keyCode: 0, shift: false, ctrl: mods.includes('ctrl'), alt: false, meta: false, capslock: null });
const press = (...names) => names.map(name => dispatcher.keyDown(keys(name)));
const down = (x, y) => dispatcher.pointerDown('left', x, y);
const move = (x, y) => dispatcher.pointerMove(x, y, 1);
const up = (x, y) => dispatcher.pointerUp('left', x, y);
function drawn(){
    form.Paint.calls = [];
    dispatcher.frame();
    return form.Paint;
}

describe('ControlScrollBar', () => {
    /** Une barre de 20 × 200 en (110, 60) dans la page ; max 100, page 100 : la poignée fait la moitié, 1 pixel vaut 1. */
    function bar(flags = {}, width = 20, height = 200){
        form = createForm();
        dispatcher = new Dispatcher();
        const control = Object.assign(new FactoryScrollBar().create(0, 0, width, height), { max: 100, page: 100, ...flags });
        control.changes = 0;
        control.onChange = () => control.changes++;
        form.add(control);
        return control;
    }
    it('value reste entre 0 et max, dans quelque ordre qu\'on les écrive ; l\'écrire n\'appelle pas onChange', () => {
        const b = bar({ max: 0 });
        b.value = 50;
        assert.equal(b.value, 0);
        b.max = 80;
        assert.equal(b.value, 50);
        b.max = 30;
        assert.equal(b.value, 30);
        for(const bad of [-5, NaN, undefined]){ b.value = bad; assert.equal(b.value, 0); }
        assert.equal(b.changes, 0);
    });
    it('la poignée dit la part visible et la position ; rien à défiler, pas de poignée', () => {
        const b = bar();
        assert.deepEqual(b.thumb(), { start: 0, length: 100 });
        b.value = 100;
        assert.deepEqual(b.thumb(), { start: 100, length: 100 });
        b.max = 1e6;
        assert.equal(b.thumb().length, 16, 'jamais trop petite pour être saisie');
        for(const max of [0, -5]){ b.max = max; assert.equal(b.thumb(), null); }
        down(120, 100); up(120, 100);
        assert.equal(b.changes, 0);
        drawn();
    });
    it('glisser la poignée suit la souris, même hors de la barre, jusqu\'au relâchement', () => {
        const b = bar();
        down(120, 80);
        assert.deepEqual([b.value, b.changes, b.dragging], [0, 0, true], 'saisir ne bouge rien');
        move(120, 110);
        assert.deepEqual([b.value, b.changes], [30, 1]);
        move(400, 140); dispatcher.frame();
        assert.equal(b.value, 60);
        move(400, 900); dispatcher.frame();
        assert.equal(b.value, 100);
        up(400, 900); dispatcher.frame();
        dispatcher.pointerMove(120, 70, 0); dispatcher.frame();
        assert.deepEqual([b.value, b.dragging], [100, false]);
    });
    it('appuyer à côté de la poignée l\'amène sous la souris, et la tient', () => {
        const b = bar();
        down(120, 210);
        assert.equal(b.value, 100);
        move(120, 190);
        assert.equal(b.value, 80);
        up(120, 190);
    });
    it('un appui abandonné, un retrait ou une désactivation arrêtent le glisser', () => {
        for(const stop of [() => dispatcher.longPress(), b => form.remove(b), b => { b.enabled = false; }]){
            const b = bar();
            down(120, 80);
            stop(b);
            b.mouseDrag();
            move(120, 150); dispatcher.frame();
            assert.deepEqual([b.value, b.dragging], [0, false]);
        }
    });
    it('la molette avance de trois pas par cran, et laisse la page défiler au bout', () => {
        const b = bar({ step: 2 });
        dispatcher.pointerMove(120, 100, 0);
        assert.deepEqual([dispatcher.wheel(0, -100), b.value], [false, 0]);
        assert.deepEqual([dispatcher.wheel(0, 100), b.value, b.changes], [true, 6, 1]);
        b.value = 100;
        assert.equal(dispatcher.wheel(0, 100), false);
    });
    it('les touches : flèches, pages, début et fin ; les autres restent au support', () => {
        const b = bar({ page: 10, step: 2 });
        b.focus();
        const after = name => { const [used] = press(name); return [used, b.value]; };
        assert.deepEqual(after('ArrowDown'), [true, 2]);
        assert.deepEqual(after('ArrowRight'), [true, 4]);
        assert.deepEqual(after('ArrowUp'), [true, 2]);
        assert.deepEqual(after('ArrowLeft'), [true, 0]);
        assert.deepEqual(after('PageDown'), [true, 10]);
        assert.deepEqual(after('PageUp'), [true, 0]);
        assert.deepEqual(after('End'), [true, 100]);
        assert.deepEqual(after('Home'), [true, 0]);
        assert.deepEqual(after('a'), [false, 0]);
        assert.equal(dispatcher.keyDown(keys('End', 'ctrl')), false);
        assert.equal(b.value, 0);
    });
    it('horizontale : tout se fait dans la largeur', () => {
        const b = bar({ horizontal: true }, 200, 20);
        assert.deepEqual(b.thumb(), { start: 0, length: 100 });
        down(120, 70); move(150, 70); up(150, 70);
        assert.equal(b.value, 30);
        dispatcher.pointerMove(120, 70, 0);
        dispatcher.wheel(100, 0);
        assert.equal(b.value, 33);
        assert.ok(drawn().named('fillRectangle').some(call => call[0] === 43 && call[2] === 100 && call[3] === 16));
    });
});

describe('ControlList', () => {
    /** Une liste en (110, 60) dans la page, 200 × 104, bords de 2 : cinq lignes de 20. */
    function list(count, flags = {}){
        form = createForm();
        dispatcher = new Dispatcher();
        const control = Object.assign(new FactoryList().create(0, 0, 200, 104), { rowHeight: 20, items: Array.from({ length: count }, (_, i) => 'ligne ' + i), ...flags });
        control.changes = [];
        control.onChange = () => control.changes.push(control.selectedIndex);
        form.add(control);
        dispatcher.frame();
        return control;
    }
    const click = (x, y) => { down(x, y); up(x, y); };
    const rowY = i => 62 + i * 20 + 10;
    const texts = () => drawn().named('drawText').map(call => call[2]);

    it('cliquer une ligne la choisit ; le vide sous la dernière ne change rien', () => {
        const l = list(3);
        assert.deepEqual([l.selectedIndex, l.selectedItem], [-1, null]);
        click(130, rowY(1));
        assert.deepEqual([l.selectedIndex, l.selectedItem, l.changes], [1, 'ligne 1', [1]]);
        click(130, rowY(1));
        click(130, rowY(4));
        click(110, 60);
        assert.deepEqual([l.selectedIndex, l.changes], [1, [1]]);
        assert.equal(Core.focus, l);
    });
    it('les touches : flèches, pages, début, fin ; la ligne choisie reste visible', () => {
        const l = list(20);
        l.focus();
        assert.deepEqual(press('ArrowDown', 'ArrowDown', 'ArrowUp'), [true, true, true]);
        assert.deepEqual(l.changes, [0, 1, 0]);
        press('ArrowUp');
        assert.equal(l.changes.length, 3, 'déjà en haut');
        press('PageDown');
        assert.equal(l.selectedIndex, 4);
        press('End');
        assert.deepEqual([l.selectedIndex, l.scrollBar.value], [19, 15]);
        press('PageUp', 'PageUp');
        assert.deepEqual([l.selectedIndex, l.scrollBar.value], [11, 11]);
        press('Home');
        assert.deepEqual([l.selectedIndex, l.scrollBar.value], [0, 0]);
        assert.deepEqual(press('a', 'Enter', ' '), [false, false, false]);
        l.selectedIndex = -1;
        press('ArrowUp');
        assert.equal(l.selectedIndex, 19);
    });
    it('écrire selectedIndex montre la ligne sans appeler onChange ; une ligne qui n\'existe pas : aucune', () => {
        const l = list(20);
        l.selectedIndex = 10;
        assert.deepEqual([l.selectedIndex, l.scrollBar.value, l.changes], [10, 6, []]);
        for(const bad of [20, -3, 1.5, 'a']){ l.selectedIndex = bad; assert.equal(l.selectedIndex, -1); }
        l.select(99);
        assert.deepEqual(l.changes, []);
    });
    it('seules les lignes visibles sont dessinées, même au milieu de dix mille', () => {
        const l = list(10000);
        assert.deepEqual(texts(), ['ligne 0', 'ligne 1', 'ligne 2', 'ligne 3', 'ligne 4']);
        l.scrollBar.value = 5000.5;
        assert.deepEqual(texts(), ['ligne 5000', 'ligne 5001', 'ligne 5002', 'ligne 5003', 'ligne 5004', 'ligne 5005']);
        l.scrollBar.value = 1e9;
        assert.equal(texts().at(-1), 'ligne 9999');
    });
    it('la barre n\'existe que s\'il y a de quoi défiler, et suit la taille, la place et le thème de la liste', () => {
        const l = list(3);
        assert.deepEqual([l.scrollBar.visible, l.scrollBar.enabled, l.rowsRectangle().width], [false, false, 196]);
        for(let i = 0; i < 10; i++) l.items.push('x');
        dispatcher.frame();
        assert.deepEqual([l.scrollBar.visible, l.scrollBar.max, l.scrollBar.page, l.rowsRectangle().width], [true, 8, 5, 182]);
        assert.deepEqual(box(l.scrollBar), [194, 12, 14, 100]);
        l.Resize.to(150, 64); l.Move.to(50, 40);
        l.customTheme().control.color = '#123456';
        dispatcher.frame();
        assert.deepEqual(box(l.scrollBar), [184, 42, 14, 60]);
        assert.equal(l.scrollBar.Theme, l.Theme);
    });
    it('la molette et la barre font défiler ; le focus reste à la liste ; on choisit la ligne montrée', () => {
        const l = list(20);
        dispatcher.pointerMove(130, rowY(0), 0);
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(l.scrollBar.value, 3);
        click(130, rowY(0));
        assert.equal(l.selectedIndex, 3);
        down(300, 160); up(300, 160);
        assert.deepEqual([l.scrollBar.value, Core.focus, l.selectedIndex], [15, l, 3]);
        assert.equal(dispatcher.wheel(0, 100), false);
    });
    it('les éléments peuvent être des objets, et disparaître', () => {
        const l = list(0, { items: [{ name: 'Ana' }, { name: 'Bo' }] });
        l.itemText = user => user.name;
        assert.deepEqual(texts(), ['Ana', 'Bo']);
        l.select(1);
        assert.equal(l.selectedItem.name, 'Bo');
        l.items.pop();
        assert.deepEqual([l.selectedIndex, l.selectedItem], [-1, null]);
        l.items = [];
        press('ArrowDown', 'End', 'PageDown', 'Home');
        assert.equal(l.selectedIndex, -1);
        assert.deepEqual(texts(), []);
    });
    it('la ligne choisie et la ligne survolée se voient', () => {
        const l = list(3);
        const theme = l.Theme.control;
        l.selectedIndex = 0;
        dispatcher.pointerMove(130, rowY(2), 0);
        const paint = drawn();
        assert.deepEqual(paint.named('fillRectangle').filter(call => call[4] === theme.accent), [[12, 12, 196, 20, theme.accent]]);
        assert.deepEqual(paint.named('fillRectangle').filter(call => call[4] === theme.hover.color), [[12, 52, 196, 20, theme.hover.color]]);
        assert.equal(paint.named('drawText')[0][3].color, theme.accentText);
    });
    it('désactivée, ou dans un contrôle désactivé, rien ne la change', () => {
        const l = list(20);
        l.focus();
        l.enabled = false;
        click(130, rowY(1)); press('End');
        assert.deepEqual([l.selectedIndex, l.scrollBar.usable], [-1, false]);
        const panel = createControl(form, 'p', 250, 0, 220, 130, { enabled: false });
        l.enabled = true;
        panel.add(l);
        l.focus();
        press('End');
        assert.equal(l.selectedIndex, -1);
        drawn();
    });
});
