/**
 * The rich text of Control (folder Controls/RichText): the document, the layout, then the control
 * driven by the Dispatcher.
 *
 * The fake canvas measures half a pixel per font point and per character: 8 px per character at size 16.
 * The scene (page coordinates):
 *   - window A at (100, 100), 400 × 300, border 10;
 *   - field r: page from (130, 130) to (330, 270); its text starts at (150, 150),
 *     160 px wide (20 characters at size 16) and 100 px high (5 lines of 19 px).
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { ControlText, ClipboardText, FactoryText } from '../Controls/controltext.js';
import { FactoryRichText, RichDocument, RichLayout, CharStyle, ParagraphStyle, OBJECT } from '../Controls/RichText/factoryrichtext.js';

// A fake 2D context: every method exists and does nothing; the drawn texts and images are recorded.
let drawn = [];
// The filled rectangles, the frames and the lines drawn, apart: { rect | frame | line, color, alpha }.
let shapes = [];
let pen = null;
const context = new Proxy({
    font: '', globalAlpha: 1,
    fillRect(x, y, width, height){ shapes.push({ rect: [x, y, width, height], color: this.fillStyle, alpha: this.globalAlpha }); },
    strokeRect(x, y, width, height){ shapes.push({ frame: [x, y, width, height], color: this.strokeStyle }); },
    moveTo(x, y){ pen = [x, y]; },
    lineTo(x, y){ shapes.push({ line: [...pen, x, y], color: this.strokeStyle, width: this.lineWidth }); },
    measureText(text){ return { width: text.length * parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)[1]) / 2 }; },
    fillText(text, x, y){ drawn.push({ text, x, y, font: this.font, color: this.fillStyle }); },
    drawImage(image, x, y, width, height){ drawn.push({ image: image.src, x, y, width, height }); }
}, { get: (target, key) => key in target ? target[key] : () => undefined, set: (target, key, value) => { target[key] = value; return true; } });
globalThis.document = {
    body: { appendChild(){}, style: {} },
    createElement(){ return { style: {}, width: 0, height: 0, getContext(){ return context; } }; }
};
// A fake image: loaded as soon as its address does not contain "missing".
globalThis.Image = class { #src = ''; get src(){ return this.#src; } set src(value){ this.#src = value; }
    get complete(){ return true; } get naturalWidth(){ return this.#src.includes('missing') ? 0 : 10; } };

const BASE = { family: 'Arial', size: 16, color: '#000' };
const measure = (text, font) => text.length * font.size / 2;
const bold = style => style.with({ bold: true });

let A, r, dispatcher;
const realNow = Date.now;
let clock = null;
function scene(){
    Core.reset();
    clock = null;
    drawn = [];
    Date.now = () => clock === null ? realNow() : clock;
    ControlText.clipboard = new ClipboardText();
    A = new FactoryForm().create(100, 100, 400, 300);
    r = new FactoryRichText().create(20, 20, 200, 140);
    r.id = 'r';
    A.add(r);
    dispatcher = new Dispatcher();
    Core.focus = r;
}
const it = (name, fn) => nodeIt(name, () => { scene(); try{ fn(); } finally { Date.now = realNow; } });

function press(key, ...mods){
    dispatcher.keyDown({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });
    dispatcher.keyUp({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false });
}
function type(text){ for(const character of text) press(character === '\n' ? 'Enter' : character); }
/** The runs of the document, in plain form: [['abc', {bold:true}], ...]. */
function runs(document){
    let position = 0;
    return document.runs.map(run => { const text = document.text.slice(position, position + run.length); position += run.length; return [text, run.style.toJSON()]; });
}
const selected = control => [control.selectionStart, control.selectionEnd];

describe('Rich text: the styles', () => {
    it('two equal styles are the same object', () => {
        assert.equal(CharStyle.get({ bold: true, color: '#f00' }), CharStyle.get({ color: '#f00', bold: true, italic: false }));
        assert.equal(CharStyle.default.with({ bold: true }).with({ bold: false }), CharStyle.default);
        assert.notEqual(CharStyle.get({ bold: true }), CharStyle.default);
        assert.equal(ParagraphStyle.get({ align: 'left' }), ParagraphStyle.default);
        assert.deepEqual(CharStyle.get({ bold: true, size: 20 }).toJSON(), { bold: true, size: 20 });
    });

    it('an invalid value is refused', () => {
        assert.throws(() => CharStyle.get({ bold: 'oui' }), TypeError);
        assert.throws(() => CharStyle.get({ size: 0 }), TypeError);
        assert.throws(() => CharStyle.get({ color: '' }), TypeError);
        assert.throws(() => ParagraphStyle.get({ align: 'justify' }), TypeError);
        assert.throws(() => ParagraphStyle.get({ heading: 4 }), TypeError);
        assert.throws(() => ParagraphStyle.get({ indent: -1 }), TypeError);
    });
});

describe('Rich text: the document', () => {
    const make = text => { const document = new RichDocument(); document.replace(0, 0, text); return document; };

    it('empty, it has one paragraph and no run', () => {
        const document = new RichDocument();
        assert.deepEqual([document.text, document.runs.length, document.paragraphCount], ['', 0, 1]);
        assert.equal(document.styleAt(0), CharStyle.default);
    });

    it('the runs always cover the whole text, and neighbours with the same style are merged', () => {
        const document = make('abcdef');
        document.setCharStyle(2, 4, bold);
        assert.deepEqual(runs(document), [['ab', {}], ['cd', { bold: true }], ['ef', {}]]);
        document.setCharStyle(0, 6, bold);
        assert.deepEqual(runs(document), [['abcdef', { bold: true }]]);
        document.replace(3, 3, 'XY', CharStyle.default);
        assert.deepEqual(runs(document), [['abc', { bold: true }], ['XY', {}], ['def', { bold: true }]]);
        document.replace(2, 6, '');
        assert.deepEqual(runs(document), [['abef', { bold: true }]]);
        assert.equal(document.runs.reduce((sum, run) => sum + run.length, 0), document.length);
    });

    it('one paragraph more than there are line breaks; each paragraph has its start and its end', () => {
        const document = make('ab\n\ncde');
        assert.equal(document.paragraphCount, 3);
        assert.deepEqual([0, 1, 2].map(i => [document.paragraphStart(i), document.paragraphEnd(i)]), [[0, 2], [3, 3], [4, 7]]);
        assert.deepEqual([0, 2, 3, 4, 7].map(p => document.paragraphAt(p)), [0, 0, 1, 2, 2]);
    });

    it('splitting a paragraph keeps its style on both sides; merging keeps that of the last one', () => {
        const document = make('titre');
        document.setParagraphStyle(0, 0, style => style.with({ heading: 1 }));
        document.replace(2, 2, '\n');
        assert.deepEqual(document.paragraphs.map(p => p.heading), [1, 1]);
        document.setParagraphStyle(1, 1, style => style.with({ heading: 0, align: 'center' }));
        document.replace(2, 3, '');
        assert.equal(document.paragraphCount, 1);
        assert.deepEqual(document.paragraphs[0].toJSON(), { align: 'center' });
    });

    it('styleAt: the style of the character before; at the start of a paragraph, that of the one after', () => {
        const document = make('ab\ncd');
        document.setCharStyle(0, 2, bold);
        assert.equal(document.styleAt(1).bold, true);
        assert.equal(document.styleAt(2).bold, true);
        assert.equal(document.styleAt(3).bold, false, 'start of the second paragraph');
        assert.equal(document.styleAt(0).bold, true);
    });

    it('an image counts as one character, and a typed "object" character is removed', () => {
        const document = make('ab');
        document.insertImage(1, 'a.png', 40, 30);
        assert.equal(document.text, 'a' + OBJECT + 'b');
        assert.deepEqual(document.imageAt(1), { url: 'a.png', width: 40, height: 30 });
        assert.equal(document.imageAt(0), null);
        document.replace(0, 0, 'x' + OBJECT + 'y');
        assert.equal(document.text, 'xya' + OBJECT + 'b');
        assert.throws(() => document.insertImage(0, '', 10, 10), TypeError);
        assert.throws(() => document.insertImage(0, 'a.png', 0, 10), TypeError);
        document.setCharStyle(0, 5, bold);
        assert.equal(document.imageAt(3).url, 'a.png', 'changing the style does not lose the image');
    });

    it('slice then splice gives the same document; an inconsistent fragment is refused', () => {
        const document = make('un\ndeux\ntrois');
        document.setCharStyle(1, 6, bold);
        document.setParagraphStyle(1, 1, style => style.with({ list: 'bullet' }));
        document.insertImage(4, 'a.png', 10, 10);
        const before = JSON.stringify(document.toJSON());
        const fragment = document.slice(1, 9);
        assert.equal(fragment.text.length, 8);
        assert.equal(fragment.paragraphs.length, 2);
        document.splice(1, 9, document.fragment(''));
        document.splice(1, 1, fragment);
        assert.equal(JSON.stringify(document.toJSON()), before);
        assert.throws(() => document.splice(0, 0, { text: 'a\nb', runs: [{ length: 3, style: CharStyle.default, image: null }], paragraphs: [] }), TypeError);
        assert.throws(() => document.splice(0, 0, { text: 'ab', runs: [{ length: 1, style: CharStyle.default, image: null }], paragraphs: [] }), TypeError);
        assert.throws(() => document.splice(0, 0, { text: OBJECT, runs: [{ length: 1, style: CharStyle.default, image: null }], paragraphs: [] }), TypeError);
        assert.equal(JSON.stringify(document.toJSON()), before, 'a refused fragment changes nothing');
    });

    it('a kept state is found again as it was after other changes', () => {
        const document = make('abc\ndef');
        document.setCharStyle(0, 3, bold);
        const state = document.snapshot();
        const before = JSON.stringify(document.toJSON());
        document.replace(0, 7, 'tout autre\nchose\nencore');
        document.setCharStyle(0, 5, style => style.with({ italic: true }));
        document.restore(state);
        assert.equal(JSON.stringify(document.toJSON()), before);
        assert.equal(document.paragraphAt(5), 1);
    });

    it('toJSON then fromJSON gives the same document; an invalid JSON leaves everything as before', () => {
        const document = make('un\ndeux');
        document.setCharStyle(1, 4, style => style.with({ bold: true, color: '#f00', size: 20 }));
        document.setParagraphStyle(1, 1, style => style.with({ align: 'right', indent: 2 }));
        document.insertImage(2, 'a.png', 12, 34);
        const json = JSON.parse(JSON.stringify(document.toJSON()));
        const copy = new RichDocument();
        copy.fromJSON(json);
        assert.deepEqual(copy.toJSON(), document.toJSON());
        assert.equal(copy.runs[1].style, document.runs[1].style, 'the styles are shared');
        for(const bad of [null, { ...json, version: 2 }, { ...json, text: 'trop court' }, { ...json, paragraphs: [{}] },
            { ...json, runs: [{ length: 8 }] }, { ...json, runs: [{ length: 0 }] }, { ...json, paragraphs: [{}, { align: 'x' }] }])
            assert.throws(() => copy.fromJSON(bad), TypeError);
        assert.deepEqual(copy.toJSON(), document.toJSON());
    });
});

