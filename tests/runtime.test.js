/**
 * The browser adapter (browser.js, started by runtime.js), for what it brings to the text fields:
 * the invisible input area, the cancelled keys, the composed characters, the system
 * clipboard and the mouse cursor. The browser is replaced by a fake window and a fake document.
 *
 * The scene is that of richtext.test.js: the rich text field r has its text at (150, 150) in the page.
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

// The listeners added by browser.js to window and document, and those added to the input area.
const listeners = new Map();
const listen = (type, listener) => listeners.set(type, listener);
let area = null;
let frame = null;
// The timers asked of the browser: the test fires them itself, without waiting.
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

/** Sends a fake event to the browser.js listener; returns the event. */
function send(type, properties = {}){
    const event = { clientX: 0, clientY: 0, button: 0, buttons: 0, defaultPrevented: false, ...properties };
    event.preventDefault = () => { event.defaultPrevented = true; };
    (listeners.get(type) ?? area.listeners.get(type))(event);
    return event;
}
/** The mouse. buttons: the buttons held; button: the one that has just changed, -1 if there is none. */
const mouse = (type, x, y, properties) => send(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, ...properties });
const move = (x, y, buttons = 0, button = -1) => mouse('pointermove', x, y, { buttons, button });
const press = (x, y, button = 0, buttons = [1, 4, 2][button]) => mouse('pointerdown', x, y, { button, buttons });
const release = (x, y, button = 0) => mouse('pointerup', x, y, { button, buttons: 0 });
/** A finger (or a pen); id: the number of the pointer, 10 for the first. */
const finger = (type, x, y, properties = {}) => send(type, { clientX: x, clientY: y, pointerId: 10, pointerType: 'touch', isPrimary: true,
    button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, ...properties });
const touch = (x, y, properties) => finger('pointerdown', x, y, properties);
const slide = (x, y, properties) => finger('pointermove', x, y, properties);
const lift = (x, y, properties) => finger('pointerup', x, y, properties);
/** Time goes by: the expected long press, if there is one, happens. */
function hold(){
    const waiting = [...timers.values()];
    timers.clear();
    for(const timer of waiting) timer.callback();
    return waiting.map(timer => timer.delay);
}
/** Records the mouse calls a control receives. */
function spy(control){
    const calls = [];
    for(const name of ['enter', 'leave', 'leftDown', 'leftUp', 'rightDown', 'rightUp', 'middleDown', 'middleUp'])
        control.mouse[name] = () => calls.push(name);
    return calls;
}

/** A key; returns true if browser.js cancelled the effect of the browser. */
function key(name, ...mods){
    const init = { key: name, keyCode: 0, shiftKey: mods.includes('shift'), ctrlKey: mods.includes('ctrl'), altKey: mods.includes('alt'), metaKey: mods.includes('meta'), isComposing: mods.includes('composing') };
    const prevented = send('keydown', init).defaultPrevented;
    send('keyup', init);
    return prevented;
}
/** The browser writes in the input area. */
function browserWrites(text, composing = false){
    area.value += text;
    send('input', { isComposing: composing });
}
/** A fake event clipboard. */
function clipboardData(text = null){
    const data = new Map();
    if(text !== null) data.set('text/plain', text);
    return { setData: (type, value) => data.set(type, value), getData: type => data.get(type) ?? '' };
}

let A, r, plain, box;
function scene(){
    // A pointer left down in a previous test is forgotten.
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
    // A dead key left pending by a previous test is forgotten at the first writing.
    Core.focus = r;
    frame();
    browserWrites('');
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });
const active = () => globalThis.document.activeElement;

