/**
 * L'adaptateur du navigateur (browser.js, démarré par runtime.js), pour ce qu'il apporte aux champs de texte :
 * la zone de saisie invisible, les touches annulées, les caractères composés, le presse-papiers
 * du système et le curseur de souris. Le navigateur est remplacé par un faux window et un faux document.
 *
 * La scène est celle de richtext.test.js : le champ enrichi r a son texte en (150, 150) dans la page.
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { ControlText, ClipboardText, FactoryText } from '../Controls/controltext.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';

const context = new Proxy({ font: '', measureText(text){ return { width: text.length * 8 }; } },
    { get: (target, key) => key in target ? target[key] : () => undefined, set: (target, key, value) => { target[key] = value; return true; } });

// Les écouteurs posés par browser.js sur window et document, et ceux posés sur la zone de saisie.
const listeners = new Map();
const listen = (type, listener) => listeners.set(type, listener);
let area = null;
let frame = null;
// Les minuteries demandées au navigateur : le test les déclenche lui-même, sans attendre.
const timers = new Map();
let lastTimer = 0;
const body = { style: {}, appendChild(){} };
globalThis.document = {
    body, activeElement: body,
    documentElement: { scrollLeft: 0, scrollTop: 0 },
    addEventListener: listen,
    createElement(tag){
        const element = { tag, style: {}, width: 0, height: 0, value: '', attributes: {}, listeners: new Map(),
            getContext(){ return context; },
            setAttribute(name, value){ this.attributes[name] = value; },
            addEventListener(type, listener){ this.listeners.set(type, listener); },
            focus(){ globalThis.document.activeElement = this; },
            blur(){ if(globalThis.document.activeElement === this) globalThis.document.activeElement = body; } };
        if(tag === 'textarea') area = element;
        return element;
    }
};
globalThis.window = { document: globalThis.document, pageXOffset: 0, pageYOffset: 0, addEventListener: listen,
    requestAnimationFrame(callback){ frame = callback; return 1; },
    setTimeout(callback, delay){ timers.set(++lastTimer, { callback, delay }); return lastTimer; },
    clearTimeout(id){ timers.delete(id); } };
globalThis.Image = class { src = ''; complete = true; naturalWidth = 10; };
await import('../runtime.js');
listeners.get('load')();

/** Envoie un faux événement à l'écouteur de browser.js ; renvoie l'événement. */
function send(type, properties = {}){
    const event = { clientX: 0, clientY: 0, button: 0, buttons: 0, defaultPrevented: false, ...properties };
    event.preventDefault = () => { event.defaultPrevented = true; };
    (listeners.get(type) ?? area.listeners.get(type))(event);
    return event;
}
/** La souris. buttons : les boutons tenus ; button : celui qui vient de changer, -1 s'il n'y en a pas. */
const mouse = (type, x, y, properties) => send(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, ...properties });
const move = (x, y, buttons = 0, button = -1) => mouse('pointermove', x, y, { buttons, button });
const press = (x, y, button = 0, buttons = [1, 4, 2][button]) => mouse('pointerdown', x, y, { button, buttons });
const release = (x, y, button = 0) => mouse('pointerup', x, y, { button, buttons: 0 });
/** Un doigt (ou un stylet) ; id : le numéro du pointeur, 10 pour le premier. */
const finger = (type, x, y, properties = {}) => send(type, { clientX: x, clientY: y, pointerId: 10, pointerType: 'touch', isPrimary: true,
    button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, ...properties });
const touch = (x, y, properties) => finger('pointerdown', x, y, properties);
const slide = (x, y, properties) => finger('pointermove', x, y, properties);
const lift = (x, y, properties) => finger('pointerup', x, y, properties);
/** Le temps passe : l'appui long attendu, s'il y en a un, a lieu. */
function hold(){
    const waiting = [...timers.values()];
    timers.clear();
    for(const timer of waiting) timer.callback();
    return waiting.map(timer => timer.delay);
}
/** Note les appels de souris que reçoit un contrôle. */
function spy(control){
    const calls = [];
    for(const name of ['enter', 'leave', 'leftDown', 'leftUp', 'rightDown', 'rightUp', 'middleDown', 'middleUp'])
        control.Mouse[name] = () => calls.push(name);
    return calls;
}