describe('Rich text: the layout', () => {
    function build(document, width = 160){
        const layout = new RichLayout(measure);
        layout.build(document, width, BASE, 1.2);
        return layout;
    }
    const make = text => { const document = new RichDocument(); document.replace(0, 0, text); return document; };
    const texts = layout => layout.lines.map(line => line.segments.map(segment => segment.text).join('|'));

    it('wraps at spaces, and each character stays in a line', () => {
        const document = make('aaaa bbbb cccc dddd eeee ffff\n\nfin');
        const layout = build(document);
        assert.deepEqual(texts(layout), ['aaaa bbbb cccc dddd ', 'eeee ffff', '', 'fin']);
        const lines = layout.lines;
        for(let i = 1; i < lines.length; i++) assert.ok(lines[i].start === lines[i - 1].end || lines[i].start === lines[i - 1].end + 1);
        assert.equal(lines[lines.length - 1].end, document.length);
        assert.deepEqual(lines.map(line => line.top), [0, 19, 38, 57]);
        assert.equal(layout.height, 76);
    });

    it('a word written in several styles is not cut between two styles', () => {
        const document = make('aaaa bbbb cccc ddddeeee');
        document.setCharStyle(19, 23, style => style.with({ italic: true }));
        assert.deepEqual(texts(build(document)), ['aaaa bbbb cccc ', 'dddd|eeee']);
    });

    it('a word wider than the line is cut at the character', () => {
        assert.deepEqual(texts(build(make('a 0123456789012345678901234'))), ['a ', '01234567890123456789', '01234']);
    });

    it('a larger font gives a higher line, and a shared baseline', () => {
        const document = make('petit GRAND petit\nnormal');
        document.setCharStyle(6, 11, style => style.with({ size: 32 }));
        const layout = build(document, 400);
        const [first, second] = layout.lines;
        assert.equal(first.height, 38);
        assert.equal(first.ascent, 30);
        assert.equal(second.top, 38);
        assert.equal(second.height, 19);
        assert.deepEqual(first.segments.map(segment => [segment.x, segment.width]), [[0, 48], [48, 80], [128, 48]]);
    });

    it('a heading is larger and bold; the alignments place the line', () => {
        const document = make('Titre\ncentre\ndroite');
        document.setParagraphStyle(0, 0, style => style.with({ heading: 1 }));
        document.setParagraphStyle(1, 1, style => style.with({ align: 'center' }));
        document.setParagraphStyle(2, 2, style => style.with({ align: 'right' }));
        const layout = build(document);
        const [title, center, right] = layout.lines;
        assert.deepEqual([title.segments[0].font.size, title.segments[0].font.style, title.x], [32, 'bold', 0]);
        assert.equal(center.x, (160 - 48) / 2);
        assert.equal(right.x, 160 - 48);
    });

    it('the lists: bullet, numbers that follow each other by level and restart, indent of the text', () => {
        const document = make('a\nb\nb1\nb2\nc\nhors\nd\npuce');
        const number = style => style.with({ list: 'number' });
        document.setParagraphStyle(0, 4, number);
        document.setParagraphStyle(2, 3, style => style.with({ indent: 1 }));
        document.setParagraphStyle(6, 6, number);
        document.setParagraphStyle(7, 7, style => style.with({ list: 'bullet' }));
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => line.marker), ['1.', '2.', '1.', '2.', '3.', null, '1.', '•']);
        assert.deepEqual(layout.lines.map(line => line.x), [24, 24, 48, 48, 24, 0, 24, 24]);
    });

    it('the bullet is only on the first line of a wrapped item, and all its lines are indented', () => {
        const document = make('aaaa bbbb cccc dddd eeee');
        document.setParagraphStyle(0, 0, style => style.with({ list: 'bullet' }));
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => [line.marker, line.x, line.first]), [['•', 24, true], [null, 24, false]]);
        assert.deepEqual(texts(layout), ['aaaa bbbb cccc ', 'dddd eeee']);
    });

    it('an image rests on the baseline, makes the line grow, and is reduced if it is too wide', () => {
        const document = make('ab');
        document.insertImage(1, 'a.png', 40, 50);
        let layout = build(document);
        const line = layout.lines[0];
        assert.deepEqual(line.segments.map(segment => [segment.x, segment.width, segment.height]), [[0, 8, 19], [8, 40, 50], [48, 8, 19]]);
        assert.deepEqual([line.ascent, line.height], [50, 54]);
        document.insertImage(0, 'large.png', 400, 100);
        layout = build(document);
        assert.deepEqual([layout.lines[0].segments[0].width, layout.lines[0].segments[0].height], [160, 40]);
    });

    it('an empty paragraph has the height of the font that would be typed in it', () => {
        const document = make('a\n\nb');
        document.setCharStyle(1, 3, style => style.with({ size: 32 }));
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => line.height), [19, 38, 19]);
    });

    it('the position under a point, and the point of a position, match', () => {
        const document = make('petit GRAND\nab');
        document.setCharStyle(6, 11, style => style.with({ size: 32 }));
        document.insertImage(13, 'a.png', 40, 30);
        const layout = build(document, 400);
        for(let position = 0; position <= document.length; position++){
            const caret = layout.caret(position);
            assert.equal(layout.hit(caret.x + 0.1, caret.top + 1).position, position, `position ${position}`);
        }
        assert.equal(layout.hit(48 + 16 * 2 + 9, 5).position, 9, 'beyond the middle of a large character: the next boundary');
        assert.equal(layout.hit(8 + 10, 45).position, 13, 'left half of the image');
        assert.equal(layout.hit(8 + 30, 45).position, 14, 'right half of the image');
        assert.equal(layout.hit(9999, 9999).position, document.length);
        assert.equal(layout.hit(-5, -5).position, 0);
    });

    it('between two wrapped lines, the same position is the end of one or the start of the other', () => {
        const layout = build(make('aaaa bbbb cccc dddd eeee'));
        assert.equal(layout.lineOf(20), 1);
        assert.equal(layout.lineOf(20, true), 0);
        assert.deepEqual(layout.positionInLine(0, 999), { position: 20, rowEnd: true });
        assert.equal(layout.caret(20, true).x, 160);
        assert.equal(layout.caret(20).x, 0);
    });

    it('changing the default font or the line spacing computes the fonts and the heights again', () => {
        const layout = new RichLayout(measure);
        const document = make('ab');
        layout.build(document, 160, BASE, 1.2);
        assert.deepEqual([layout.lines[0].segments[0].font.size, layout.lines[0].height], [16, 19]);
        layout.build(document, 160, { ...BASE, size: 20 }, 1.2);
        assert.deepEqual([layout.lines[0].segments[0].font.size, layout.lines[0].height], [20, 24]);
        layout.build(document, 160, BASE, 2);
        assert.deepEqual([layout.lines[0].segments[0].font.size, layout.lines[0].height], [16, 32]);
    });

    it('italic and bold are found in the font of the segment', () => {
        const document = make('abc');
        document.setCharStyle(0, 2, style => style.with({ italic: true }));
        document.setCharStyle(1, 2, bold);
        assert.deepEqual(build(document).lines[0].segments.map(segment => segment.font.style), ['italic', 'italic bold', 'normal']);
    });

    it('an emoji is never cut in two, neither by a click, nor by the wrapping', () => {
        const document = make('😀😀😀😀');
        const layout = build(document);
        assert.deepEqual([1, 20, 27, 63].map(x => layout.hit(x, 5).position), [0, 2, 4, 8]);
        for(let x = 0; x <= 64; x++) assert.equal(layout.hit(x, 5).position % 2, 0, `x = ${x}`);
        assert.deepEqual(texts(build(document, 40)), ['😀😀', '😀😀']);
        assert.deepEqual(texts(build(make('a😀😀'), 24)), ['a😀', '😀']);
    });

    it('a click on the left or on the right of a centred line aims at its start or its end', () => {
        const document = make('abc');
        document.setParagraphStyle(0, 0, style => style.with({ align: 'center' }));
        const layout = build(document);
        assert.deepEqual([layout.hit(10, 5).position, layout.hit(150, 5).position, layout.hit(68 + 9, 5).position], [0, 3, 1]);
    });

    it('the spaces at the end of a line do not count when aligning right', () => {
        const document = make('aaaa bbbb cccc dddd eeee');
        document.setParagraphStyle(0, 0, style => style.with({ align: 'right' }));
        assert.deepEqual(build(document).lines.map(line => line.x), [8, 128]);
    });

    it('an image that no longer fits on the line goes to the next', () => {
        const document = make('aaaa bbbb ');
        document.insertImage(10, 'a.png', 100, 20);
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => line.segments.map(segment => segment.image === null ? segment.text : 'image')), [['aaaa bbbb '], ['image']]);
    });

    it('a line exactly full does not wrap; one more character, and it does', () => {
        assert.deepEqual(texts(build(make('a'.repeat(20)))), ['a'.repeat(20)]);
        assert.deepEqual(texts(build(make('aaaa bbbb cccc ddddd'))), ['aaaa bbbb cccc ddddd']);
        assert.deepEqual(texts(build(make('a'.repeat(21)))), ['a'.repeat(20), 'a']);
        assert.deepEqual(texts(build(make('aaaa bbbb cccc dddddd'))), ['aaaa bbbb cccc ', 'dddddd']);
    });

    it('the line at a given height: the top of a line belongs to it', () => {
        const layout = build(make('a\nb'));
        assert.deepEqual([-5, 0, 18.9, 19, 999].map(y => layout.lineAtY(y)), [0, 0, 0, 1, 1]);
    });

    it('a text already measured is not measured again', () => {
        let count = 0;
        const layout = new RichLayout((text, font) => { count++; return measure(text, font); });
        const document = make('aaaa bbbb cccc dddd eeee ffff');
        layout.build(document, 160, BASE, 1.2);
        const first = count;
        layout.build(document, 160, BASE, 1.2);
        assert.ok(first > 0);
        assert.equal(count, first);
    });
});

