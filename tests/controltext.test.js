/**
 * The text field of Control, driven by the Dispatcher: keys, a mouse, frames.
 *
 * The fake canvas measures 8 px per character. The scene (page coordinates):
 *   - window A at (100, 100), 400 × 300, border 10;
 *   - field t: page from (130, 130) to (330, 230); its text starts at (150, 150),
 *     160 px wide (20 characters) and 60 px high (3 lines of 18 px);
 *   - field u, next to it: page from (130, 250) to (330, 350).
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryText, ControlText, ClipboardText } from '../Controls/controltext.js';

// A fake 2D context: every method exists and does nothing; texts measure 8 px per character.
let measures = 0;
const context = new Proxy({ measureText: text => { measures++; return { width: text.length * 8 }; } },
    { get: (target, key) => key in target ? target[key] : () => undefined });
globalThis.document = {
    body: { appendChild(){}, style: {} },
    createElement(){ return { style: {}, width: 0, height: 0, getContext(){ return context; } }; }
};

let A, t, u, dispatcher;
const realNow = Date.now;
let clock = null;                 // a fake clock, when a test needs one

function scene(){
    Core.reset();
    clock = null;
    Date.now = () => clock === null ? realNow() : clock;
    ControlText.clipboard = new ClipboardText();
    A = new FactoryForm().create(100, 100, 400, 300);
    t = new FactoryText().create(20, 20, 200, 100);
    t.id = 't';
    A.add(t);
    u = new FactoryText().create(20, 140, 200, 100);
    u.id = 'u';
    A.add(u);
    dispatcher = new Dispatcher();
    Core.focus = t;
}
const it = (name, fn) => nodeIt(name, () => { scene(); try{ fn(); } finally { Date.now = realNow; } });

const LH = 18;
/** A key, with its modifiers: press('ArrowLeft', 'shift', 'ctrl'). */
function press(key, ...mods){
    dispatcher.keyDown({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });
    dispatcher.keyUp({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false });
}
function type(text){ for(const character of text) press(character === '\n' ? 'Enter' : character); }
/** The page under the column and the displayed line of field t (in the middle of the line; dx shifts in pixels). */
const at = (column, line, dx = 0) => [150 + column * 8 + dx, 150 + line * LH + 9];
function down(column, line, dx = 0){ dispatcher.pointerMove(...at(column, line, dx), 0); dispatcher.pointerDown('left'); }
function up(){ dispatcher.pointerUp('left'); }
function click(column, line, dx = 0){ down(column, line, dx); up(); }
const selected = control => [control.selection.start, control.selection.end];

describe('Text field: the three original defects', () => {
    it('three left arrows in an empty field, then "abc": the text is "abc"', () => {
        press('ArrowLeft'); press('ArrowLeft'); press('ArrowLeft');
        assert.equal(t.cursor.position, 0);
        type('abc');
        assert.equal(t.text, 'abc');
        assert.equal(t.cursor.position, 3);
    });

    it('"abc", Enter, Tab: the second line exists, and drawing throws nothing', () => {
        type('abc\n'); press('Tab');
        assert.equal(t.text, 'abc\n    ');
        dispatcher.frame();
        assert.deepEqual(t.lines, ['abc', '    ']);
        assert.deepEqual([t.cursor.line, t.cursor.column], [1, 4]);
    });

    it('emptying the field from the program after typing several lines: drawing throws nothing', () => {
        type('abc\ndef\nghi');
        dispatcher.frame();
        t.text = '';
        dispatcher.frame();
        assert.deepEqual(t.lines, ['']);
        assert.deepEqual([t.cursor.position, t.cursor.line, t.cursor.column], [0, 0, 0]);
        type('x');
        assert.equal(t.text, 'x');
    });
});