/** Une touche ; renvoie true si browser.js a annulé l'effet du navigateur. */
function key(name, ...mods){
    const init = { key: name, keyCode: 0, shiftKey: mods.includes('shift'), ctrlKey: mods.includes('ctrl'), altKey: mods.includes('alt'), metaKey: mods.includes('meta'), isComposing: mods.includes('composing') };
    const prevented = send('keydown', init).defaultPrevented;
    send('keyup', init);
    return prevented;
}
/** Le navigateur écrit dans la zone de saisie. */
function browserWrites(text, composing = false){
    area.value += text;
    send('input', { isComposing: composing });
}
/** Un faux presse-papiers d'événement. */
function clipboardData(text = null){
    const data = new Map();
    if(text !== null) data.set('text/plain', text);
    return { setData: (type, value) => data.set(type, value), getData: type => data.get(type) ?? '' };
}

let A, r, plain, box;
function scene(){
    // Un pointeur resté enfoncé dans un test précédent est oublié.
    send('blur');
    timers.clear();
    Core.reset();
    ControlText.clipboard = new ClipboardText();
    A = new FactoryForm().create(100, 100, 400, 300);
    r = new FactoryRichText().create(20, 20, 200, 140);
    plain = new FactoryText().create(230, 20, 140, 140);
    box = new Factory().create(20, 170, 100, 100);
    A.add(r); A.add(plain); A.add(box);
    globalThis.document.activeElement = body;
    area.value = '';
    body.style.cursor = '';
    // Une touche morte restée en attente d'un test précédent est oubliée à la première écriture.
    Core.focus = r;
    frame();
    browserWrites('');
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });
const active = () => globalThis.document.activeElement;

describe('runtime : la zone de saisie invisible', () => {
    it('elle est créée au chargement, invisible, et hors de l\'ordre de tabulation', () => {
        assert.equal(area.tag, 'textarea');
        assert.equal(area.tabIndex, -1);
        assert.deepEqual([area.style.opacity, area.style.position, area.style.pointerEvents], ['0', 'fixed', 'none']);
    });

    it('elle a le focus du navigateur tant qu\'un champ de texte a le focus de Control, et le rend ensuite', () => {
        assert.equal(active(), area);
        Core.focus = box; frame();
        assert.equal(active(), body, 'un contrôle qui n\'est pas un champ de texte');
        Core.focus = plain; frame();
        assert.equal(active(), area, 'le champ de texte simple en profite aussi');
        Core.focus = null; frame();
        assert.equal(active(), body);
    });

    it('elle ne prend jamais le focus à un autre élément de la page', () => {
        const host = globalThis.document.createElement('input');
        host.focus(); frame();
        assert.equal(active(), host);
        assert.equal(key('a'), false, 'la touche de l\'autre élément n\'est pas annulée');
        Core.focus = null; frame();
        assert.equal(active(), host);
    });

    it('un appui de souris la remet au focus sans attendre l\'image suivante', () => {
        globalThis.document.activeElement = body;
        move(160, 160);
        press(160, 160);
        assert.equal(active(), area);
    });

    it('un appui hors de toute fenêtre retire le focus de Control : la zone de saisie rend celui du navigateur', () => {
        r.setText('abc');
        move(5, 5);
        press(5, 5);
        assert.equal(Core.focus, null);
        assert.equal(active(), body);
        assert.equal(key('x'), false, 'la touche n\'est plus annulée');
        assert.equal(r.text, 'abc');
        frame();
        assert.equal(active(), body);
    });
});