describe('Rich text: typing and formatting the characters', () => {
    it('typing, the caret bounded on the left, Enter then Tab: like the text field', () => {
        press('ArrowLeft'); press('ArrowLeft'); press('ArrowLeft');
        type('abc\n'); press('Tab'); type('d');
        assert.equal(r.text, 'abc\n    d');
        assert.equal(r.position, 9);
        dispatcher.frame();
    });

    it('Ctrl+B without a selection sets the style of the next keystroke, until the next Ctrl+B', () => {
        type('a'); press('b', 'ctrl');
        assert.equal(r.currentStyle().bold, true);
        type('bc'); press('b', 'ctrl'); type('d');
        assert.deepEqual(runs(r.document), [['a', {}], ['bc', { bold: true }], ['d', {}]]);
    });

    it('the style set for typing is forgotten if the caret is moved', () => {
        type('ab'); press('b', 'ctrl'); press('ArrowLeft'); type('c');
        assert.deepEqual(runs(r.document), [['acb', {}]]);
    });

    it('typing continues the style of the character before', () => {
        type('ab'); r.select(0, 2); press('i', 'ctrl'); press('End'); type('c');
        assert.deepEqual(runs(r.document), [['abc', { italic: true }]]);
    });

    it('Ctrl+B, Ctrl+I, Ctrl+U on a selection; asking for them again removes them', () => {
        type('abcdef'); r.select(1, 4);
        press('b', 'ctrl'); press('i', 'ctrl'); press('u', 'ctrl');
        assert.deepEqual(runs(r.document), [['a', {}], ['bcd', { bold: true, italic: true, underline: true }], ['ef', {}]]);
        assert.deepEqual(selected(r), [1, 4], 'the selection is kept');
        press('b', 'ctrl'); press('i', 'ctrl'); press('u', 'ctrl');
        assert.deepEqual(runs(r.document), [['abcdef', {}]]);
    });

    it('a partly bold selection becomes all bold, then not at all', () => {
        type('abcdef'); r.select(0, 3); r.toggleBold(); r.select(1, 5);
        r.toggleBold();
        assert.deepEqual(runs(r.document), [['abcde', { bold: true }], ['f', {}]]);
        r.toggleBold();
        assert.deepEqual(runs(r.document), [['a', { bold: true }], ['bcdef', {}]]);
    });

    it('colour, size, font and strike; null gives the value of the theme back', () => {
        type('abcd'); r.select(0, 2);
        r.setColor('#f00'); r.setSize(24); r.setFamily('Courier'); r.toggleStrike();
        assert.deepEqual(runs(r.document)[0], ['ab', { strike: true, color: '#f00', size: 24, family: 'Courier' }]);
        r.setColor(null); r.setSize(null); r.setFamily(null); r.toggleStrike();
        assert.deepEqual(runs(r.document), [['abcd', {}]]);
        assert.throws(() => r.setSize(-1), TypeError);
        assert.deepEqual(runs(r.document), [['abcd', {}]]);
    });

    it('Enter keeps the typing style for the next paragraph', () => {
        press('b', 'ctrl'); type('a\n\nb');
        assert.deepEqual(runs(r.document), [['a\n\nb', { bold: true }]]);
    });

    it('read-only: no typing, no formatting, no image; selecting and copying work', () => {
        r.setText('abc');
        r.readonly = true;
        r.select(0, 3);
        type('x'); press('b', 'ctrl'); press('Backspace'); press('Enter'); press('Tab'); press('x', 'ctrl'); press('z', 'ctrl');
        assert.equal(r.setAlign('center'), false);
        assert.equal(r.insertImage('a.png', 10, 10), false);
        assert.equal(r.setColor('#f00'), false);
        assert.deepEqual(r.toJSON(), { version: 1, text: 'abc', runs: [{ length: 3 }], paragraphs: [{}] });
        press('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'abc');
    });

    it('onChange is called at each change, not for a typing style nor a caret move', () => {
        let changes = 0;
        r.onChange = () => changes++;
        type('ab'); press('b', 'ctrl'); press('ArrowLeft');
        assert.equal(changes, 2);
        r.select(0, 2); press('b', 'ctrl'); r.setAlign('center'); r.undo();
        assert.equal(changes, 5);
    });
});

describe('Rich text: paragraphs, headings and lists', () => {
    it('alignment, heading, list and indent affect every paragraph of the selection', () => {
        type('un\ndeux\ntrois'); r.select(1, 5);
        r.setAlign('center'); r.setHeading(2); r.setList('bullet'); r.indent();
        assert.deepEqual(r.document.paragraphs.map(p => p.toJSON()), [
            { align: 'center', list: 'bullet', heading: 2, indent: 1 }, { align: 'center', list: 'bullet', heading: 2, indent: 1 }, {}]);
        assert.equal(r.setAlign('center'), false, 'already centred: nothing to do');
        r.setList('bullet'); r.outdent(); r.outdent();
        assert.deepEqual(r.document.paragraphs.map(p => [p.list, p.indent]), [['none', 0], ['none', 0], ['none', 0]]);
    });

    it('at the end of a heading, Enter starts a normal paragraph; in the middle, it splits it into two headings', () => {
        type('Titre'); r.setHeading(1); type('\nsuite');
        assert.deepEqual(r.document.paragraphs.map(p => p.heading), [1, 0]);
        r.select(2); type('\n');
        assert.deepEqual(r.document.paragraphs.map(p => p.heading), [1, 1, 0]);
    });

    it('in a list: Enter continues the list, Enter on an empty item leaves it', () => {
        r.setList('number'); type('un\ndeux\n');
        assert.deepEqual(r.document.paragraphs.map(p => p.list), ['number', 'number', 'number']);
        type('\n');
        assert.equal(r.text, 'un\ndeux\n');
        assert.deepEqual(r.document.paragraphs.map(p => p.list), ['number', 'number', 'none']);
    });

    it('in a list: Tab and Shift+Tab change the indent, without inserting spaces', () => {
        r.setList('bullet'); type('a');
        press('Tab'); press('Tab');
        assert.equal(r.currentParagraphStyle().indent, 2);
        press('Tab', 'shift');
        assert.equal(r.currentParagraphStyle().indent, 1);
        assert.equal(r.text, 'a');
    });

    it('Backspace at the start of an item removes the list, then the indent, then joins the paragraph before', () => {
        type('a\nb'); r.setList('bullet'); r.indent(); press('Home');
        press('Backspace');
        assert.deepEqual([r.currentParagraphStyle().list, r.currentParagraphStyle().indent, r.text], ['none', 1, 'a\nb']);
        press('Backspace');
        assert.deepEqual([r.currentParagraphStyle().indent, r.text], [0, 'a\nb']);
        press('Backspace');
        assert.equal(r.text, 'ab');
    });
});

describe('Rich text: images', () => {
    it('an image is inserted in place of the selection, crossed and erased like a character', () => {
        type('abcd'); r.select(1, 3);
        r.insertImage('a.png', 40, 30);
        assert.equal(r.text, 'a' + OBJECT + 'd');
        assert.equal(r.position, 2);
        press('ArrowLeft');
        assert.equal(r.position, 1);
        press('Delete');
        assert.equal(r.text, 'ad');
        assert.throws(() => r.insertImage('a.png', 0, 30), TypeError);
        assert.equal(r.text, 'ad');
    });

    it('the drawing places the image on the baseline; a missing image throws nothing', () => {
        type('ab'); r.select(1);
        r.insertImage('a.png', 40, 30); r.insertImage('missing.png', 20, 20);
        drawn = [];
        dispatcher.frame();
        // The text starts at (50, 50) in the window; the line rises 30 px above the baseline.
        assert.deepEqual(drawn.filter(d => d.image !== undefined), [{ image: 'a.png', x: 58, y: 50, width: 40, height: 30 }]);
        assert.deepEqual(drawn.filter(d => d.text !== undefined).map(d => [d.text, d.x, d.y]), [['a', 50, 80], ['b', 118, 80]]);
    });
});

describe('Rich text: the drawing of the text', () => {
    it('each run is drawn in its font and colour; the bold of the theme is ignored', () => {
        type('ab '); press('b', 'ctrl'); type('cd'); r.select(3, 5); r.setColor('#f00'); r.setSize(32);
        drawn = [];
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => [d.text, d.font, d.color, d.x]), [
            ['ab ', 'normal 16px Arial', '#000', 50],
            ['cd', 'bold 32px Arial', '#f00', 74]]);
        assert.equal(drawn[0].y, drawn[1].y, 'a single baseline');
    });

    it('the grey text of an empty document; it disappears at the first keystroke', () => {
        r.placeholder = 'Write here';
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => [d.text, d.color]), [['Write here', '#888888']]);
        type('a'); drawn = [];
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text), ['a']);
    });

    it('only the visible lines are drawn, and the list shows its numbers', () => {
        r.setList('number'); type('a\nb\nc\nd\ne\nf\ng\nh');
        r.scroll = 0;
        drawn = [];
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text).filter(text => !/\./.test(text)), ['a', 'b', 'c', 'd', 'e', 'f']);
        assert.deepEqual(drawn.map(d => d.text).filter(text => /\./.test(text)), ['1.', '2.', '3.', '4.', '5.', '6.']);
    });
});