describe('runtime: the invisible input area', () => {
    it('it is created at loading, invisible, and outside the tab order', () => {
        assert.equal(area.tag, 'textarea');
        assert.equal(area.tabIndex, -1);
        assert.deepEqual([area.style.opacity, area.style.position, area.style.pointerEvents], ['0', 'fixed', 'none']);
    });

    it('it has the browser focus as long as a text field has the Control focus, and gives it back afterwards', () => {
        assert.equal(active(), area);
        Core.focus = box; frame();
        assert.equal(active(), body, 'a control that is not a text field');
        Core.focus = plain; frame();
        assert.equal(active(), area, 'the plain text field benefits from it too');
        Core.focus = null; frame();
        assert.equal(active(), body);
    });

    it('it never takes the focus from another element of the page', () => {
        const host = globalThis.document.createElement('input');
        host.focus(); frame();
        assert.equal(active(), host);
        assert.equal(key('a'), false, 'the key of the other element is not cancelled');
        Core.focus = null; frame();
        assert.equal(active(), host);
    });

    it('a mouse press gives it the focus back without waiting for the next frame', () => {
        globalThis.document.activeElement = body;
        move(160, 160);
        press(160, 160);
        assert.equal(active(), area);
    });

    it('a press outside every window removes the Control focus: the input area gives back that of the browser', () => {
        r.setText('abc');
        move(5, 5);
        press(5, 5);
        assert.equal(Core.focus, null);
        assert.equal(active(), body);
        assert.equal(key('x'), false, 'the key is no longer cancelled');
        assert.equal(r.text, 'abc');
        frame();
        assert.equal(active(), body);
    });
});