describe('runtime : les touches', () => {
    it('une touche dont le champ se sert lui est envoyée, et son effet dans le navigateur est annulé', () => {
        assert.deepEqual([key('a'), key(' '), key('Tab'), key('Enter'), key('ArrowLeft'), key('b', 'ctrl')], [true, true, true, true, true, true]);
        assert.equal(r.text, 'a     \n');
        assert.equal(r.currentStyle().bold, true);
    });

    it('une touche dont le champ ne se sert pas reste au navigateur', () => {
        assert.deepEqual([key('F5'), key('r', 'ctrl'), key('t', 'ctrl'), key('ArrowLeft', 'alt')], [false, false, false, false]);
        assert.equal(r.text, '');
    });

    it('le champ de texte simple, qui ne dit pas ses touches : celles d\'un champ de texte sont annulées', () => {
        Core.focus = plain; frame();
        assert.deepEqual([key('a'), key('Tab'), key('Backspace'), key('y', 'ctrl'), key('a', 'ctrl')], [true, true, true, true, true]);
        assert.deepEqual([key('u', 'ctrl'), key('b', 'ctrl'), key('F5'), key('p', 'ctrl')], [false, false, false, false]);
        assert.equal(plain.text, 'a   ');
    });

    it('Tab passe au contrôle suivant, et son effet dans le navigateur est annulé', () => {
        Core.focus = box; frame();
        assert.deepEqual([key('Tab'), Core.focus], [true, r]);
    });

    it('sans champ de texte ni arrêt pour Tab, toutes les touches vont à Control et aucune n\'est annulée', () => {
        r.tabStop = plain.tabStop = false;
        let seen = 0;
        box.Input.Keyboard.keyDown = () => seen++;
        Core.focus = box; frame();
        assert.deepEqual([key('a'), key('Tab'), key('c', 'ctrl')], [false, false, false]);
        assert.equal(seen, 3);
    });

    it('les touches du presse-papiers ne sont ni envoyées ni annulées : le navigateur enverra copy, cut ou paste', () => {
        r.setText('abc'); r.select(0, 3);
        ControlText.clipboard.write('ancien');
        assert.deepEqual([key('c', 'ctrl'), key('x', 'ctrl'), key('v', 'ctrl'), key('Insert', 'ctrl'), key('Insert', 'shift'), key('Delete', 'shift'), key('v', 'meta')],
            [false, false, false, false, false, false, false]);
        assert.equal(r.text, 'abc');
        assert.equal(ControlText.clipboard.read(), 'ancien');
    });

    it('si la zone de saisie n\'a pas le focus, le presse-papiers interne de Control sert encore', () => {
        r.setText('abc'); r.select(0, 3);
        const host = globalThis.document.createElement('input');
        host.focus();
        key('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'abc');
    });
});

describe('runtime : les caractères composés', () => {
    it('touche morte : ^ puis e donne ê, écrit par le navigateur, une seule fois', () => {
        assert.equal(key('Dead'), false);
        assert.equal(key('e'), false, 'la touche e est laissée au navigateur');
        assert.equal(r.text, '');
        browserWrites('ê');
        assert.equal(r.text, 'ê');
        assert.equal(area.value, '');
        assert.equal(key('e'), true, 'la touche suivante est de nouveau ordinaire');
        assert.equal(r.text, 'êe');
    });

    it('touche morte puis Maj+E : Maj ne termine pas la composition', () => {
        key('Dead'); key('Shift', 'shift');
        assert.equal(key('E', 'shift'), false);
        browserWrites('Ê');
        assert.equal(r.text, 'Ê');
    });

    it('touche morte puis une touche qui n\'écrit rien : la touche agit, et la composition est oubliée', () => {
        r.setText('ab'); r.select(2);
        key('Dead');
        assert.equal(key('Backspace'), true);
        assert.equal(r.text, 'a');
        assert.equal(key('c'), true);
        assert.equal(r.text, 'ac');
    });

    it('méthode de saisie : rien n\'arrive au champ avant la fin de la composition', () => {
        assert.equal(key('n', 'composing'), false);
        assert.equal(key('Process'), false);
        assert.equal(send('keydown', { key: 'a', keyCode: 229 }).defaultPrevented, false);
        browserWrites('に', true);
        assert.equal(r.text, '');
        area.value = '日本';
        send('compositionend');
        assert.equal(r.text, '日本');
        assert.equal(area.value, '');
    });

    it('un texte écrit par le navigateur (émoji, dictée) prend le style de frappe', () => {
        key('b', 'ctrl');
        browserWrites('😀 dit');
        assert.equal(r.text, '😀 dit');
        assert.equal(r.document.styleAt(3).bold, true);
    });

    it('en lecture seule, le navigateur n\'écrit rien dans le champ', () => {
        r.readonly = true;
        browserWrites('é');
        assert.equal(r.text, '');
        assert.equal(area.value, '');
    });
});

describe('runtime : le presse-papiers du système', () => {
    it('copy : la sélection part dans le presse-papiers du système', () => {
        r.setText('un deux'); r.select(3, 7);
        const data = clipboardData();
        assert.equal(send('copy', { clipboardData: data }).defaultPrevented, true);
        assert.equal(data.getData('text/plain'), 'deux');
        assert.equal(r.text, 'un deux');
    });

    it('copy sans sélection : le navigateur garde la main, le presse-papiers n\'est pas vidé', () => {
        r.setText('abc');
        const data = clipboardData('déjà là');
        assert.equal(send('copy', { clipboardData: data }).defaultPrevented, false);
        assert.equal(data.getData('text/plain'), 'déjà là');
    });

    it('cut : la sélection part et est retirée ; en lecture seule, rien ne se passe', () => {
        r.setText('un deux'); r.select(0, 3);
        let data = clipboardData();
        assert.equal(send('cut', { clipboardData: data }).defaultPrevented, true);
        assert.deepEqual([data.getData('text/plain'), r.text], ['un ', 'deux']);
        r.select(0, 4); r.readonly = true;
        data = clipboardData();
        assert.equal(send('cut', { clipboardData: data }).defaultPrevented, false);
        assert.deepEqual([data.getData('text/plain'), r.text], ['', 'deux']);
    });

    it('paste : le texte du système est collé, et le navigateur ne l\'écrit pas en plus', () => {
        r.setText('ab'); r.select(1);
        assert.equal(send('paste', { clipboardData: clipboardData('X\r\nY') }).defaultPrevented, true);
        assert.equal(r.text, 'aX\nYb');
        assert.equal(send('paste', { clipboardData: clipboardData('') }).defaultPrevented, true);
        assert.equal(r.text, 'aX\nYb');
    });

    it('copier puis coller entre deux champs enrichis garde la mise en forme', () => {
        r.setText('gras'); r.select(0, 4); r.toggleBold();
        const data = clipboardData();
        send('copy', { clipboardData: data });
        const other = new FactoryRichText().create(20, 170, 200, 100);
        A.add(other);
        Core.focus = other;
        send('paste', { clipboardData: data });
        assert.equal(other.text, 'gras');
        assert.equal(other.document.styleAt(2).bold, true);
    });

    it('le champ de texte simple copie et colle aussi par le système', () => {
        Core.focus = plain;
        plain.text = 'simple';
        plain.selectAll();
        const data = clipboardData();
        assert.equal(send('copy', { clipboardData: data }).defaultPrevented, true);
        assert.equal(data.getData('text/plain'), 'simple');
        send('paste', { clipboardData: clipboardData('neuf') });
        assert.equal(plain.text, 'neuf');
    });

    it('sans champ de texte, ou si la zone de saisie n\'a pas le focus, le navigateur garde la main', () => {
        r.setText('abc'); r.select(0, 3);
        globalThis.document.activeElement = body;
        assert.equal(send('copy', { clipboardData: clipboardData() }).defaultPrevented, false);
        assert.equal(send('paste', { clipboardData: clipboardData('x') }).defaultPrevented, false);
        assert.equal(send('cut', { clipboardData: clipboardData() }).defaultPrevented, false);
        assert.equal(r.text, 'abc');
        Core.focus = box; frame();
        assert.equal(send('cut', { clipboardData: clipboardData() }).defaultPrevented, false);
        assert.equal(r.text, 'abc');
    });
});

describe('runtime : le curseur de souris', () => {
    it('le contrôle survolé choisit son curseur quand Control ne demande rien', () => {
        r.setText('abc');
        move(160, 160);
        assert.equal(body.style.cursor, 'text');
        move(140, 290);
        assert.equal(body.style.cursor, 'default', 'un contrôle sans mouseCursor');
        move(160, 160);
        send('scroll');
        assert.equal(body.style.cursor, 'text', 'après un défilement de la page aussi');
    });

    it('le curseur que Control demande (redimensionner) passe avant celui du contrôle', () => {
        r.canResize = true;
        move(131, 200);
        assert.equal(body.style.cursor, 'ew-resize');
    });
});

// box est en (130, 280) dans la page, 100 × 100 : son centre est en (180, 330).
describe('runtime : la souris', () => {
    it('un clic va au contrôle, qui reste survolé ensuite', () => {
        const calls = spy(box);
        move(180, 330); press(180, 330); release(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp']);
        assert.equal(Core.mousehover.control, box);
    });

    it('deux boutons ensemble : le second n\'arrive que par pointermove', () => {
        const calls = spy(box);
        press(180, 330);
        move(180, 330, 3, 2);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [true, true]);
        move(180, 330, 2, 0);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [false, true]);
        release(180, 330, 2);
        assert.deepEqual(calls, ['enter', 'leftDown', 'rightDown', 'leftUp', 'rightUp']);
    });

    it('la souris n\'a pas d\'appui long', () => {
        press(180, 330);
        assert.deepEqual(hold(), []);
        assert.equal(Core.mouse.left, true);
    });

    it('après une perte du focus, le relâchement tardif ne compte plus', () => {
        const calls = spy(box);
        press(180, 330); send('blur'); release(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp']);
    });

    it('après une perte du focus, un autre bouton pressé pendant que le premier est tenu compte encore', () => {
        press(180, 330); send('blur');
        move(180, 330, 3, 2);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [false, true]);
        move(180, 330, 2, 0); release(180, 330, 2);
        assert.equal(Core.mouse.right, false);
    });

    it('un relâchement jamais arrivé est rattrapé au mouvement suivant, et un doigt peut servir ensuite', () => {
        press(180, 330);
        move(180, 330, 0);
        assert.equal(Core.mouse.left, false);
        const calls = spy(box);
        touch(180, 330);
        assert.deepEqual(calls, ['leftDown']);
    });

    it('mousedown : le défilement du bouton du milieu et la perte du focus de la saisie sont annulés', () => {
        const canvas = { className: 'control-canvas' };
        assert.equal(send('mousedown', { button: 1, target: {} }).defaultPrevented, true);
        assert.equal(send('mousedown', { target: canvas }).defaultPrevented, true);
        assert.equal(send('mousedown', { target: {} }).defaultPrevented, false, 'un élément de la page hôte');
        globalThis.document.activeElement = body;
        assert.equal(send('mousedown', { target: canvas }).defaultPrevented, false, 'la zone de saisie n\'a pas le focus');
    });
});

