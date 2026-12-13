/** Les contrôles de base : l'étiquette, le bouton, la case à cocher ; et le clic et les touches dont ils se servent. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { createForm, createControl } from './helpers.js';

// La fenêtre est en (100, 50), bords de 10 : un contrôle posé en (x, y) est en (110 + x, 60 + y) dans la page.
let form, dispatcher;
function scene(){
    form = createForm();
    dispatcher = new Dispatcher();
}
/** Ajoute un contrôle de cette fabrique, en (20, 20), 100 × 30 ; il est sous (140, 90) dans la page. */
function put(factory, flags = {}, x = 20, y = 20){
    const control = Object.assign(factory.create(x, y, 100, 30), flags);
    form.add(control);
    return control;
}
const ON = [140, 90];
const OFF = [400, 300];
const keys = (key, ...mods) => ({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta'), capslock: null, repeat: mods.includes('repeat') });
function click(at = ON){ dispatcher.pointerDown('left', ...at); dispatcher.pointerUp('left', ...at); }
/** Les ordres de dessin d'une image. */
function drawn(){
    form.Paint.calls = [];
    dispatcher.frame();
    return form.Paint;
}

describe('Mouse.click : appuyer et relâcher sur le même contrôle', () => {
    /** Note les appels du contrôle posé sous ON. */
    function spied(flags = {}){
        scene();
        const control = createControl(form, 'c', 20, 20, 100, 30, flags);
        const calls = [];
        for(const name of ['leftDown', 'leftUp', 'click']) control.Mouse[name] = () => calls.push(name);
        return { control, calls };
    }
    it('un clic vient après leftDown et leftUp', () => {
        const { calls } = spied();
        click();
        assert.deepEqual(calls, ['leftDown', 'leftUp', 'click']);
        assert.equal(Core.mouse.leftControl, null);
    });
    it('appuyer dessus et relâcher ailleurs, ou l\'inverse, n\'est pas un clic', () => {
        const { calls } = spied();
        dispatcher.pointerDown('left', ...ON); dispatcher.pointerUp('left', ...OFF);
        dispatcher.pointerDown('left', ...OFF); dispatcher.pointerUp('left', ...ON);
        assert.deepEqual(calls, ['leftDown', 'leftUp']);
    });
    it('un appui long, un geste interrompu, un relâchement perdu ou la perte du focus ne sont pas des clics', () => {
        for(const end of [() => { dispatcher.longPress(); dispatcher.pointerUp('right', ...ON); }, () => dispatcher.pointerCancel(),
            () => dispatcher.pointerMove(...ON, 0), () => dispatcher.blur()]){
            const { calls } = spied();
            dispatcher.pointerDown('left', ...ON);
            end();
            assert.deepEqual(calls, ['leftDown', 'leftUp']);
            assert.equal(Core.mouse.leftControl, null);
        }
    });
    it('un autre bouton n\'est pas un clic', () => {
        const { calls } = spied();
        for(const button of ['right', 'middle']){ dispatcher.pointerDown(button, ...ON); dispatcher.pointerUp(button, ...ON); }
        assert.deepEqual(calls, []);
    });
    it('un contrôle qu\'on peut glisser reçoit le clic s\'il n\'a pas bougé, pas s\'il a été glissé', () => {
        const { calls } = spied({ canDrag: true, canMove: true });
        click();
        assert.deepEqual(calls, ['leftDown', 'leftUp', 'click']);
        calls.length = 0;
        dispatcher.pointerDown('left', ...ON);
        dispatcher.pointerMove(200, 150, 1);
        dispatcher.pointerUp('left', 200, 150);
        assert.deepEqual(calls, []);
    });
    it('un contrôle retiré ou supprimé avant le relâchement ne reçoit pas le clic', () => {
        for(const gone of [control => form.remove(control), control => control.dispose()]){
            const { control, calls } = spied();
            dispatcher.pointerDown('left', ...ON);
            gone(control);
            dispatcher.pointerUp('left', ...ON);
            assert.deepEqual(calls, ['leftDown']);
        }
        const { control, calls } = spied();
        control.Mouse.leftUp = () => control.dispose();
        click();
        assert.deepEqual(calls, ['leftDown'], 'supprimé par son propre leftUp');
    });
});

describe('usable : un contrôle désactivé, ou dans un contrôle désactivé', () => {
    it('usable suit enabled, jusqu\'à la fenêtre', () => {
        scene();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const b = createControl(a, 'b', 0, 0, 50, 50);
        assert.deepEqual([form.usable, a.usable, b.usable], [true, true, true]);
        a.enabled = false;
        assert.deepEqual([form.usable, a.usable, b.usable], [true, false, false]);
        a.enabled = true; b.enabled = false;
        assert.deepEqual([a.usable, b.usable], [true, false]);
        form.enabled = false;
        assert.deepEqual([form.usable, a.usable], [true, true], 'une fenêtre ignore enabled');
    });
    it('il ne reçoit plus les touches, même s\'il a encore le focus', () => {
        scene();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const seen = [];
        a.Keyboard.keyDown = () => seen.push('down');
        a.Keyboard.keyUp = () => seen.push('up');
        a.focus();
        dispatcher.keyDown(keys('x')); dispatcher.keyUp(keys('x'));
        a.enabled = false;
        dispatcher.keyDown(keys('x')); dispatcher.keyUp(keys('x'));
        assert.deepEqual(seen, ['down', 'up']);
    });
});

describe('ControlLabel', () => {
    it('écrit son texte, aligné et coupé à son rectangle, sans fond', () => {
        scene();
        const label = put(new FactoryLabel(), { text: 'abc' });
        const paint = () => { const p = drawn(); return { x: p.named('drawText')[0][0], clip: p.named('clip')[0] }; };
        // Le contrôle est en (30, 30) dans la fenêtre ; « abc » mesure 24.
        assert.deepEqual(paint(), { x: 30, clip: [30, 30, 100, 30] });
        label.align = 'center';
        assert.equal(paint().x, 68);
        label.align = 'right';
        assert.equal(paint().x, 106);
        const fills = drawn().named('fillRectangle').filter(([x, y]) => x === 30 && y === 30);
        assert.deepEqual(fills, []);
        label.text = '';
        assert.deepEqual(drawn().named('drawText'), []);
        label.text = 12;
        assert.equal(drawn().named('drawText')[0][2], '12');
    });
    it('garde les retours à la ligne, et centre le tout en hauteur', () => {
        scene();
        put(new FactoryLabel(), { text: 'a\nb' });
        const [a, b] = drawn().named('drawText');
        assert.deepEqual([a[2], b[2], b[1] - a[1]], ['a', 'b', 19]);
    });
    it('ne prend pas le focus : son parent l\'a', () => {
        scene();
        put(new FactoryLabel(), { text: 'abc' });
        click();
        assert.equal(Core.focus, form);
    });
});

describe('ControlButton', () => {
    function button(flags = {}){
        scene();
        const control = put(new FactoryButton(), { text: 'OK', ...flags });
        control.clicks = 0;
        control.onClick = () => control.clicks++;
        return control;
    }
    it('le clic, Espace et Entrée appellent onClick ; une touche tenue, une seule fois', () => {
        const b = button();
        click();
        assert.deepEqual([b.clicks, Core.focus], [1, b]);
        assert.deepEqual([keys(' '), keys('Enter')].map(k => dispatcher.keyDown(k)), [true, true]);
        assert.equal(b.clicks, 3);
        assert.equal(dispatcher.keyDown(keys(' ', 'repeat')), true, 'la page ne doit toujours pas défiler');
        assert.equal(b.clicks, 3);
    });
    it('les autres touches et les raccourcis ne l\'actionnent pas, et restent au support', () => {
        const b = button();
        b.focus();
        for(const k of [keys('a'), keys('Escape'), keys(' ', 'ctrl'), keys('Enter', 'alt'), keys('Enter', 'meta')]) assert.equal(dispatcher.keyDown(k), false);
        assert.equal(b.clicks, 0);
    });
    it('hovered et pressed suivent la souris', () => {
        const b = button();
        const state = () => [b.hovered, b.pressed];
        assert.deepEqual(state(), [false, false]);
        dispatcher.pointerMove(...ON, 0);
        assert.deepEqual(state(), [true, false]);
        dispatcher.pointerDown('left', ...ON);
        assert.deepEqual(state(), [true, true]);
        dispatcher.pointerMove(...OFF, 1);
        assert.deepEqual(state(), [false, false]);
        dispatcher.pointerMove(...ON, 1);
        assert.deepEqual(state(), [true, true]);
        dispatcher.pointerUp('left', ...OFF);
        assert.deepEqual(state(), [false, false]);
        dispatcher.pointerDown('left', ...OFF);
        dispatcher.pointerMove(...ON, 1);
        assert.deepEqual(state(), [true, false], 'l\'appui a eu lieu ailleurs');
        form.remove(b);
        assert.deepEqual(state(), [false, false]);
    });
    it('désactivé, rien ne l\'actionne, et il est pâli', () => {
        const b = button();
        b.focus();
        b.enabled = false;
        click();
        b.focus();
        assert.equal(dispatcher.keyDown(keys('Enter')), false);
        b.click();
        assert.equal(b.clicks, 0);
        assert.deepEqual(drawn().named('withAlpha'), [[b.Theme.control.disabled.alpha]]);
        const panel = createControl(form, 'p', 200, 20, 120, 50, { enabled: false });
        b.enabled = true;
        panel.add(b);
        assert.deepEqual(drawn().named('withAlpha'), [[b.Theme.control.disabled.alpha]], 'dans un contrôle désactivé aussi');
    });
    it('se dessine avec les couleurs du thème : fond, survol, enfoncé, focus', () => {
        const b = button();
        const theme = b.customTheme().control;
        theme.color = '#abcdef';
        const at = list => list.filter(([x, y, w, h]) => x === 30 && y === 30 && w === 100 && h === 30).map(call => call[4]);
        assert.deepEqual(at(drawn().named('fillRectangle')), ['#abcdef']);
        dispatcher.pointerMove(...ON, 0);
        let paint = drawn();
        assert.deepEqual([at(paint.named('fillRectangle')), paint.named('withAlpha')], [['#abcdef', theme.hover.color], [[theme.hover.alpha]]]);
        assert.deepEqual(paint.named('strokeRectangle').filter(call => call[4] === theme.focus.color), []);
        dispatcher.pointerDown('left', ...ON);
        paint = drawn();
        assert.deepEqual(paint.named('withAlpha'), [[theme.pressed.alpha]]);
        assert.deepEqual(paint.named('strokeRectangle').filter(call => call[4] === theme.focus.color), [[31, 31, 98, 28, theme.focus.color, 2]]);
        theme.rectangle.lineWidth = 0; theme.focus.lineWidth = 0;
        const strokes = drawn().named('strokeRectangle').filter(([x]) => x >= 30 && x < 130);
        assert.deepEqual(strokes, []);
    });
    it('un contrôle déplaçable se redimensionne et montre ses poignées comme les autres', () => {
        const b = button({ canResize: true });
        dispatcher.pointerMove(...ON, 0);
        assert.equal(drawn().named('fillRectangle').filter(call => call[4] === '#ffffff' && call[2] === 8).length, 8);
        assert.equal(b.canResize, true);
    });
});

describe('ControlCheckBox', () => {
    it('clic, Espace et click() la cochent et la décochent, et appellent onChange ; écrire checked ne l\'appelle pas', () => {
        scene();
        const box = put(new FactoryCheckBox(), { text: 'Son' });
        const seen = [];
        box.onChange = () => seen.push(box.checked);
        click();
        dispatcher.keyDown(keys(' '));
        box.click();
        assert.deepEqual(seen, [true, false, true]);
        box.checked = false;
        assert.equal(seen.length, 3);
        box.enabled = false;
        click(); box.click();
        assert.deepEqual([box.checked, seen.length], [false, 3]);
    });
    it('la coche n\'est dessinée que cochée ; le texte est à droite de la case', () => {
        scene();
        const box = put(new FactoryCheckBox(), { text: 'Son' });
        let paint = drawn();
        assert.deepEqual(paint.named('drawLine'), []);
        assert.equal(paint.named('drawText')[0][0], 34 + 16 + 8);
        box.checked = true;
        paint = drawn();
        assert.equal(paint.named('drawLine').length, 2);
        assert.ok(paint.named('fillRectangle').some(call => call[2] === 16 && call[4] === box.Theme.control.accent));
    });
});