describe('Rich text: undo, redo, clipboard', () => {
    it('keystrokes close together are undone together; a style change is undone apart', () => {
        type('abc'); r.select(0, 3); press('b', 'ctrl');
        press('z', 'ctrl');
        assert.deepEqual(runs(r.document), [['abc', {}]]);
        assert.deepEqual(selected(r), [0, 3], 'undoing restores the selection');
        press('z', 'ctrl');
        assert.equal(r.text, '');
        press('y', 'ctrl'); press('Z', 'ctrl', 'shift');
        assert.deepEqual(runs(r.document), [['abc', { bold: true }]]);
        assert.equal(r.canRedo(), false);
    });

    it('a pause starts a new group; a keystroke empties what could be redone', () => {
        clock = 1000; type('ab');
        clock = 5000; type('cd');
        r.undo();
        assert.equal(r.text, 'ab');
        type('X');
        assert.equal(r.canRedo(), false);
        r.undo(); r.undo();
        assert.equal(r.text, '');
        assert.equal(r.undo(), false);
    });

    it('undoing restores the paragraphs and the images too', () => {
        type('a\nb'); r.setList('bullet'); r.insertImage('a.png', 10, 10);
        const full = JSON.stringify(r.toJSON());
        r.undo(); r.undo();
        assert.deepEqual(r.toJSON(), { version: 1, text: 'a\nb', runs: [{ length: 3 }], paragraphs: [{}, {}] });
        r.redo(); r.redo();
        assert.equal(JSON.stringify(r.toJSON()), full);
    });

    it('copying then pasting into a rich text field keeps the formatting, the paragraphs and the images', () => {
        type('un\ndeux'); r.select(0, 2); r.toggleBold(); r.select(4); r.insertImage('a.png', 10, 10);
        r.setList('bullet');
        r.select(1, 6);
        press('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'n\nd e', 'the plain text, the image counting as a space');
        const other = new FactoryRichText().create(20, 170, 200, 100);
        A.add(other);
        Core.focus = other;
        type('['); press('v', 'ctrl'); type(']');
        assert.equal(other.text, '[n\nd' + OBJECT + 'e]');
        assert.deepEqual(runs(other.document).map(run => [run[0].length, run[1]]), [[1, {}], [1, { bold: true }], [2, {}], [1, {}], [2, {}]], 'the image is a run of its own');
        assert.equal(other.document.imageAt(4).url, 'a.png');
    });

    it('a text coming from elsewhere is pasted in the current style; cutting removes the selection', () => {
        ControlText.clipboard.write('du dehors\r\nligne');
        press('b', 'ctrl'); press('v', 'ctrl');
        assert.deepEqual(runs(r.document), [['du dehors\nligne', { bold: true }]]);
        r.select(0, 3); press('x', 'ctrl');
        assert.equal(r.text, 'dehors\nligne');
        assert.equal(ControlText.clipboard.read(), 'du ');
        r.paste('');
        assert.equal(r.text, 'dehors\nligne');
    });

    it('the clipboard is shared with the plain text fields', () => {
        const plain = new FactoryText().create(20, 170, 200, 100);
        A.add(plain);
        type('gras'); r.select(0, 4); r.toggleBold(); press('c', 'ctrl');
        Core.focus = plain;
        press('v', 'ctrl');
        assert.equal(plain.text, 'gras');
    });
});

describe('Rich text: saving and reading back', () => {
    it('toJSON then fromJSON gives the same document, empties the history and puts the caret at the start', () => {
        type('Titre\ntexte'); r.select(0, 5); r.setHeading(1); r.toggleBold(); r.select(8); r.insertImage('a.png', 10, 10);
        const json = JSON.parse(JSON.stringify(r.toJSON()));
        const other = new FactoryRichText().create(20, 170, 200, 100);
        A.add(other);
        other.insertAtCursor('ancien');
        other.fromJSON(json);
        assert.deepEqual(other.toJSON(), r.toJSON());
        assert.deepEqual([other.position, other.canUndo()], [0, false]);
        assert.throws(() => other.fromJSON({ version: 1, text: 'a', runs: [], paragraphs: [{}] }), TypeError);
        assert.deepEqual(other.toJSON(), r.toJSON());
    });

    it('setText replaces everything with plain text, and can be undone', () => {
        type('gras'); r.select(0, 4); r.toggleBold(); r.setList('bullet');
        r.setText('simple\ntexte');
        assert.deepEqual(r.toJSON(), { version: 1, text: 'simple\ntexte', runs: [{ length: 12 }], paragraphs: [{}, {}] });
        r.undo();
        assert.equal(r.text, 'gras');
        assert.equal(r.currentParagraphStyle().list, 'bullet');
    });
});

describe('Rich text: caret moves and mouse', () => {
    // The page under a point of the text rectangle.
    const at = (x, y) => [150 + x, 150 + y];
    function down(x, y){ dispatcher.pointerMove(...at(x, y), 0); dispatcher.pointerDown('left'); }
    function up(){ dispatcher.pointerUp('left'); }
    function click(x, y){ down(x, y); up(); }

    it('Up and Down cross lines of different heights, keeping the column', () => {
        type('abcdef\nGRAND\nabcdef'); r.select(7, 12); r.setSize(32); r.select(5);
        press('ArrowDown');
        assert.equal(r.position, 9, 'x = 40: between the 2nd and the 3rd large character');
        press('ArrowDown');
        assert.equal(r.position, 18);
        press('ArrowUp'); press('ArrowUp');
        assert.equal(r.position, 5);
    });

    it('Home, End, Ctrl+arrows, Shift to select, Ctrl+A without scrolling', () => {
        type('un deux\ntrois');
        press('Home');
        assert.equal(r.position, 8);
        press('Home', 'ctrl'); press('ArrowRight', 'ctrl');
        assert.equal(r.position, 3);
        press('End', 'shift');
        assert.deepEqual(selected(r), [3, 7]);
        press('ArrowLeft');
        assert.deepEqual([r.position, r.hasSelection()], [3, false]);
        r.setText('a\nb\nc\nd\ne\nf\ng\nh'); r.scroll = 0; press('a', 'ctrl');
        assert.deepEqual([...selected(r), r.scroll], [0, 15, 0]);
    });

    it('End stays on the wrapped line', () => {
        r.setText('aaaa bbbb cccc dddd eeee'); r.select(0);
        press('End');
        assert.deepEqual([r.position, r.caret().line], [20, 0]);
        press('ArrowDown'); press('Home');
        assert.deepEqual([r.position, r.caret().line], [20, 1]);
    });

    it('a click aims at the right line and the right character, even below a high line', () => {
        r.setText('GRAND\nabcdef'); r.select(0, 5); r.setSize(32);
        Core.focus = null;
        click(16 * 2 + 3, 10);
        assert.deepEqual([r.position, Core.focus], [2, r]);
        click(8 * 3 + 1, 38 + 5);
        assert.equal(r.position, 9);
        click(8 * 3 + 6, 38 + 5);
        assert.equal(r.position, 10);
        click(150, 90);
        assert.equal(r.position, 12, 'below the last line, on the right');
    });

    it('dragging selects; double click: the word; triple click: the paragraph; an image is selected alone', () => {
        r.setText('un deux trois\nfin');
        down(8 * 3, 5);
        dispatcher.pointerMove(...at(8 * 7, 5), 1);
        assert.deepEqual(selected(r), [3, 7]);
        dispatcher.pointerMove(...at(8, 25), 1);
        assert.deepEqual(selected(r), [3, 15]);
        up();
        clock = 1000; click(8 * 4, 5);
        clock += 100; click(8 * 4, 5);
        assert.equal(r.getSelectedText(), 'deux');
        clock += 100; click(8 * 4, 5);
        assert.equal(r.getSelectedText(), 'un deux trois');
        r.setText('ab'); r.select(1); r.insertImage('a.png', 40, 30);
        clock += 5000; click(8 + 20, 10);
        clock += 100; click(8 + 20, 10);
        assert.deepEqual(selected(r), [1, 2]);
    });

    it('the drag continues outside the field, at each frame, and the field scrolls', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 0;
        clock = 1000;
        down(0, 5);
        dispatcher.pointerMove(150, 900, 1);
        for(let i = 0; i < 3; i++){ clock += 60; dispatcher.frame(); }
        assert.equal(r.scroll, 60);
        assert.equal(r.anchor, 0);
        assert.ok(r.position > 10);
        up(); dispatcher.frame();
        const position = r.position;
        clock += 60; dispatcher.frame();
        assert.deepEqual([r.scroll, r.position], [60, position], 'released: nothing moves any more');
    });

    it('the wheel scrolls in pixels, and lets the page scroll at the end or with nothing to scroll', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 0;
        dispatcher.pointerMove(...at(10, 10), 0);
        assert.equal(dispatcher.wheel(0, -100), false);
        assert.equal(dispatcher.wheel(0, 50), true);
        assert.equal(r.scroll, 50);
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(r.scroll, 90, '10 lines of 19 px, 100 px visible');
        assert.equal(dispatcher.wheel(0, 100), false);
        r.setText('court');
        assert.equal(dispatcher.wheel(0, 100), false);
    });

    it('the scroll bar only exists if the document exceeds, and can be dragged', () => {
        r.setText('court'); dispatcher.frame();
        assert.equal(r.scrollbarRectangle(), null);
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 0; r.select(0); dispatcher.frame();
        const bar = r.scrollbarRectangle();
        dispatcher.pointerMove(315, 130 + bar.y + 2, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(315, 130 + bar.y + bar.height, 1);
        assert.equal(r.scroll, 90);
        dispatcher.pointerMove(315, 50, 1); dispatcher.frame();
        assert.equal(r.scroll, 0);
        up();
        assert.equal(r.hasSelection(), false);
    });

    it('double click then drag: the selection grows word by word, on both sides of the first word', () => {
        r.setText('un deux trois\nfin');
        clock = 1000; click(8 * 4, 5);
        clock += 100; down(8 * 4, 5);
        dispatcher.pointerMove(...at(8 * 10, 5), 1);
        assert.deepEqual([r.anchor, r.position], [3, 13]);
        dispatcher.pointerMove(...at(8, 5), 1);
        assert.deepEqual([r.anchor, r.position], [7, 0]);
        up();
    });

    it('triple click then drag: the selection grows paragraph by paragraph', () => {
        r.setText('un deux trois\nfin');
        clock = 1000; click(8 * 4, 5);
        clock += 100; click(8 * 4, 5);
        clock += 100; down(8 * 4, 5);
        dispatcher.pointerMove(...at(8, 25), 1);
        assert.deepEqual([r.anchor, r.position], [0, 17]);
        up();
    });

    it('scrolling by dragging outside the field goes at its own pace, not at each frame', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 0;
        clock = 1000;
        down(0, 5);
        dispatcher.pointerMove(150, 900, 1);
        clock += 60; dispatcher.frame();
        const scroll = r.scroll;
        dispatcher.frame(); dispatcher.frame();
        assert.equal(r.scroll, scroll, 'three frames at the same instant: a single step');
        up();
    });

    it('after typing, Up and Down start from the new column', () => {
        r.setText('abcdef\nabcdef'); r.select(3);
        type('xx'); press('ArrowDown');
        assert.equal(r.position, 14);
    });

    it('the mouse cursor: the text bar over the text, the arrow over the border and the scroll bar', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj');
        dispatcher.pointerMove(...at(10, 10), 0);
        assert.equal(r.mouseCursor(), 'text');
        dispatcher.pointerMove(133, 133, 0);
        assert.equal(r.mouseCursor(), 'default');
        dispatcher.pointerMove(315, 200, 0);
        assert.equal(r.mouseCursor(), 'default');
    });

    it('acceptsKey: the keys the field uses, not those of the browser nor the clipboard', () => {
        const keys = (key, ...mods) => ({ key, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });
        for(const yes of [keys('a'), keys(' '), keys('Tab'), keys('Enter'), keys('Backspace'), keys('ArrowUp'), keys('PageDown'),
            keys('b', 'ctrl'), keys('U', 'ctrl', 'shift'), keys('a', 'ctrl'), keys('z', 'meta'), keys('ArrowLeft', 'ctrl'), keys('ArrowUp', 'ctrl'), keys('@', 'ctrl', 'alt'), keys('Escape')])
            assert.equal(r.acceptsKey(yes), true, JSON.stringify(yes));
        for(const no of [keys('F5'), keys('r', 'ctrl'), keys('t', 'ctrl'), keys('c', 'ctrl'), keys('x', 'ctrl'), keys('v', 'ctrl'),
            keys('Insert', 'shift'), keys('ArrowLeft', 'alt'), keys('Shift'), keys('Delete', 'shift'), keys('')])
            assert.equal(r.acceptsKey(no), false, JSON.stringify(no));
        // Read-only: only the moves, Escape and Ctrl+A are used; Tab and Space stay with the browser.
        r.readonly = true;
        for(const yes of [keys('ArrowUp'), keys('End', 'ctrl'), keys('Escape'), keys('a', 'ctrl')])
            assert.equal(r.acceptsKey(yes), true, JSON.stringify(yes));
        for(const no of [keys('a'), keys(' '), keys('Tab'), keys('Enter'), keys('Backspace'), keys('Delete'), keys('b', 'ctrl'), keys('z', 'ctrl')])
            assert.equal(r.acceptsKey(no), false, JSON.stringify(no));
    });

    it('the field without a window keeps its document and throws nothing', () => {
        const alone = new FactoryRichText().create(0, 0, 200, 100);
        alone.insertAtCursor('abc\ndef'); alone.toggleBold(); alone.moveLine(-1); alone.select(0, 3); alone.toggleItalic();
        assert.deepEqual(runs(alone.document), [['abc', { italic: true }], ['\ndef', {}]]);
        assert.equal(alone.mouseCursor(), 'default');
    });
});