describe('runtime : le doigt', () => {
    it('un toucher est un clic gauche ; le doigt levé ne survole plus rien', () => {
        const calls = spy(box);
        touch(180, 330); lift(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
        assert.equal(Core.mousehover.control, null);
        send('scroll');
        assert.equal(Core.mousehover.control, null, 'un défilement ne le ramène pas');
    });

    it('un toucher sur un champ de texte donne le focus à la zone de saisie pendant le geste', () => {
        Core.focus = null; frame();
        touch(160, 160);
        globalThis.document.activeElement = body;
        lift(160, 160);
        assert.equal(active(), area);
    });

    it('un glissement déplace un contrôle à glisser-déposer', () => {
        box.canDrag = true;
        touch(180, 330); slide(200, 340);
        assert.equal(Core.dragdrop.dragging, true);
        assert.deepEqual([box.Absolute.x, box.Absolute.y], [50, 190]);
    });

    it('le deuxième doigt et la souris sont ignorés pendant un toucher', () => {
        const calls = spy(box), others = spy(plain);
        const second = { pointerId: 11, isPrimary: false };
        touch(180, 330);
        touch(400, 200, second); slide(410, 200, second); move(400, 200); press(400, 200); release(400, 200);
        lift(400, 200, second);
        assert.deepEqual([calls, others], [['enter', 'leftDown'], []]);
        lift(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('geste interrompu : le bouton est relâché, et un contrôle glissé revient à sa place sans être déposé', () => {
        A.canDrop = true; box.canDrag = true;
        let drops = 0;
        A.Drop.drop = () => drops++;
        touch(180, 330); slide(200, 340);
        finger('pointercancel', 0, 0);
        assert.deepEqual([box.Absolute.x, box.Absolute.y, drops], [30, 180, 0]);
        assert.deepEqual([Core.mouse.left, Core.dragdrop.control, Core.mousehover.control], [false, null, null]);
    });

    it('après une perte du focus, le doigt encore posé ne fait plus rien', () => {
        const calls = spy(box);
        touch(180, 330); send('blur'); slide(185, 330); lift(185, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('un doigt dont le relâchement s\'est perdu ne bloque pas le toucher suivant', () => {
        touch(180, 330);
        const calls = spy(plain);
        touch(400, 200, { pointerId: 12 }); lift(400, 200, { pointerId: 12 });
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('un contrôle qui lève une erreur au relâchement ne bloque pas la suite', () => {
        box.Mouse.leftUp = () => { throw new Error('voulue'); };
        touch(180, 330);
        assert.throws(() => lift(180, 330), /voulue/);
        const calls = spy(plain);
        press(400, 200);
        assert.deepEqual(calls, ['enter', 'leftDown']);
    });

    it('un contrôle qui fait perdre le focus au relâchement (une boîte de dialogue) ne lève rien', () => {
        box.Mouse.leftUp = () => send('blur');
        touch(180, 330); lift(180, 330);
        assert.equal(Core.mousehover.control, null);
    });
});

describe('runtime : l\'appui long', () => {
    it('après une demi-seconde sans bouger, le doigt déplace le contrôle, jusqu\'à ce qu\'il se lève', () => {
        box.canMove = true;
        const calls = spy(box);
        touch(180, 330);
        assert.deepEqual(hold(), [500]);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [false, true]);
        slide(200, 340); slide(210, 320);
        assert.deepEqual([box.Absolute.x, box.Absolute.y], [60, 170]);
        lift(210, 320);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'rightDown', 'rightUp', 'leave']);
        assert.deepEqual([Core.mouse.right, Core.transformation.control], [false, null]);
        slide(300, 300);
        assert.deepEqual([box.Absolute.x, box.Absolute.y], [60, 170]);
    });

    it('un doigt qui tremble peut faire un appui long ; un doigt qui glisse ou se lève, non', () => {
        touch(180, 330); slide(188, 335);
        assert.equal(hold().length, 1);
        assert.equal(Core.mouse.right, true);
        lift(188, 335);
        touch(180, 330); slide(192, 330); slide(180, 330);
        assert.equal(hold().length, 0, 'revenu à son point de départ, il a quand même glissé');
        lift(180, 330);
        touch(180, 330); lift(180, 330);
        assert.equal(hold().length, 0);
    });

    it('un stylet aussi ; il survole encore une fois levé', () => {
        const pen = { pointerType: 'pen' };
        touch(180, 330, pen); hold();
        assert.equal(Core.mouse.right, true);
        lift(180, 330, pen);
        assert.deepEqual([Core.mouse.right, Core.mousehover.control], [false, box]);
        touch(180, 330, { ...pen, button: 2, buttons: 2 });
        assert.equal(hold().length, 0, 'son propre bouton droit n\'attend rien');
    });

    it('interrompu ou perdant le focus, il lâche le contrôle', () => {
        box.canMove = true;
        for(const stop of [() => finger('pointercancel', 0, 0), () => send('blur')]){
            touch(180, 330); hold();
            assert.equal(Core.transformation.control, box);
            stop();
            assert.deepEqual([Core.mouse.right, Core.transformation.control], [false, null]);
        }
    });
});

describe('runtime : cas limites', () => {
    it('le navigateur écrit alors que le champ vient de perdre le focus : rien n\'est levé, la zone est vidée', () => {
        Core.focus = null;
        browserWrites('x');
        assert.equal(area.value, '');
        assert.equal(r.text, '');
    });

    it('après une touche morte, un raccourci reste un raccourci, et AltGr écrit par le navigateur', () => {
        r.setText('ab'); r.select(2);
        key('Dead');
        assert.equal(key('a', 'ctrl'), true);
        assert.deepEqual([r.selectionStart, r.selectionEnd], [0, 2]);
        key('Dead');
        assert.equal(key('@', 'ctrl', 'alt'), false, 'AltGr : le caractère composé arrive par la zone de saisie');
        assert.equal(r.text, 'ab');
    });

    it('AltGr+C écrit un caractère : ce n\'est pas « copier »', () => {
        assert.equal(key('c', 'ctrl', 'alt'), true);
        assert.equal(r.text, 'c');
    });

    it('Suppr et Inser seuls ne sont pas des touches du presse-papiers', () => {
        r.setText('ab'); r.select(0);
        assert.equal(key('Delete'), true);
        assert.equal(r.text, 'b');
        key('Insert');
        assert.equal(r.text, 'b');
    });

    it('le champ de texte simple : Alt+flèche et une touche sans nom restent au navigateur', () => {
        Core.focus = plain; frame();
        assert.equal(key('ArrowLeft', 'alt'), false);
        assert.equal(key(''), false);
        assert.equal(send('keydown', { key: undefined }).defaultPrevented, false);
    });

    it('un contrôle qui n\'a qu\'une des deux méthodes d\'un champ de texte n\'en est pas un', () => {
        box.insertAtCursor = () => true;
        Core.focus = box; frame();
        assert.equal(active(), body);
    });
});