describe('runtime: the keys', () => {
    it('a key the field uses is sent to it, and its effect in the browser is cancelled', () => {
        assert.deepEqual([key('a'), key(' '), key('Tab'), key('Enter'), key('ArrowLeft'), key('b', 'ctrl')], [true, true, true, true, true, true]);
        assert.equal(r.text, 'a     \n');
        assert.equal(r.currentStyle().bold, true);
    });

    it('a key the field does not use stays with the browser', () => {
        assert.deepEqual([key('F5'), key('r', 'ctrl'), key('t', 'ctrl'), key('ArrowLeft', 'alt')], [false, false, false, false]);
        assert.equal(r.text, '');
    });

    it('the simple text field that does not tell its keys: those of a text field are cancelled', () => {
        Core.focus = plain; frame();
        assert.deepEqual([key('a'), key('Tab'), key('Backspace'), key('y', 'ctrl'), key('a', 'ctrl')], [true, true, true, true, true]);
        assert.deepEqual([key('u', 'ctrl'), key('b', 'ctrl'), key('F5'), key('p', 'ctrl')], [false, false, false, false]);
        assert.equal(plain.text, 'a   ');
    });

    it('Tab goes to the next control, and its effect in the browser is cancelled', () => {
        Core.focus = box; frame();
        assert.deepEqual([key('Tab'), Core.focus], [true, r]);
    });

    it('without a text field nor a stop for Tab, all the keys go to Control and none is cancelled', () => {
        r.tabStop = plain.tabStop = false;
        let seen = 0;
        box.input.keyboard.keyDown = () => seen++;
        Core.focus = box; frame();
        assert.deepEqual([key('a'), key('Tab'), key('c', 'ctrl')], [false, false, false]);
        assert.equal(seen, 3);
    });

    it('the clipboard keys are neither sent nor cancelled: the browser will send copy, cut or paste', () => {
        r.setText('abc'); r.select(0, 3);
        ControlText.clipboard.write('ancien');
        assert.deepEqual([key('c', 'ctrl'), key('x', 'ctrl'), key('v', 'ctrl'), key('Insert', 'ctrl'), key('Insert', 'shift'), key('Delete', 'shift'), key('v', 'meta')],
            [false, false, false, false, false, false, false]);
        assert.equal(r.text, 'abc');
        assert.equal(ControlText.clipboard.read(), 'ancien');
    });

    it('if the input area does not have the focus, the internal clipboard of Control is still used', () => {
        r.setText('abc'); r.select(0, 3);
        const host = globalThis.document.createElement('input');
        host.focus();
        key('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'abc');
    });
});

describe('runtime: the composed characters', () => {
    it('dead key: ^ then e gives ê, written by the browser, only once', () => {
        assert.equal(key('Dead'), false);
        assert.equal(key('e'), false, 'the e key is left to the browser');
        assert.equal(r.text, '');
        browserWrites('ê');
        assert.equal(r.text, 'ê');
        assert.equal(area.value, '');
        assert.equal(key('e'), true, 'the next key is ordinary again');
        assert.equal(r.text, 'êe');
    });

    it('dead key then Shift+E: Shift does not end the composition', () => {
        key('Dead'); key('Shift', 'shift');
        assert.equal(key('E', 'shift'), false);
        browserWrites('Ê');
        assert.equal(r.text, 'Ê');
    });

    it('dead key then a key that writes nothing: the key acts, and the composition is forgotten', () => {
        r.setText('ab'); r.select(2);
        key('Dead');
        assert.equal(key('Backspace'), true);
        assert.equal(r.text, 'a');
        assert.equal(key('c'), true);
        assert.equal(r.text, 'ac');
    });

    it('input method: nothing reaches the field before the end of the composition', () => {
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

    it('a text written by the browser (emoji, dictation) takes the typing style', () => {
        key('b', 'ctrl');
        browserWrites('😀 dit');
        assert.equal(r.text, '😀 dit');
        assert.equal(r.document.styleAt(3).bold, true);
    });

    it('read-only, the browser writes nothing in the field', () => {
        r.readonly = true;
        browserWrites('é');
        assert.equal(r.text, '');
        assert.equal(area.value, '');
    });
});

describe('runtime: the system clipboard', () => {
    it('copy: the selection goes to the system clipboard', () => {
        r.setText('un deux'); r.select(3, 7);
        const data = clipboardData();
        assert.equal(send('copy', { clipboardData: data }).defaultPrevented, true);
        assert.equal(data.getData('text/plain'), 'deux');
        assert.equal(r.text, 'un deux');
    });

    it('copy without a selection: the browser stays in charge, the clipboard is not emptied', () => {
        r.setText('abc');
        const data = clipboardData('already there');
        assert.equal(send('copy', { clipboardData: data }).defaultPrevented, false);
        assert.equal(data.getData('text/plain'), 'already there');
    });

    it('cut: the selection goes there and is removed; read-only, nothing happens', () => {
        r.setText('un deux'); r.select(0, 3);
        let data = clipboardData();
        assert.equal(send('cut', { clipboardData: data }).defaultPrevented, true);
        assert.deepEqual([data.getData('text/plain'), r.text], ['un ', 'deux']);
        r.select(0, 4); r.readonly = true;
        data = clipboardData();
        assert.equal(send('cut', { clipboardData: data }).defaultPrevented, false);
        assert.deepEqual([data.getData('text/plain'), r.text], ['', 'deux']);
    });

    it('paste: the text of the system is pasted, and the browser does not write it as well', () => {
        r.setText('ab'); r.select(1);
        assert.equal(send('paste', { clipboardData: clipboardData('X\r\nY') }).defaultPrevented, true);
        assert.equal(r.text, 'aX\nYb');
        assert.equal(send('paste', { clipboardData: clipboardData('') }).defaultPrevented, true);
        assert.equal(r.text, 'aX\nYb');
    });

    it('copying then pasting between two rich text fields keeps the formatting', () => {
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

    it('the plain text field copies and pastes through the system too', () => {
        Core.focus = plain;
        plain.text = 'simple';
        plain.selectAll();
        const data = clipboardData();
        assert.equal(send('copy', { clipboardData: data }).defaultPrevented, true);
        assert.equal(data.getData('text/plain'), 'simple');
        send('paste', { clipboardData: clipboardData('new') });
        assert.equal(plain.text, 'new');
    });

    it('without a text field, or if the input area does not have the focus, the browser stays in charge', () => {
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

describe('runtime: the mouse cursor', () => {
    it('the hovered control chooses its cursor when Control asks for nothing', () => {
        r.setText('abc');
        move(160, 160);
        assert.equal(body.style.cursor, 'text');
        move(140, 290);
        assert.equal(body.style.cursor, 'default', 'a control without mouseCursor');
        move(160, 160);
        send('scroll');
        assert.equal(body.style.cursor, 'text', 'after the page scrolled too');
    });

    it('the cursor Control asks for (resizing) comes before that of the control', () => {
        r.canResize = true;
        move(131, 200);
        assert.equal(body.style.cursor, 'ew-resize');
    });
});

// box is at (130, 280) in the page, 100 × 100: its centre is at (180, 330).
describe('runtime: the mouse', () => {
    it('a click goes to the control, which stays hovered afterwards', () => {
        const calls = spy(box);
        move(180, 330); press(180, 330); release(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp']);
        assert.equal(Core.mousehover.control, box);
    });

    it('two buttons together: the second only arrives through pointermove', () => {
        const calls = spy(box);
        press(180, 330);
        move(180, 330, 3, 2);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [true, true]);
        move(180, 330, 2, 0);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [false, true]);
        release(180, 330, 2);
        assert.deepEqual(calls, ['enter', 'leftDown', 'rightDown', 'leftUp', 'rightUp']);
    });

    it('the mouse has no long press', () => {
        press(180, 330);
        assert.deepEqual(hold(), []);
        assert.equal(Core.mouse.left, true);
    });

    it('after losing the focus, the late release no longer counts', () => {
        const calls = spy(box);
        press(180, 330); send('blur'); release(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp']);
    });

    it('after losing the focus, another button pressed while the first is held still counts', () => {
        press(180, 330); send('blur');
        move(180, 330, 3, 2);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [false, true]);
        move(180, 330, 2, 0); release(180, 330, 2);
        assert.equal(Core.mouse.right, false);
    });

    it('a release that never came is made up for at the next move, and a finger can be used afterwards', () => {
        press(180, 330);
        move(180, 330, 0);
        assert.equal(Core.mouse.left, false);
        const calls = spy(box);
        touch(180, 330);
        assert.deepEqual(calls, ['leftDown']);
    });

    it('mousedown: the scrolling of the middle button and the loss of the input focus are cancelled', () => {
        const canvas = { className: 'control-canvas' };
        assert.equal(send('mousedown', { button: 1, target: {} }).defaultPrevented, true);
        assert.equal(send('mousedown', { target: canvas }).defaultPrevented, true);
        assert.equal(send('mousedown', { target: {} }).defaultPrevented, false, 'an element of the host page');
        globalThis.document.activeElement = body;
        assert.equal(send('mousedown', { target: canvas }).defaultPrevented, false, 'the input area does not have the focus');
    });
});

describe('runtime: the finger', () => {
    it('a touch is a left click; the lifted finger hovers nothing any more', () => {
        const calls = spy(box);
        touch(180, 330); lift(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
        assert.equal(Core.mousehover.control, null);
        send('scroll');
        assert.equal(Core.mousehover.control, null, 'scrolling does not bring it back');
    });

    it('a touch on a text field gives the focus to the input area during the gesture', () => {
        Core.focus = null; frame();
        touch(160, 160);
        globalThis.document.activeElement = body;
        lift(160, 160);
        assert.equal(active(), area);
    });

    it('sliding moves a drag and drop control', () => {
        box.canDrag = true;
        touch(180, 330); slide(200, 340);
        assert.equal(Core.dragdrop.dragging, true);
        assert.deepEqual([box.absolute.x, box.absolute.y], [50, 190]);
    });

    it('the second finger and the mouse are ignored during a touch', () => {
        const calls = spy(box), others = spy(plain);
        const second = { pointerId: 11, isPrimary: false };
        touch(180, 330);
        touch(400, 200, second); slide(410, 200, second); move(400, 200); press(400, 200); release(400, 200);
        lift(400, 200, second);
        assert.deepEqual([calls, others], [['enter', 'leftDown'], []]);
        lift(180, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('interrupted gesture: the button is released, and a dragged control goes back to its place without being dropped', () => {
        A.canDrop = true; box.canDrag = true;
        let drops = 0;
        A.drop.drop = () => drops++;
        touch(180, 330); slide(200, 340);
        finger('pointercancel', 0, 0);
        assert.deepEqual([box.absolute.x, box.absolute.y, drops], [30, 180, 0]);
        assert.deepEqual([Core.mouse.left, Core.dragdrop.control, Core.mousehover.control], [false, null, null]);
    });

    it('after losing the focus, the finger still down does nothing any more', () => {
        const calls = spy(box);
        touch(180, 330); send('blur'); slide(185, 330); lift(185, 330);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('a finger whose release was lost does not block the next touch', () => {
        touch(180, 330);
        const calls = spy(plain);
        touch(400, 200, { pointerId: 12 }); lift(400, 200, { pointerId: 12 });
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('a control that throws at the release does not block what follows', () => {
        box.mouse.leftUp = () => { throw new Error('voulue'); };
        touch(180, 330);
        assert.throws(() => lift(180, 330), /voulue/);
        const calls = spy(plain);
        press(400, 200);
        assert.deepEqual(calls, ['enter', 'leftDown']);
    });

    it('a control that loses the focus at the release (a dialog box) throws nothing', () => {
        box.mouse.leftUp = () => send('blur');
        touch(180, 330); lift(180, 330);
        assert.equal(Core.mousehover.control, null);
    });
});

describe('runtime: the long press', () => {
    it('after half a second without moving, the finger moves the control, until it is lifted', () => {
        box.canMove = true;
        const calls = spy(box);
        touch(180, 330);
        assert.deepEqual(hold(), [500]);
        assert.deepEqual([Core.mouse.left, Core.mouse.right], [false, true]);
        slide(200, 340); slide(210, 320);
        assert.deepEqual([box.absolute.x, box.absolute.y], [60, 170]);
        lift(210, 320);
        assert.deepEqual(calls, ['enter', 'leftDown', 'leftUp', 'rightDown', 'rightUp', 'leave']);
        assert.deepEqual([Core.mouse.right, Core.transformation.control], [false, null]);
        slide(300, 300);
        assert.deepEqual([box.absolute.x, box.absolute.y], [60, 170]);
    });

    it('a trembling finger can make a long press; a finger that slides or is lifted cannot', () => {
        touch(180, 330); slide(188, 335);
        assert.equal(hold().length, 1);
        assert.equal(Core.mouse.right, true);
        lift(188, 335);
        touch(180, 330); slide(192, 330); slide(180, 330);
        assert.equal(hold().length, 0, 'back at its starting point, it has slid all the same');
        lift(180, 330);
        touch(180, 330); lift(180, 330);
        assert.equal(hold().length, 0);
    });

    it('a pen too; it still hovers once lifted', () => {
        const pen = { pointerType: 'pen' };
        touch(180, 330, pen); hold();
        assert.equal(Core.mouse.right, true);
        lift(180, 330, pen);
        assert.deepEqual([Core.mouse.right, Core.mousehover.control], [false, box]);
        touch(180, 330, { ...pen, button: 2, buttons: 2 });
        assert.equal(hold().length, 0, 'its own right button waits for nothing');
    });

    it('interrupted or losing the focus, it lets go of the control', () => {
        box.canMove = true;
        for(const stop of [() => finger('pointercancel', 0, 0), () => send('blur')]){
            touch(180, 330); hold();
            assert.equal(Core.transformation.control, box);
            stop();
            assert.deepEqual([Core.mouse.right, Core.transformation.control], [false, null]);
        }
    });
});

describe('runtime: edge cases', () => {
    it('the browser writes when the field has just lost the focus: nothing is thrown, the area is emptied', () => {
        Core.focus = null;
        browserWrites('x');
        assert.equal(area.value, '');
        assert.equal(r.text, '');
    });

    it('after a dead key, a shortcut remains a shortcut, and AltGr is written by the browser', () => {
        r.setText('ab'); r.select(2);
        key('Dead');
        assert.equal(key('a', 'ctrl'), true);
        assert.deepEqual([r.selectionStart, r.selectionEnd], [0, 2]);
        key('Dead');
        assert.equal(key('@', 'ctrl', 'alt'), false, 'AltGr: the composed character comes through the input area');
        assert.equal(r.text, 'ab');
    });

    it('AltGr+C writes a character: it is not "copy"', () => {
        assert.equal(key('c', 'ctrl', 'alt'), true);
        assert.equal(r.text, 'c');
    });

    it('Delete and Insert alone are not clipboard keys', () => {
        r.setText('ab'); r.select(0);
        assert.equal(key('Delete'), true);
        assert.equal(r.text, 'b');
        key('Insert');
        assert.equal(r.text, 'b');
    });

    it('the plain text field: Alt+arrow and a key without a name stay with the browser', () => {
        Core.focus = plain; frame();
        assert.equal(key('ArrowLeft', 'alt'), false);
        assert.equal(key(''), false);
        assert.equal(send('keydown', { key: undefined }).defaultPrevented, false);
    });

    it('a control that only has one of the two methods of a text field is not one', () => {
        box.insertAtCursor = () => true;
        Core.focus = box; frame();
        assert.equal(active(), body);
    });
});