describe('Rich text: scrolling, history and edge cases of the field', () => {
    it('the field scrolls to keep the caret visible, downwards as upwards', () => {
        type('a\nb\nc\nd\ne\nf\ng\nh');
        dispatcher.frame();
        assert.equal(r.scroll, 52, '8 lines of 19 px, 100 px visible');
        press('ArrowUp'); press('ArrowUp'); press('ArrowUp'); press('ArrowUp'); press('ArrowUp');
        assert.equal(r.scroll, 38, 'line c at the top');
        press('Home', 'ctrl');
        assert.equal(r.scroll, 0);
        r.scroll = 52; press('ArrowDown');
        assert.equal(r.scroll, 19, 'a move brings back to the caret: line b at the top');
    });

    it('the layout is not done again from one frame to the next if nothing changed', () => {
        type('abc');
        dispatcher.frame();
        const lines = r.layoutLines;
        dispatcher.frame();
        assert.equal(r.layoutLines, lines);
        type('d');
        assert.notEqual(r.layoutLines, lines);
    });

    it('an empty document without a grey text draws nothing', () => {
        dispatcher.frame();
        assert.deepEqual(drawn, []);
    });

    it('with a selection, the current style is that of its first character', () => {
        type('ab'); r.select(1, 2); r.toggleBold();
        assert.equal(r.currentStyle().bold, true);
        r.select(0, 2);
        assert.equal(r.currentStyle().bold, false);
    });

    it('Down on the last line goes to the end, Up on the first goes to the start', () => {
        type('abc\ndef'); r.select(5);
        press('ArrowDown');
        assert.equal(r.position, 7);
        r.select(1); press('ArrowUp');
        assert.equal(r.position, 0);
    });

    it('a move between two keystrokes separates them in the history', () => {
        clock = 1000;
        type('ab'); press('ArrowLeft'); press('ArrowRight'); type('c');
        r.undo();
        assert.equal(r.text, 'ab');
    });

    it('a text inserted as a block is not grouped with typing; an empty text does not count', () => {
        clock = 1000;
        type('a');
        r.insertAtCursor('xyz');
        assert.equal(r.insertAtCursor(''), false);
        r.undo();
        assert.equal(r.text, 'a');
        r.undo();
        assert.equal(r.canUndo(), false);
    });

    it('the history keeps at most 200 steps', () => {
        clock = 1000;
        for(let i = 0; i < 205; i++){ clock += 2000; type('a'); }
        let count = 0;
        while(r.undo()) count++;
        assert.equal(count, 200);
        assert.equal(r.text, 'aaaaa');
    });

    it('read-only, redoing and pasting do nothing', () => {
        type('a'); r.undo();
        r.readonly = true;
        assert.equal(r.redo(), false);
        assert.equal(r.paste('x'), false);
        assert.equal(r.text, '');
    });

    it('reading a document back empties what could be redone, and the selection', () => {
        type('abc'); r.undo();
        r.fromJSON({ version: 1, text: 'xyz', runs: [{ length: 3 }], paragraphs: [{}] });
        assert.equal(r.canRedo(), false);
        r.select(1, 3);
        r.fromJSON({ version: 1, text: 'xyz', runs: [{ length: 3 }], paragraphs: [{}] });
        assert.deepEqual([r.anchor, r.position], [0, 0]);
    });

    it('Backspace and Delete remove the selection; at the end of the text, they do nothing and cannot be undone', () => {
        r.setText('abcd'); r.select(1, 3);
        press('Backspace');
        assert.equal(r.text, 'ad');
        r.select(0, 1); press('Delete');
        assert.equal(r.text, 'd');
        r.fromJSON(r.toJSON());
        assert.equal(r.deleteAtCursor(false), false);
        r.select(1);
        assert.equal(r.deleteAtCursor(true), false);
        assert.equal(r.canUndo(), false);
    });

    it('the indent stops at 8; copying without a selection leaves the clipboard alone; pasting an image alone pastes nothing', () => {
        type('a');
        for(let i = 0; i < 10; i++) r.indent();
        assert.equal(r.currentParagraphStyle().indent, 8);
        ControlText.clipboard.write('avant');
        assert.equal(r.copy(), '');
        assert.equal(ControlText.clipboard.read(), 'avant');
        assert.equal(r.paste(OBJECT), false);
        assert.equal(r.text, 'a');
    });

    it('the margin on the left of the text keeps the arrow; a still wheel is not taken', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 20;
        dispatcher.pointerMove(140, 200, 0);
        assert.equal(r.mouseCursor(), 'default');
        assert.equal(dispatcher.wheel(0, 0), false);
    });
});

