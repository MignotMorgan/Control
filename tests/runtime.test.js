/**
 * L'adaptateur du navigateur (Control/runtime.js), pour ce qu'il apporte aux champs de texte :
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
import { DragDropManager } from '../dragdropmanager.js';
import { ControlText, ClipboardText, FactoryText } from '../Controls/controltext.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';

const context = new Proxy({ font: '', measureText(text){ return { width: text.length * 8 }; } },
    { get: (target, key) => key in target ? target[key] : () => undefined, set: (target, key, value) => { target[key] = value; return true; } });

// Les écouteurs posés par runtime.js sur window et document, et ceux posés sur la zone de saisie.
const listeners = new Map();
const listen = (type, listener) => listeners.set(type, listener);
let area = null;
let frame = null;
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
    requestAnimationFrame(callback){ frame = callback; return 1; } };
globalThis.Image = class { src = ''; complete = true; naturalWidth = 10; };
await import('../runtime.js');
listeners.get('load')();

/** Envoie un faux événement à l'écouteur de runtime.js ; renvoie l'événement. */
function send(type, properties = {}){
    const event = { clientX: 0, clientY: 0, button: 0, buttons: 0, defaultPrevented: false, ...properties };
    event.preventDefault = () => { event.defaultPrevented = true; };
    (listeners.get(type) ?? area.listeners.get(type))(event);
    return event;
}
/** Une touche ; renvoie true si runtime.js a annulé l'effet du navigateur. */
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
    Core.controls.length = 0;
    Object.assign(Core.mouse, { x: 0, y: 0, left: false, middle: false, right: false, middleControl: null });
    Object.assign(Core.mousehover, { control: null, candidate: null });
    Object.assign(Core.modifiers, { shift: false, ctrl: false, alt: false, meta: false, capslock: false, keyCode: 0, key: '', shortcut: '' });
    Object.assign(Core.transformation, { control: null, offsetX: 0, offsetY: 0, resize: false, left: false, top: false, right: false, bottom: false, lock: false });
    DragDropManager.reset();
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
        send('mousemove', { clientX: 160, clientY: 160 });
        send('mousedown', { clientX: 160, clientY: 160 });
        assert.equal(active(), area);
    });

    it('un appui hors de toute fenêtre retire le focus de Control : la zone de saisie rend celui du navigateur', () => {
        r.setText('abc');
        send('mousemove', { clientX: 5, clientY: 5 });
        send('mousedown', { clientX: 5, clientY: 5 });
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

    it('sans champ de texte, toutes les touches vont à Control et aucune n\'est annulée', () => {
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
    const move = (x, y) => send('mousemove', { clientX: x, clientY: y });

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
