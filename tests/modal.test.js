/** A modal window (form.modal) and the dialogue box built on it (ControlDialog, Dialog). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryForm } from '../form.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryDialog, Dialog } from '../Controls/controldialog.js';
import { PaintRecorder, createForm, createControl, ids, inside } from './helpers.js';

class FactoryFormRecorder extends FactoryForm {
    createPaint(){ return new PaintRecorder(); }
}
class FactoryDialogRecorder extends FactoryDialog {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), 600 × 400, borders of 10; under fills its inside. The modal window is at (300, 150), 200 × 150.
let form, under, modal, inner, dispatcher;
function scene(){
    form = createForm();
    dispatcher = new Dispatcher();
    under = createControl(form, 'under', 0, 0, 580, 380);
    under.calls = [];
    for(const name of ['leftDown', 'rightDown', 'click', 'enter']) under.mouse[name] = () => under.calls.push(name);
    under.keyboard.keyDown = () => under.calls.push('key');
    modal = Object.assign(new FactoryFormRecorder().create(300, 150, 200, 150), { id: 'modal', modal: true });
    inner = createControl(modal, 'inner', 0, 0, 180, 130);
    inner.calls = [];
    inner.mouse.click = () => inner.calls.push('click');
    inner.keyboard.keyDown = () => inner.calls.push('key');
}
const keys = key => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false });
function click(x, y, button = 'left'){ dispatcher.pointerDown(button, x, y); dispatcher.pointerUp(button, x, y); }

describe('A modal window', () => {
    it('the mouse does not reach the windows behind it, and a press beside it keeps the focus', () => {
        scene();
        assert.deepEqual([Core.modal, Core.blocks(form), Core.blocks(modal)], [modal, true, false]);
        inner.focus();
        dispatcher.pointerMove(150, 100, 0);
        assert.equal(Core.mousehover.control, null);
        click(150, 100);
        click(150, 100, 'right');
        click(20, 20);
        assert.deepEqual([under.calls, Core.focus, Core.transformation.control], [[], inner, null]);
        click(350, 200);
        assert.deepEqual(inner.calls, ['click']);
    });
    it('a control behind it receives no key', () => {
        scene();
        Core.focus = under;
        dispatcher.keyDown(keys('a'));
        assert.deepEqual(under.calls, []);
        inner.focus();
        dispatcher.keyDown(keys('a'));
        assert.deepEqual(inner.calls, ['key']);
    });
    it('a window opened in front of it works; closed, everything works again', () => {
        scene();
        const front = Object.assign(new FactoryFormRecorder().create(120, 60, 100, 100), { id: 'front' });
        const button = createControl(front, 'button', 0, 0, 80, 80);
        let clicks = 0;
        button.mouse.click = () => clicks++;
        click(150, 100);
        assert.deepEqual([clicks, Core.blocks(front)], [1, false]);
        front.close();
        modal.close();
        assert.deepEqual([Core.modal, Core.blocks(form)], [null, false]);
        click(150, 100);
        assert.deepEqual(under.calls, ['enter', 'leftDown', 'click']);
    });
    it('the windows behind it are shaded, and only they', () => {
        scene();
        dispatcher.frame();
        assert.deepEqual([form.paint.named('withAlpha').at(-1), modal.paint.named('withAlpha')], [[0.25], []]);
        assert.deepEqual(form.paint.named('fillRectangle').at(-1), [0, 0, 600, 400, '#000000']);
        modal.close();
        form.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual(form.paint.named('withAlpha'), []);
    });
    it('with two modal windows, the one in front keeps everything', () => {
        scene();
        const second = Object.assign(new FactoryFormRecorder().create(320, 170, 100, 100), { id: 'second', modal: true });
        assert.deepEqual([Core.modal, Core.blocks(modal)], [second, true]);
        click(310, 160);
        assert.deepEqual(inner.calls, []);
        second.close();
        click(310, 160);
        assert.deepEqual(inner.calls, ['click']);
    });
});

// The area of the host is 800 × 600. The fake painter measures 8 pixels per character; a line of text is 19 high.
// A box with a short message and two buttons is 294 × 130, so at (253, 235): its inside starts at (254, 267).
// Its buttons are 84 × 30, at y = 51: the first from x = 100, the second from 192.
let dialog, button, log;
function box(settings = {}){
    form = createForm();
    Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
    dispatcher = new Dispatcher();
    button = Object.assign(new FactoryButton().create(0, 0, 100, 30), { id: 'button' });
    form.add(button);
    button.focus();
    dialog = Object.assign(new FactoryDialogRecorder().create(), { id: 'dialog', title: 'Delete', text: 'Delete?',
        buttons: [{ text: 'Yes', value: true, default: true }, { text: 'No', value: false, cancel: true }] }, settings);
    log = [];
    dialog.onAnswer = value => log.push(['method', value]);
    dialog.events.on('answer', (control, value) => log.push(['heard', value]));
}
const YES = [396, 333], NO = [488, 333], CLOSE = [253 + 294 - 24, 250];
const done = () => { delete Core.area; };

describe('ControlDialog', () => {
    it('is created closed; show sizes it for its content, centres it, and gives the focus to the default button', () => {
        box();
        assert.deepEqual([ids(Core.controls), dialog.shown, dialog.modal, dialog.maximizable, dialog.canResize], [['form'], false, true, false, false]);
        dialog.show();
        assert.deepEqual([ids(Core.controls), dialog.shown, Core.modal], [['form', 'dialog'], true, dialog]);
        assert.deepEqual([...inside(dialog), dialog.size.width, dialog.size.height], [253, 235, 294, 130]);
        const [label, yes, no] = dialog.children;
        assert.deepEqual([label.text, yes.text, no.text, Core.focus], ['Delete?', 'Yes', 'No', yes]);
        assert.deepEqual([[yes.inside.x, yes.inside.y, yes.size.width, yes.size.height], [no.inside.x, no.inside.y]], [[100, 51, 84, 30], [192, 51]]);
        done();
    });
    it('a button answers its value, closes the box and gives the focus back', () => {
        box();
        dialog.show();
        click(...YES);
        assert.deepEqual([log, dialog.shown, Core.focus, Core.modal], [[['method', true], ['heard', true]], false, button, null]);
        dialog.show();
        click(...NO);
        assert.deepEqual(log.slice(2), [['method', false], ['heard', false]]);
        done();
    });
    it('Escape and the close button answer as the cancel button; without one, null', () => {
        box();
        dialog.show();
        dispatcher.keyDown(keys('Escape'));
        assert.deepEqual([log.splice(0), dialog.shown], [[['method', false], ['heard', false]], false]);
        dialog.show();
        click(...CLOSE);
        assert.deepEqual(log.splice(0), [['method', false], ['heard', false]]);
        dialog.buttons = [{ text: 'Fine', value: 'fine', default: true }];
        dialog.show();
        dialog.close();
        assert.deepEqual(log, [['method', null], ['heard', null]]);
        done();
    });
    it('Enter clicks the button that has the focus; from elsewhere in the box, the default one', () => {
        box();
        dialog.show();
        dispatcher.keyDown(keys('Tab'));
        assert.equal(Core.focus, dialog.children[2]);
        dispatcher.keyDown(keys('Enter'));
        assert.deepEqual(log.splice(0), [['method', false], ['heard', false]]);
        dialog.show();
        dialog.focus();
        dispatcher.keyDown(keys('Enter'));
        assert.deepEqual(log.splice(0), [], 'the box itself has no key');
        dialog.close();
        done();
    });
    it('answer(value) closes it as a button would; closed, it does nothing; onClosing can refuse', () => {
        box();
        dialog.answer('early');
        assert.deepEqual(log, []);
        dialog.show();
        dialog.onClosing = () => false;
        dialog.answer('refused');
        click(...YES);
        assert.deepEqual([log, dialog.shown], [[], true]);
        dialog.onClosing = () => true;
        dialog.answer('late');
        assert.deepEqual(log, [['method', 'late'], ['heard', 'late']]);
        done();
    });
    it('a long message is wrapped, and its line breaks are kept', () => {
        box({ text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen\nlast' });
        dialog.show();
        const lines = dialog.children[0].text.split('\n');
        assert.deepEqual(lines, ['one two three four five six seven eight nine ten', 'eleven twelve thirteen fourteen', 'last']);
        assert.deepEqual([dialog.size.width, dialog.size.height], [48 * 8 + 32 + 2, 16 + 3 * 19 + 16 + 30 + 16 + 33]);
        done();
    });
    it('with an input field: it has the focus, Enter answers its text, Escape answers null', () => {
        box({ prompt: true, value: 'old', buttons: [{ text: 'OK', default: true }, { text: 'Cancel', value: null, cancel: true }] });
        dialog.show();
        const field = dialog.field;
        assert.deepEqual([Core.focus, field.text, field.multiline, field.getSelectedText()], [field, 'old', false, 'old']);
        field.setText('new');
        dispatcher.keyDown(keys('Enter'));
        assert.deepEqual([log.splice(0), dialog.value, dialog.field], [[['method', 'new'], ['heard', 'new']], 'new', field]);
        dialog.show();
        assert.equal(dialog.field.text, 'new');
        dispatcher.keyDown(keys('Escape'));
        assert.deepEqual(log, [['method', null], ['heard', null]]);
        done();
    });
    it('without an area, it is centred over the window that had the focus', () => {
        box();
        delete Core.area;
        dialog.show();
        assert.deepEqual(inside(dialog), [100 + (600 - 294) / 2, 50 + (400 - 130) / 2]);
    });
    it('the window behind it waits: the button below is not clicked, and its keys are not sent', () => {
        box();
        let clicks = 0;
        button.onClick = () => clicks++;
        dialog.show();
        click(150, 70);
        assert.deepEqual([clicks, dialog.shown, Core.focus], [0, true, dialog.children[1]]);
        dialog.close();
        click(150, 70);
        assert.equal(clicks, 1);
        done();
    });
});

describe('Dialog: the three usual boxes', () => {
    const factory = () => new FactoryDialogRecorder();
    function start(){
        form = createForm();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        dispatcher = new Dispatcher();
    }
    it('confirm resolves true or false, and destroys its box', async () => {
        start();
        let promise = Dialog.confirm('Delete?', { title: 'Delete', factory: factory() });
        const shown = Core.controls.at(-1);
        assert.deepEqual([shown.title, shown.text, shown.buttons.map(button => button.text)], ['Delete', 'Delete?', ['Yes', 'No']]);
        click(...YES);
        assert.equal(await promise, true);
        assert.deepEqual([ids(Core.controls), shown.paint.named('dispose').length], [['form'], 1]);
        promise = Dialog.confirm('Delete?', { factory: factory() });
        dispatcher.keyDown(keys('Escape'));
        assert.equal(await promise, false);
        done();
    });
    it('message resolves with nothing, by its button, Enter or Escape', async () => {
        start();
        for(const key of ['Enter', 'Escape']){
            const promise = Dialog.message('Saved.', { factory: factory() });
            assert.deepEqual(Core.controls.at(-1).buttons.map(button => button.text), ['OK']);
            dispatcher.keyDown(keys(key));
            assert.equal(await promise, undefined);
        }
        assert.deepEqual(ids(Core.controls), ['form']);
        done();
    });
    it('prompt resolves the text typed, or null when cancelled', async () => {
        start();
        let promise = Dialog.prompt('Its name:', { value: 'New file', factory: factory() });
        const shown = Core.controls.at(-1);
        assert.equal(shown.field.text, 'New file');
        shown.field.setText('Report');
        dispatcher.keyDown(keys('Enter'));
        assert.equal(await promise, 'Report');
        promise = Dialog.prompt('Its name:', { factory: factory() });
        assert.equal(Core.controls.at(-1).field.text, '');
        dispatcher.keyDown(keys('Escape'));
        assert.equal(await promise, null);
        done();
    });
    it('the texts of the buttons come from Dialog.labels', async () => {
        start();
        const before = { ...Dialog.labels };
        Object.assign(Dialog.labels, { yes: 'Oui', no: 'Non' });
        const promise = Dialog.confirm('Supprimer ?', { factory: factory() });
        assert.deepEqual(Core.controls.at(-1).buttons.map(button => button.text), ['Oui', 'Non']);
        Object.assign(Dialog.labels, before);
        dispatcher.keyDown(keys('Escape'));
        await promise;
        done();
    });
});