describe('Dispatcher: a press outside every control removes the focus', () => {
    it('left or right in the void: no more focus; the middle button and the others leave it alone', () => {
        Core.focus = r;
        dispatcher.pointerMove(5, 5, 0);
        dispatcher.pointerDown('other'); dispatcher.pointerUp('other');
        assert.equal(Core.focus, r);
        for(const button of ['left', 'right']){
            Core.focus = r;
            dispatcher.pointerMove(5, 5, 0);
            dispatcher.pointerDown(button); dispatcher.pointerUp(button);
            assert.equal(Core.focus, null, button);
        }
        Core.focus = r;
        dispatcher.pointerDown('middle'); dispatcher.pointerUp('middle');
        assert.equal(Core.focus, r);
    });

    it('a press on a control or on its window gives the focus, as before', () => {
        Core.focus = null;
        dispatcher.pointerMove(160, 160, 0);
        dispatcher.pointerDown('left'); dispatcher.pointerUp('left');
        assert.equal(Core.focus, r);
        dispatcher.pointerMove(450, 350, 0);
        dispatcher.pointerDown('left'); dispatcher.pointerUp('left');
        assert.equal(Core.focus, A);
    });

    it('after a press in the void, the field no longer receives the keys nor shows its caret', () => {
        clock = 1000;
        type('ab');
        dispatcher.pointerMove(5, 5, 0);
        dispatcher.pointerDown('left'); dispatcher.pointerUp('left');
        type('cd'); press('Backspace');
        assert.equal(r.text, 'ab');
        assert.deepEqual([dispatcher.acceptsText(), dispatcher.text('x'), dispatcher.paste('y')], [false, false, false]);
        shapes = []; dispatcher.frame();
        assert.deepEqual(shapes.filter(shape => shape.line !== undefined), []);
    });
});