describe('Text field: typing and deleting', () => {
    it('inserts at the caret, in the middle of the text', () => {
        type('ac'); press('ArrowLeft'); type('b');
        assert.equal(t.text, 'abc');
        assert.equal(t.cursor.position, 2);
    });

    it('Backspace and Delete erase one character, and nothing at the end of the text', () => {
        type('abcd'); press('Backspace');
        assert.equal(t.text, 'abc');
        press('Home'); press('Delete');
        assert.equal(t.text, 'bc');
        press('Backspace');
        assert.equal(t.text, 'bc');
        press('End'); press('Delete');
        assert.equal(t.text, 'bc');
    });

    it('Ctrl+Backspace and Ctrl+Delete erase a word', () => {
        type('un deux trois'); press('Backspace', 'ctrl');
        assert.equal(t.text, 'un deux ');
        press('Home'); press('Delete', 'ctrl');
        assert.equal(t.text, 'deux ');
    });

    it('typing replaces the selection; Backspace erases it', () => {
        type('abcdef'); t.select(1, 4); type('X');
        assert.equal(t.text, 'aXef');
        assert.equal(t.cursor.position, 2);
        t.select(3, 1); press('Backspace');
        assert.equal(t.text, 'af');
        assert.deepEqual(selected(t), [1, 1]);
    });

    it('maxLength cuts what exceeds, when typing as when pasting', () => {
        t.maxLength = 5;
        type('abcdefg');
        assert.equal(t.text, 'abcde');
        t.select(1, 3); t.paste('123456');
        assert.equal(t.text, 'a123de'.slice(0, 1) + '12' + 'de');
    });

    it('read-only: no change by the user, but moving, selecting and copying', () => {
        u.tabStop = false; // otherwise, Tab would go there
        t.text = 'abc';
        t.readonly = true;
        ControlText.clipboard.write('pasted');
        type('x'); press('Backspace'); press('Delete'); press('Enter'); press('Tab'); press('v', 'ctrl'); press('Insert', 'shift');
        assert.equal(t.text, 'abc');
        press('a', 'ctrl');
        assert.deepEqual(selected(t), [0, 3]);
        press('x', 'ctrl'); press('Delete', 'shift'); press('v', 'ctrl');
        assert.equal(t.text, 'abc');
        assert.equal(ControlText.clipboard.read(), 'pasted', 'cut refused: the clipboard is intact');
        press('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'abc');
        t.setText('par programme');
        assert.equal(t.text, 'par programme', 'the program itself can change it');
        press('z', 'ctrl');
        assert.equal(t.text, 'par programme', 'and the user cannot undo it');
        t.readonly = false;
        press('z', 'ctrl'); t.readonly = true; press('y', 'ctrl');
        assert.equal(t.text, 'abc', 'nor redo it');
    });

    it('on a single line: Enter does nothing, a pasted text loses its line breaks', () => {
        t.multiline = false;
        type('ab'); press('Enter');
        assert.equal(t.text, 'ab');
        t.paste('c\nd\r\ne');
        assert.equal(t.text, 'abc d e');
        dispatcher.frame();
        assert.equal(t.lines.length, 1);
    });

    it('AltGr (Ctrl+Alt) types its character; Ctrl or Alt with a letter types nothing', () => {
        press('@', 'ctrl', 'alt');
        assert.equal(t.text, '@');
        press('k', 'ctrl'); press('k', 'alt'); press('k', 'meta'); press('F5'); press('Dead'); press('Shift');
        assert.equal(t.text, '@');
    });

    it('an emoji (two units) is typed, crossed and erased in one go', () => {
        type('a😀b');
        assert.equal(t.text, 'a😀b');
        press('ArrowLeft'); press('ArrowLeft');
        assert.equal(t.cursor.position, 1);
        press('ArrowRight');
        assert.equal(t.cursor.position, 3);
        press('Backspace');
        assert.equal(t.text, 'ab');
    });

    it('onChange is called at each change by the editor, not by text = ...', () => {
        let changes = 0, heard = 0;
        t.onChange = () => changes++;
        t.events.on('change', field => { if(field === t) heard++; });
        type('ab'); press('Backspace'); t.undo(); t.setText('x');
        assert.deepEqual([changes, heard], [5, 5]);
        t.text = 'y'; press('ArrowLeft');
        assert.deepEqual([changes, heard], [5, 5]);
    });
});

describe('Text field: moving the caret', () => {
    it('the arrows never leave the text', () => {
        type('ab');
        press('ArrowRight'); press('ArrowRight');
        assert.equal(t.cursor.position, 2);
        press('ArrowDown');
        assert.equal(t.cursor.position, 2);
        for(let i = 0; i < 5; i++) press('ArrowLeft');
        assert.equal(t.cursor.position, 0);
        press('ArrowUp');
        assert.equal(t.cursor.position, 0);
    });

    it('Home, End, Ctrl+Home, Ctrl+End', () => {
        type('abc\ndef\nghi'); press('ArrowUp');
        press('Home');
        assert.equal(t.cursor.position, 4);
        press('End');
        assert.equal(t.cursor.position, 7);
        press('Home', 'ctrl');
        assert.equal(t.cursor.position, 0);
        press('End', 'ctrl');
        assert.equal(t.cursor.position, 11);
    });

    it('Ctrl+Right and Ctrl+Left go from word to word, punctuation and lines included', () => {
        t.text = 'un, deux\ntrois';
        const stops = [];
        for(let i = 0; i < 6; i++){ press('ArrowRight', 'ctrl'); stops.push(t.cursor.position); }
        assert.deepEqual(stops, [2, 4, 8, 9, 14, 14]);
        const back = [];
        for(let i = 0; i < 6; i++){ press('ArrowLeft', 'ctrl'); back.push(t.cursor.position); }
        assert.deepEqual(back, [9, 8, 4, 2, 0, 0]);
    });

    it('Up and Down keep the aimed column across a shorter line', () => {
        t.text = 'abcdef\nab\nabcdef';
        t.select(5);
        press('ArrowDown');
        assert.deepEqual([t.cursor.line, t.cursor.column], [1, 2]);
        press('ArrowDown');
        assert.deepEqual([t.cursor.line, t.cursor.column], [2, 5]);
        press('ArrowUp'); press('ArrowUp');
        assert.equal(t.cursor.position, 5);
    });

    it('Shift extends the selection; an arrow alone collapses it to its edge', () => {
        type('abcdef'); press('Home');
        press('ArrowRight', 'shift'); press('ArrowRight', 'shift'); press('ArrowRight', 'shift');
        assert.deepEqual(selected(t), [0, 3]);
        assert.equal(t.getSelectedText(), 'abc');
        press('ArrowLeft', 'shift');
        assert.deepEqual(selected(t), [0, 2]);
        press('ArrowRight');
        assert.deepEqual([t.cursor.position, t.selection.empty], [2, true]);
        press('End', 'shift'); press('ArrowLeft');
        assert.deepEqual([t.cursor.position, t.selection.empty], [2, true]);
        press('Home', 'shift', 'ctrl');
        assert.deepEqual(selected(t), [0, 2]);
        press('Escape');
        assert.equal(t.selection.empty, true);
    });

    it('Ctrl+A selects everything without scrolling', () => {
        t.text = 'a\nb\nc\nd\ne\nf';
        dispatcher.frame();
        press('a', 'ctrl');
        assert.deepEqual(selected(t), [0, 11]);
        assert.equal(t.scroll, 0);
    });

    it('Page Down and Page Up move by one field height, and the field scrolls', () => {
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        press('PageDown');
        assert.equal(t.cursor.line, 3);
        assert.equal(t.scroll, 1);
        press('PageDown'); press('PageDown');
        assert.equal(t.cursor.position, t.text.length);
        assert.equal(t.scroll, 5);
        press('PageUp');
        assert.equal(t.cursor.line, 4);
    });
});

describe('Text field: wrapped lines', () => {
    // 20 characters per line.
    const text = 'aaaa bbbb cccc dddd eeee ffff gggg hhhh';

    it('each character stays in a line: spaces are not lost', () => {
        t.text = text + '\n  deux espaces devant, et un mot beaucouptroplongpourtenirdansla ligne';
        dispatcher.frame();
        assert.equal(t.lines.join('').length, t.text.length - 1, 'everything but the line break');
        assert.deepEqual(t.lines.slice(0, 2), ['aaaa bbbb cccc dddd ', 'eeee ffff gggg hhhh']);
        assert.ok(t.lines.every(line => line.trimEnd().length <= 20));
        assert.equal(t.lines[2].startsWith('  deux'), true);
        for(let i = 1; i < t.rows.length; i++)
            assert.ok(t.rows[i].start === t.rows[i - 1].end || t.rows[i].start === t.rows[i - 1].end + 1);
    });

    it('a word that exceeds goes whole to the next line; wider than the field, it is cut', () => {
        t.text = 'aaaaaaa bbbbbbb ccccccc';
        dispatcher.frame();
        assert.deepEqual(t.lines, ['aaaaaaa bbbbbbb ', 'ccccccc']);
        t.text = 'a 0123456789012345678901234';
        dispatcher.frame();
        assert.deepEqual(t.lines, ['a ', '01234567890123456789', '01234']);
    });

    it('the caret follows the typed text from one wrapped line to the next', () => {
        type(text);
        dispatcher.frame();
        assert.deepEqual([t.cursor.line, t.cursor.column], [1, 19]);
        press('Home');
        assert.equal(t.cursor.position, 20);
        press('ArrowLeft');
        assert.deepEqual([t.cursor.line, t.cursor.column], [0, 19]);
    });

    it('End stays on the wrapped line, Home of the next one is the same position', () => {
        t.text = text;
        press('End');
        assert.deepEqual([t.cursor.position, t.cursor.line], [20, 0]);
        press('ArrowDown'); press('Home');
        assert.deepEqual([t.cursor.position, t.cursor.line], [20, 1]);
        press('End');
        assert.deepEqual([t.cursor.position, t.cursor.line], [39, 1]);
    });

    it('without wrapping, the field scrolls horizontally to keep the caret visible', () => {
        t.wrap = false;
        type('0123456789012345678901234567890123456789');
        dispatcher.frame();
        assert.equal(t.lines.length, 1);
        assert.equal(t.scrollX, 40 * 8 - 160 + 2);
        assert.ok(t.cursor.x <= 160);
        press('Home');
        assert.equal(t.scrollX, 0);
    });

    it('resized, the field wraps again', () => {
        t.text = text;
        dispatcher.frame();
        assert.equal(t.lines.length, 2);
        t.resize.to(120, 100);
        dispatcher.frame();
        assert.equal(t.lines.length, 4);
    });
});

describe('Text field: clipboard', () => {
    it('Ctrl+C, Ctrl+X, Ctrl+V, from one field to the other', () => {
        type('welcome world'); t.select(0, 7);
        press('c', 'ctrl');
        assert.equal(t.text, 'welcome world');
        Core.focus = u;
        press('v', 'ctrl'); press('v', 'ctrl');
        assert.equal(u.text, 'welcomewelcome');
        u.select(0, 7); press('x', 'ctrl');
        assert.equal(u.text, 'welcome');
        assert.equal(ControlText.clipboard.read(), 'welcome');
        press('Insert', 'shift');
        assert.equal(u.text, 'welcomewelcome');
    });

    it('without a selection, copying and cutting change neither the text nor the clipboard', () => {
        ControlText.clipboard.write('avant');
        type('abc'); press('c', 'ctrl'); press('x', 'ctrl');
        assert.equal(t.text, 'abc');
        assert.equal(ControlText.clipboard.read(), 'avant');
    });

    it('the clipboard can be replaced by the one of an adapter', () => {
        const calls = [];
        ControlText.clipboard = { read(){ return 'from the system'; }, write(text){ calls.push(text); } };
        type('abc'); press('a', 'ctrl'); press('c', 'ctrl');
        assert.deepEqual(calls, ['abc']);
        press('v', 'ctrl');
        assert.equal(t.text, 'from the system');
    });
});

describe('Text field: undo and redo', () => {
    it('keystrokes close together are undone together, then redone', () => {
        type('abc');
        press('z', 'ctrl');
        assert.equal(t.text, '');
        press('z', 'ctrl');
        assert.equal(t.text, '');
        press('y', 'ctrl');
        assert.equal(t.text, 'abc');
        press('z', 'ctrl'); press('Z', 'ctrl', 'shift');
        assert.equal(t.text, 'abc');
        assert.equal(t.cursor.position, 3);
    });

    it('a pause, a caret move or another action starts a new group', () => {
        clock = 1000;
        type('ab');
        clock = 5000;
        type('cd');
        press('ArrowLeft'); press('ArrowRight');
        type('e');
        press('Backspace'); press('Backspace');
        const steps = [];
        while(t.undo()) steps.push(t.text);
        assert.deepEqual(steps, ['abcde', 'abcd', 'ab', '']);
    });

    it('undoing restores the selection too; a new keystroke empties what could be redone', () => {
        type('abcdef'); t.select(1, 4); press('Delete');
        assert.equal(t.text, 'aef');
        press('z', 'ctrl');
        assert.equal(t.text, 'abcdef');
        assert.deepEqual(selected(t), [1, 4]);
        press('y', 'ctrl');
        assert.equal(t.text, 'aef');
        press('z', 'ctrl'); type('X');
        assert.equal(t.canRedo(), false);
        assert.equal(t.text, 'aXef');
    });

    it('text = ... empties the history; setText, however, can be undone', () => {
        type('abc');
        t.text = 'replaced';
        assert.equal(t.canUndo(), false);
        press('z', 'ctrl');
        assert.equal(t.text, 'replaced');
        t.setText('nouveau');
        assert.equal(t.undo(), true);
        assert.equal(t.text, 'replaced');
    });
});

describe('Text field: methods for the program', () => {
    it('insertText, deleteText, replaceText, clear', () => {
        t.text = 'abcdef';
        t.insertText('XY', 2);
        assert.equal(t.text, 'abXYcdef');
        assert.equal(t.cursor.position, 4);
        t.deleteText(2, 4);
        assert.equal(t.text, 'abcdef');
        t.replaceText(4, 1, '-');
        assert.equal(t.text, 'a-ef');
        t.insertText('!', 99); t.insertText('?', -5);
        assert.equal(t.text, '?a-ef!');
        t.clear();
        assert.equal(t.text, '');
        assert.equal(t.clear(), false, 'already empty: nothing changed');
    });

    it('the caret and the selection stay in the text when the program shortens it', () => {
        type('abcdefgh'); t.select(2, 8);
        t.text = 'abc';
        dispatcher.frame();
        assert.deepEqual(selected(t), [2, 3]);
        assert.equal(t.getSelectedText(), 'c');
    });
});

describe('Text field: mouse', () => {
    const text = 'un deux trois\nquatre cinq';

    it('a click places the caret at the nearest boundary, and gives the focus', () => {
        t.text = text;
        Core.focus = null;
        click(3, 0, 1);
        assert.equal(Core.focus, t);
        assert.equal(t.cursor.position, 3);
        click(3, 0, 6);
        assert.equal(t.cursor.position, 4);
        click(15, 0);
        assert.equal(t.cursor.position, 13, 'after the end of the line');
        click(2, 1);
        assert.equal(t.cursor.position, 16);
        click(2, 2);
        assert.equal(t.cursor.position, 16, 'below the last line');
    });

    it('Shift+click extends the selection', () => {
        t.text = text;
        click(3, 0);
        dispatcher.keyDown({ key: 'Shift', keyCode: 16, shift: true, ctrl: false, alt: false, meta: false });
        click(7, 0);
        assert.deepEqual(selected(t), [3, 7]);
    });

    it('dragging selects, in both directions, and stops at the release', () => {
        t.text = text;
        down(3, 0);
        dispatcher.pointerMove(...at(7, 0), 1);
        assert.deepEqual([t.selection.anchor, t.cursor.position], [3, 7]);
        dispatcher.pointerMove(...at(1, 0), 1);
        assert.deepEqual([t.selection.anchor, t.cursor.position], [3, 1]);
        dispatcher.pointerMove(...at(4, 1), 1);
        assert.deepEqual(selected(t), [3, 18]);
        up();
        dispatcher.pointerMove(...at(0, 0), 0);
        assert.deepEqual(selected(t), [3, 18]);
    });

    it('the drag continues outside the field, at each frame, and the field scrolls', () => {
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        clock = 1000;
        down(0, 0);
        dispatcher.pointerMove(150, 500, 1);        // far below the field, outside it
        for(let i = 0; i < 4; i++){ clock += 60; dispatcher.frame(); }
        assert.equal(t.scroll, 4);
        assert.equal(t.selection.anchor, 0);
        assert.equal(t.cursor.line, 6, 'the last fully visible line');
        dispatcher.pointerMove(150, 0, 1);          // above
        for(let i = 0; i < 2; i++){ clock += 60; dispatcher.frame(); }
        assert.equal(t.scroll, 2);
        assert.equal(t.cursor.line, 2);
    });

    it('released outside the field, the drag stops anyway', () => {
        t.text = text;
        down(3, 0);
        dispatcher.pointerMove(900, 900, 1);
        up();                                       // the release goes to the hovered control: nobody
        dispatcher.frame();
        dispatcher.pointerMove(...at(8, 0), 0);
        assert.equal(t.selection.anchor, 3);
        assert.notEqual(t.cursor.position, 8);
    });

    it('double click: the word; triple click: the paragraph; then a single click again', () => {
        t.text = text;
        clock = 1000;
        click(4, 0);
        clock += 100; click(4, 0);
        assert.equal(t.getSelectedText(), 'deux');
        clock += 100; click(4, 0);
        assert.equal(t.getSelectedText(), 'un deux trois');
        clock += 100; click(4, 0);
        assert.equal(t.selection.empty, true);
        clock += 1000; click(4, 0);
        clock += 1000; click(4, 0);
        assert.equal(t.selection.empty, true, 'two slow clicks do not make a double click');
    });

    it('double click then drag: the selection extends word by word', () => {
        t.text = text;
        clock = 1000;
        click(4, 0);
        clock += 100; down(4, 0);
        dispatcher.pointerMove(...at(10, 0), 1);
        assert.equal(t.getSelectedText(), 'deux trois');
        dispatcher.pointerMove(...at(1, 0), 1);
        assert.equal(t.getSelectedText(), 'un deux');
    });

    it('the wheel scrolls, and lets the page scroll when the field is at the end', () => {
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        dispatcher.pointerMove(...at(1, 1), 0);
        assert.equal(dispatcher.wheel(0, -100), false, 'already at the top');
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(t.scroll, 3);
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(t.scroll, 5);
        assert.equal(dispatcher.wheel(0, 100), false, 'already at the bottom');
        t.text = 'court';
        assert.equal(dispatcher.wheel(0, 100), false, 'nothing to scroll');
    });

    it('the scroll bar only exists if the text exceeds, and can be dragged', () => {
        t.text = 'court';
        dispatcher.frame();
        assert.equal(t.scrollbarRectangle(), null);
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        dispatcher.frame();
        const bar = t.scrollbarRectangle();
        assert.equal(bar.thumbY, bar.y);
        // The area of the bar: the 10 px on the left of the right border of the field (page x from 310 to 320).
        dispatcher.pointerMove(315, 130 + bar.y + 2, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(315, 130 + bar.y + bar.height, 1);
        assert.equal(t.scroll, 5);
        dispatcher.pointerMove(315, 50, 1);          // above the field, outside it
        dispatcher.frame();
        assert.equal(t.scroll, 0);
        up();
        assert.equal(t.selection.empty, true, 'the bar does not touch the selection');
    });
});

describe('Text field: splitting into lines', () => {
    it('an identical text set again at each frame is not measured again', () => {
        t.readonly = true;
        t.text = 'une ligne\nune autre ligne, plus longue que le champ';
        dispatcher.frame();
        measures = 0;
        for(let i = 0; i < 5; i++){
            t.text = 'une ligne\n';
            t.text += 'une autre ligne, plus longue que le champ';
            dispatcher.frame();
        }
        assert.equal(measures, 0);
        t.text += '!';
        dispatcher.frame();
        assert.ok(measures > 0, 'a changed text is measured again');
    });

    it('the field without a window keeps its text and throws nothing', () => {
        const alone = new FactoryText().create(0, 0, 200, 100);
        alone.text = 'abc\ndef';
        alone.insertAtCursor('x');
        alone.moveLine(1);
        assert.equal(alone.text, 'xabc\ndef');
        assert.deepEqual(alone.lines, ['xabc', 'def']);
    });
});

describe('Text field: what the dispatcher asks it', () => {
    const keys = (key, ...mods) => ({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });
    const MOVES = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];
    const EDITS = [keys('a'), keys(' '), keys('é'), keys('@', 'ctrl', 'alt'), keys('Backspace'), keys('Delete'), keys('Tab'), keys('Enter'),
        keys('z', 'ctrl'), keys('Z', 'ctrl', 'shift'), keys('y', 'ctrl'), keys('z', 'meta'), keys('Backspace', 'ctrl'), keys('Delete', 'ctrl')];
    const ALWAYS = [...MOVES.map(key => keys(key)), ...MOVES.map(key => keys(key, 'shift')), ...MOVES.map(key => keys(key, 'ctrl')),
        keys('Escape'), keys('Escape', 'ctrl'), keys('a', 'ctrl'), keys('A', 'ctrl', 'shift')];
    const NEVER = [keys('F5'), keys('r', 'ctrl'), keys('u', 'ctrl'), keys('b', 'ctrl'), keys('c', 'ctrl'), keys('x', 'ctrl'), keys('v', 'ctrl'),
        keys('Insert', 'ctrl'), keys('Insert', 'shift'), keys('Delete', 'shift'), keys('Insert'), ...MOVES.map(key => keys(key, 'alt')), keys('ArrowLeft', 'alt', 'shift'), keys('Backspace', 'alt'), keys('Tab', 'alt'), keys('a', 'alt'), keys('z', 'meta', 'alt'),
        keys('Shift', 'shift'), keys('Control', 'ctrl'), keys('Escape', 'alt'), keys(''), keys(undefined)];
    const names = list => list.map(k => [k.ctrl ? 'Ctrl' : '', k.meta ? 'Meta' : '', k.alt ? 'Alt' : '', k.shift ? 'Maj' : '', String(k.key)].filter(Boolean).join('+'));
    const accepted = (control, list) => names(list.filter(k => control.acceptsKey(k)));

    it('acceptsKey: the keys that type, move and undo, not those of the browser nor of the clipboard', () => {
        assert.deepEqual(accepted(t, EDITS), names(EDITS));
        assert.deepEqual(accepted(t, ALWAYS), names(ALWAYS));
        assert.deepEqual(accepted(t, NEVER), []);
    });

    it('acceptsKey on a single line: Enter stays with the host, the rest does not change', () => {
        t.multiline = false;
        assert.deepEqual(names(EDITS.filter(k => !t.acceptsKey(k))), ['Enter']);
        assert.deepEqual(accepted(t, ALWAYS), names(ALWAYS));
        assert.deepEqual(accepted(t, NEVER), []);
    });

    it('acceptsKey read-only: only the moves, Escape and Ctrl+A', () => {
        t.readonly = true;
        assert.deepEqual(accepted(t, EDITS), []);
        assert.deepEqual(accepted(t, ALWAYS), names(ALWAYS));
        assert.deepEqual(accepted(t, NEVER), []);
    });

    it('acceptsKey tells the truth: a refused key changes neither the text, nor the caret, nor the selection, nor the history', () => {
        // The clipboard keys act here, through the internal clipboard: the host sends them differently.
        const clipboard = k => (k.ctrl && ['c', 'x', 'v', 'Insert'].includes(k.key)) || (k.shift && ['Insert', 'Delete'].includes(k.key));
        for(const [readonly, multiline] of [[false, true], [false, false], [true, true]]){
            for(const k of [...EDITS, ...ALWAYS, ...NEVER]){
                if(clipboard(k)) continue;
                scene();
                u.tabStop = false; // otherwise, Tab would go there
                t.multiline = multiline;
                t.text = multiline ? 'un deux\ntrois quatre\ncinq' : 'un deux trois';
                t.select(4, 6);
                dispatcher.frame();
                t.readonly = readonly;
                const before = JSON.stringify([t.text, t.cursor.position, selected(t), t.canUndo()]);
                const used = dispatcher.keyDown(k);
                const after = JSON.stringify([t.text, t.cursor.position, selected(t), t.canUndo()]);
                assert.equal(used, t.acceptsKey(k), `the dispatcher returns the answer of the field: ${names([k])}`);
                if(!used) assert.equal(after, before, `key refused but with an effect: ${names([k])} (read-only ${readonly}, several lines ${multiline})`);
            }
        }
    });

    it('acceptsKey tells the truth: an accepted typing key changes the text or the history', () => {
        for(const k of EDITS){
            scene();
            t.text = 'un deux\ntrois';
            dispatcher.frame();
            t.select(4, 6);
            clock = 1000; press('x');
            clock = 5000; press('w'); press('z', 'ctrl');
            t.select(4, 6);
            const before = JSON.stringify([t.text, t.canUndo(), t.canRedo()]);
            dispatcher.keyDown(k);
            assert.notEqual(JSON.stringify([t.text, t.canUndo(), t.canRedo()]), before, names([k])[0]);
        }
    });

    it('mouseCursor: the text bar over the text, the arrow over the border and the margin', () => {
        t.text = 'abc';
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
        assert.equal(dispatcher.pointerMove(150, 150, 0), 'text', 'the corner of the text rectangle');
        assert.equal(dispatcher.pointerMove(149, 160, 0), 'default', 'the left margin');
        assert.equal(dispatcher.pointerMove(160, 149, 0), 'default', 'the top margin');
        assert.equal(dispatcher.pointerMove(133, 133, 0), 'default', 'the border');
        const rect = t.rectangleText();
        assert.equal(dispatcher.pointerMove(150 + rect.width, 150 + rect.height, 0), 'text', 'the opposite corner');
        assert.equal(dispatcher.pointerMove(150 + rect.width + 1, 160, 0), 'default');
        assert.equal(dispatcher.pointerMove(160, 150 + rect.height + 1, 0), 'default');
    });

    it('mouseCursor: the text bar when read-only too; the arrow over the scroll bar', () => {
        t.readonly = true;
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj';
        dispatcher.frame();
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
        const bar = t.scrollbarRectangle();
        // Field t starts at (130, 130) in the page.
        assert.equal(dispatcher.pointerMove(130 + bar.x + 1, 130 + bar.y + 40, 0), 'default');
        assert.equal(t.mouseCursor(), 'default');
        t.customTheme().text.margin.right = 0;
        dispatcher.frame();
        const wide = t.scrollbarRectangle();
        assert.equal(wide.x + 1 - t.border.left - t.margin.left < t.rectangleText().width, true, 'the bar is inside the text rectangle');
        assert.equal(dispatcher.pointerMove(130 + wide.x + 1, 130 + wide.y + 40, 0), 'default', 'even when the bar covers the text rectangle');
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
    });

    it('mouseCursor: a field without a window throws nothing', () => {
        assert.equal(new FactoryText().create(0, 0, 200, 100).mouseCursor(), 'default');
    });
});