describe('Rich text: Alt alone is not for the field', () => {
    it('Alt+arrow, Alt+Home, Alt+Backspace, Alt+Enter and Alt+letter do nothing; AltGr still writes', () => {
        type('ab\ncd'); r.select(4);
        const before = JSON.stringify(r.toJSON());
        for(const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'Backspace', 'Delete', 'Enter', 'Tab', 'x', 'b'])
            press(key, 'alt');
        press('ArrowLeft', 'alt', 'shift'); press('z', 'alt', 'meta');
        assert.deepEqual([r.position, r.anchor, JSON.stringify(r.toJSON())], [4, 4, before]);
        press('@', 'ctrl', 'alt');
        assert.equal(r.text, 'ab\nc@d');
    });
});

describe('Dispatcher: text and clipboard coming from the host', () => {
    const keys = (key, ...mods) => ({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });

    it('acceptsText: only if the control that has the focus is a text field', () => {
        assert.equal(dispatcher.acceptsText(), true);
        Core.focus = A;
        assert.equal(dispatcher.acceptsText(), false);
        A.insertAtCursor = () => true;
        assert.equal(dispatcher.acceptsText(), false, 'only one of the two methods is not enough');
        Core.focus = null;
        assert.equal(dispatcher.acceptsText(), false);
    });

    it('text: the text of the host is inserted at the caret; without a text field, it is refused', () => {
        assert.equal(dispatcher.text('ê日本'), true);
        assert.equal(r.text, 'ê日本');
        Core.focus = null;
        assert.equal(dispatcher.text('x'), false);
        assert.equal(r.text, 'ê日本');
    });

    it('text: in a field of one line, the line break the Enter key wrote is not typed', () => {
        r.multiline = false;
        r.setText('ab');
        r.select(2, 2);
        assert.equal(dispatcher.text('\n'), true);
        assert.equal(dispatcher.text('c\r\n'), true);
        assert.equal(r.text, 'abc');
        r.multiline = true;
        dispatcher.text('\n');
        assert.equal(r.text, 'abc\n');
    });

    it('copy and cut return the text for the clipboard of the host, "" if there is nothing', () => {
        r.setText('un deux'); r.select(3, 7);
        assert.equal(dispatcher.copy(), 'deux');
        assert.equal(dispatcher.cut(), 'deux');
        assert.equal(r.text, 'un ');
        assert.deepEqual([dispatcher.copy(), dispatcher.cut()], ['', '']);
        Core.focus = null;
        r.select(0, 2);
        assert.deepEqual([dispatcher.copy(), dispatcher.cut()], ['', '']);
        assert.equal(r.text, 'un ');
    });

    it('paste: true as soon as a text field has the focus, even for an empty text or when read-only', () => {
        assert.equal(dispatcher.paste('abc'), true);
        assert.equal(dispatcher.paste(''), true);
        r.readonly = true;
        assert.equal(dispatcher.paste('x'), true);
        assert.equal(r.text, 'abc');
        Core.focus = null;
        assert.equal(dispatcher.paste('x'), false);
    });

    it('keyDown returns true if the text field uses the key, false otherwise', () => {
        assert.deepEqual([keys('a'), keys('Tab'), keys('b', 'ctrl')].map(k => dispatcher.keyDown(k)), [true, true, true]);
        assert.deepEqual([keys('F5'), keys('r', 'ctrl'), keys('c', 'ctrl')].map(k => dispatcher.keyDown(k)), [false, false, false]);
        Core.focus = A;
        assert.equal(dispatcher.keyDown(keys('a')), false, 'a control that is not a text field');
        Core.focus = null;
        assert.equal(dispatcher.keyDown(keys('a')), false);
    });

    it('keyDown, for a simple text field that does not tell its keys: those of a text field', () => {
        const plain = new FactoryText().create(20, 170, 200, 100);
        A.add(plain);
        Core.focus = plain;
        assert.deepEqual([keys('a'), keys('Enter'), keys('z', 'ctrl'), keys('Home', 'ctrl'), keys('@', 'ctrl', 'alt')].map(k => dispatcher.keyDown(k)), [true, true, true, true, true]);
        assert.deepEqual([keys('u', 'ctrl'), keys('F5'), keys('ArrowLeft', 'alt'), keys(''), keys(undefined)].map(k => dispatcher.keyDown(k)), [false, false, false, false, false]);
    });

    it('pointerMove returns the cursor chosen by the hovered control, except during a move', () => {
        r.setText('abc');
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
        assert.equal(dispatcher.pointerMove(110, 110, 0), 'default', 'the window has no mouseCursor');
        r.canResize = true;
        assert.equal(dispatcher.pointerMove(131, 200, 0), 'ew-resize', 'resizing comes first');
        Core.transformation.control = r;
        Core.transformation.resize = true;
        Core.transformation.lock = true;
        assert.equal(dispatcher.pointerMove(160, 160, 0), null);
    });
});

describe('Rich text: selection, caret, lines and frames drawn', () => {
    const SELECTION = '#2979ff';
    /** Paints a frame, even identical to the previous one, and returns the shapes drawn. */
    function paint(){ shapes = []; A.paint.invalidate(); dispatcher.frame(); return shapes; }
    const selection = () => paint().filter(shape => shape.rect !== undefined && shape.color === SELECTION).map(shape => shape.rect);
    const lines = () => paint().filter(shape => shape.line !== undefined).map(shape => shape.line);

    it('the selection is painted line by line, with a small block for each line break taken', () => {
        type('abc\ndef');
        r.select(1, 5);
        assert.deepEqual(selection(), [[58, 50, 22, 19], [50, 69, 8, 19]]);
        r.select(1, 3);
        assert.deepEqual(selection(), [[58, 50, 16, 19]], 'the line break is not taken');
        r.select(3, 5);
        assert.deepEqual(selection(), [[74, 50, 6, 19], [50, 69, 8, 19]], 'the selection starts at the line break');
        r.select(1, 4);
        assert.deepEqual(selection(), [[58, 50, 22, 19]], 'nothing on the next line, where the selection stops at the start');
        r.select(2);
        assert.deepEqual(selection(), []);
    });

    it('a selected wrapped line has no line break block; without the focus, the selection fades', () => {
        r.setText('aaaa bbbb cccc dddd eeee'); r.select(0, 24);
        assert.deepEqual(selection(), [[50, 50, 160, 19], [50, 69, 32, 19]]);
        assert.deepEqual(paint().filter(shape => shape.color === SELECTION).map(shape => shape.alpha), [0.35, 0.35]);
        Core.focus = null;
        assert.deepEqual(paint().filter(shape => shape.color === SELECTION).map(shape => shape.alpha), [0.175, 0.175]);
    });

    it('the caret blinks, as high as its line; neither when read-only, nor without the focus', () => {
        clock = 1000;
        type('ab');
        const caret = [66.5, 51, 66.5, 68];
        assert.deepEqual(lines(), [caret]);
        clock = 1000 + 530;
        assert.deepEqual(lines(), []);
        clock = 1000 + 1060;
        assert.deepEqual(lines(), [caret]);
        r.readonly = true;
        assert.deepEqual(lines(), []);
        r.readonly = false;
        Core.focus = null;
        assert.deepEqual(lines(), []);
    });

    it('the underline and the strike are lines in the colour of the text, below and through the text', () => {
        clock = 1000;
        type('ab cd');
        r.select(0, 2); r.toggleUnderline(); r.setColor('#f00'); r.select(3, 5); r.toggleStrike(); r.select(5);
        clock += 530;
        const baseline = 50 + r.layoutLines[0].ascent;
        assert.deepEqual(paint().filter(shape => shape.line !== undefined), [
            { line: [50, baseline + 2.5, 66, baseline + 2.5], color: '#f00', width: 1 },
            { line: [74, Math.round(baseline - 4.48) + 0.5, 90, Math.round(baseline - 4.48) + 0.5], color: '#000', width: 1 }]);
    });

    it('the spaces at the end of a wrapped line are not underlined', () => {
        clock = 1000;
        r.setText('aaaa bbbb cccc dddd eeee'); r.select(0, 24); r.toggleUnderline(); r.select(0);
        clock += 530;
        assert.deepEqual(lines().map(line => [line[0], line[2]]), [[50, 202], [50, 82]]);
    });

    it('an image not loaded yet leaves a grey frame in its place', () => {
        r.insertImage('missing.png', 20, 20);
        const drawnShapes = paint();
        assert.deepEqual(drawnShapes.filter(shape => shape.color === '#e0e0e0').map(shape => shape.rect), [[50, 50, 20, 20]]);
        assert.deepEqual(drawnShapes.filter(shape => shape.color === '#9e9e9e').map(shape => shape.frame), [[50.5, 50.5, 19, 19]]);
    });

    it('a line that has gone entirely above is no longer drawn; a half visible line is', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh');
        r.scroll = 19; drawn = []; dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text), ['b', 'c', 'd', 'e', 'f', 'g']);
        r.scroll = 18; drawn = []; dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    });

    it('Ctrl+Tab and Alt+Tab shift nothing; AltGr writes, Alt alone and Ctrl+unknown letter do not', () => {
        r.setList('bullet'); type('a');
        press('Tab', 'ctrl'); press('Tab', 'alt');
        assert.deepEqual([r.currentParagraphStyle().indent, r.text], [0, 'a']);
        press('@', 'ctrl', 'alt'); press('x', 'alt'); press('k', 'ctrl');
        assert.equal(r.text, 'a@');
    });
});

describe('Rich text: characters, words and bounds of the document', () => {
    const make = text => { const document = new RichDocument(); document.replace(0, 0, text); return document; };

    it('going one character forward or back does not stop in the middle of an emoji', () => {
        const document = make('a😀b');
        assert.deepEqual([0, 1, 3, 4].map(p => document.next(p)), [1, 3, 4, 4]);
        assert.deepEqual([4, 3, 1, 0].map(p => document.prev(p)), [3, 1, 0, 0]);
        assert.equal(make('𐀀').next(0), 2, 'the lower bounds of the two halves');
        assert.equal(make('􏿿').next(0), 2, 'the upper bounds of the two halves');
        assert.equal(make('􏿿').prev(2), 0);
        assert.equal(make('a\uD83Db').next(1), 2, 'a half alone counts as one character');
        assert.equal(make('\uDE00\uDE00').prev(2), 1);
        assert.equal(make('ab').next(0), 1);
        assert.equal(make('ab').prev(2), 1);
    });

    it('Ctrl+Left: the start of the word, skipping the spaces; a line break counts as a word', () => {
        const document = make('ab, cd  ef\n\ngh');
        assert.deepEqual([14, 12, 11, 10, 8, 4, 2, 0, 13, 5].map(p => document.wordLeft(p)), [12, 11, 10, 8, 4, 2, 0, 0, 12, 4]);
        assert.equal(make('a\n  b').wordLeft(4), 2, 'the spaces at the start of a line do not lead up to the line before');
    });

    it('Ctrl+Right: the start of the next word', () => {
        const document = make('ab, cd  ef\n\ngh');
        assert.deepEqual([0, 2, 4, 6, 8, 10, 11, 12, 14, 1].map(p => document.wordRight(p)), [2, 4, 8, 8, 10, 11, 12, 14, 14, 2]);
        assert.equal(make('ab  ').wordRight(0), 4);
    });

    it('the word under a position: letters, punctuation, spaces or image, without crossing the end of a paragraph', () => {
        const document = make('ab, cd  ef\n\ngh');
        assert.deepEqual([0, 2, 3, 5, 6, 10, 11, 14, 12].map(p => document.wordAt(p)), [[0, 2], [2, 3], [3, 4], [4, 6], [6, 8], [8, 10], [11, 11], [12, 14], [12, 14]]);
        const images = make('ab');
        images.insertImage(1, 'a.png', 10, 10); images.insertImage(1, 'b.png', 10, 10);
        assert.deepEqual([images.wordAt(1), images.wordAt(2), images.wordAt(3)], [[1, 2], [2, 3], [3, 4]]);
        assert.deepEqual(make('').wordAt(0), [0, 0]);
        assert.deepEqual(make('a\nb').wordAt(1), [0, 1]);
        assert.deepEqual(document.paragraphRange(5), [0, 10]);
    });

    it('outside the text: no image, a position brought back into the text, an extra paragraph ignored', () => {
        const document = make('ab');
        document.insertImage(0, 'a.png', 10, 10);
        assert.equal(document.imageAt(-1), null);
        assert.equal(document.imageAt(3), null);
        assert.deepEqual([document.clamp(NaN), document.clamp(-3), document.clamp(99), document.clamp(1.9)], [0, 0, 3, 1]);
        document.setParagraphStyle(0, 99, style => style.with({ align: 'center' }));
        assert.equal(document.paragraphs[0].align, 'center');
        assert.equal(document.fragment('').runs.length, 0);
    });

    it('at the start of a last empty paragraph, the style is that of the line break before', () => {
        const document = make('ab');
        document.setCharStyle(0, 2, bold);
        document.replace(2, 2, '\n', document.styleAt(2));
        assert.equal(document.styleAt(3).bold, true);
    });

    it('fromJSON refuses an empty run; the styles have a key, and their upper bounds are allowed', () => {
        const document = make('ab');
        assert.throws(() => document.fromJSON({ version: 1, text: 'ab', runs: [{ length: 0 }, { length: 2 }], paragraphs: [{}] }), TypeError);
        assert.equal(typeof CharStyle.default.key, 'string');
        assert.notEqual(CharStyle.get({ bold: true }).key, CharStyle.default.key);
        assert.deepEqual([ParagraphStyle.get({ heading: 3 }).heading, ParagraphStyle.get({ indent: 8 }).indent], [3, 8]);
    });
});
