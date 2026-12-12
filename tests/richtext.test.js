/**
 * Le texte enrichi de Control (dossier Control/RichText) : le document, la mise en page, puis le contrôle
 * piloté par le Dispatcher.
 *
 * Le faux canvas mesure un demi-pixel par point de police et par caractère : 8 px par caractère en taille 16.
 * La scène (coordonnées de page) :
 *   - la fenêtre A en (100, 100), 400 × 300, bordure 10 ;
 *   - le champ r : page de (130, 130) à (330, 270) ; son texte commence en (150, 150),
 *     sur 160 px de large (20 caractères en taille 16) et 100 px de haut (5 lignes de 19 px).
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { DragDropManager } from '../dragdropmanager.js';
import { ControlText, ClipboardText, FactoryText } from '../Controls/controltext.js';
import { FactoryRichText, RichDocument, RichLayout, CharStyle, ParagraphStyle, OBJECT } from '../Controls/RichText/factoryrichtext.js';

// Un faux contexte 2D : toute méthode existe et ne fait rien ; on note les textes et les images dessinés.
let drawn = [];
// Les rectangles pleins, les cadres et les traits dessinés, à part : { rect | frame | line, color, alpha }.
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
// Une fausse image : chargée dès que son adresse ne contient pas « absente ».
globalThis.Image = class { #src = ''; get src(){ return this.#src; } set src(value){ this.#src = value; }
    get complete(){ return true; } get naturalWidth(){ return this.#src.includes('absente') ? 0 : 10; } };

const BASE = { family: 'Arial', size: 16, color: '#000' };
const measure = (text, font) => text.length * font.size / 2;
const bold = style => style.with({ bold: true });

function resetCore(){
    Core.controls.length = 0;
    Object.assign(Core.mouse, { x: 0, y: 0, left: false, middle: false, right: false, middleControl: null });
    Object.assign(Core.mousehover, { control: null, candidate: null });
    Object.assign(Core.modifiers, { shift: false, ctrl: false, alt: false, meta: false, capslock: false, keyCode: 0, key: '', shortcut: '' });
    Object.assign(Core.transformation, { control: null, offsetX: 0, offsetY: 0, resize: false, left: false, top: false, right: false, bottom: false, lock: false });
    DragDropManager.reset();
    Core.focus = null;
}

let A, r, dispatcher;
const realNow = Date.now;
let clock = null;
function scene(){
    resetCore();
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
/** Les morceaux du document, en clair : [['abc', {bold:true}], ...]. */
function runs(document){
    let position = 0;
    return document.runs.map(run => { const text = document.text.slice(position, position + run.length); position += run.length; return [text, run.style.toJSON()]; });
}
const selected = control => [control.selectionStart, control.selectionEnd];

describe('Texte enrichi : les styles', () => {
    it('deux styles égaux sont le même objet', () => {
        assert.equal(CharStyle.get({ bold: true, color: '#f00' }), CharStyle.get({ color: '#f00', bold: true, italic: false }));
        assert.equal(CharStyle.default.with({ bold: true }).with({ bold: false }), CharStyle.default);
        assert.notEqual(CharStyle.get({ bold: true }), CharStyle.default);
        assert.equal(ParagraphStyle.get({ align: 'left' }), ParagraphStyle.default);
        assert.deepEqual(CharStyle.get({ bold: true, size: 20 }).toJSON(), { bold: true, size: 20 });
    });

    it('une valeur invalide est refusée', () => {
        assert.throws(() => CharStyle.get({ bold: 'oui' }), TypeError);
        assert.throws(() => CharStyle.get({ size: 0 }), TypeError);
        assert.throws(() => CharStyle.get({ color: '' }), TypeError);
        assert.throws(() => ParagraphStyle.get({ align: 'justify' }), TypeError);
        assert.throws(() => ParagraphStyle.get({ heading: 4 }), TypeError);
        assert.throws(() => ParagraphStyle.get({ indent: -1 }), TypeError);
    });
});

describe('Texte enrichi : le document', () => {
    const make = text => { const document = new RichDocument(); document.replace(0, 0, text); return document; };

    it('vide, il a un paragraphe et aucun morceau', () => {
        const document = new RichDocument();
        assert.deepEqual([document.text, document.runs.length, document.paragraphCount], ['', 0, 1]);
        assert.equal(document.styleAt(0), CharStyle.default);
    });

    it('les morceaux couvrent toujours tout le texte, et les voisins de même style sont réunis', () => {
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

    it('un paragraphe de plus que de retours à la ligne ; chaque paragraphe a son début et sa fin', () => {
        const document = make('ab\n\ncde');
        assert.equal(document.paragraphCount, 3);
        assert.deepEqual([0, 1, 2].map(i => [document.paragraphStart(i), document.paragraphEnd(i)]), [[0, 2], [3, 3], [4, 7]]);
        assert.deepEqual([0, 2, 3, 4, 7].map(p => document.paragraphAt(p)), [0, 0, 1, 2, 2]);
    });

    it('couper un paragraphe garde son style des deux côtés ; fusionner garde celui du dernier', () => {
        const document = make('titre');
        document.setParagraphStyle(0, 0, style => style.with({ heading: 1 }));
        document.replace(2, 2, '\n');
        assert.deepEqual(document.paragraphs.map(p => p.heading), [1, 1]);
        document.setParagraphStyle(1, 1, style => style.with({ heading: 0, align: 'center' }));
        document.replace(2, 3, '');
        assert.equal(document.paragraphCount, 1);
        assert.deepEqual(document.paragraphs[0].toJSON(), { align: 'center' });
    });

    it('styleAt : le style du caractère d\'avant ; au début d\'un paragraphe, celui d\'après', () => {
        const document = make('ab\ncd');
        document.setCharStyle(0, 2, bold);
        assert.equal(document.styleAt(1).bold, true);
        assert.equal(document.styleAt(2).bold, true);
        assert.equal(document.styleAt(3).bold, false, 'début du second paragraphe');
        assert.equal(document.styleAt(0).bold, true);
    });

    it('une image compte pour un caractère, et un caractère « objet » tapé est retiré', () => {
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
        assert.equal(document.imageAt(3).url, 'a.png', 'changer le style ne perd pas l\'image');
    });

    it('slice puis splice rend le même document ; un fragment incohérent est refusé', () => {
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
        assert.equal(JSON.stringify(document.toJSON()), before, 'un fragment refusé ne change rien');
    });

    it('un état gardé se retrouve tel quel après d\'autres modifications', () => {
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

    it('toJSON puis fromJSON rend le même document ; un JSON invalide laisse tout comme avant', () => {
        const document = make('un\ndeux');
        document.setCharStyle(1, 4, style => style.with({ bold: true, color: '#f00', size: 20 }));
        document.setParagraphStyle(1, 1, style => style.with({ align: 'right', indent: 2 }));
        document.insertImage(2, 'a.png', 12, 34);
        const json = JSON.parse(JSON.stringify(document.toJSON()));
        const copy = new RichDocument();
        copy.fromJSON(json);
        assert.deepEqual(copy.toJSON(), document.toJSON());
        assert.equal(copy.runs[1].style, document.runs[1].style, 'les styles sont partagés');
        for(const bad of [null, { ...json, version: 2 }, { ...json, text: 'trop court' }, { ...json, paragraphs: [{}] },
            { ...json, runs: [{ length: 8 }] }, { ...json, runs: [{ length: 0 }] }, { ...json, paragraphs: [{}, { align: 'x' }] }])
            assert.throws(() => copy.fromJSON(bad), TypeError);
        assert.deepEqual(copy.toJSON(), document.toJSON());
    });
});

describe('Texte enrichi : la mise en page', () => {
    function build(document, width = 160){
        const layout = new RichLayout(measure);
        layout.build(document, width, BASE, 1.2);
        return layout;
    }
    const make = text => { const document = new RichDocument(); document.replace(0, 0, text); return document; };
    const texts = layout => layout.lines.map(line => line.segments.map(segment => segment.text).join('|'));

    it('replie aux espaces, et chaque caractère reste dans une ligne', () => {
        const document = make('aaaa bbbb cccc dddd eeee ffff\n\nfin');
        const layout = build(document);
        assert.deepEqual(texts(layout), ['aaaa bbbb cccc dddd ', 'eeee ffff', '', 'fin']);
        const lines = layout.lines;
        for(let i = 1; i < lines.length; i++) assert.ok(lines[i].start === lines[i - 1].end || lines[i].start === lines[i - 1].end + 1);
        assert.equal(lines[lines.length - 1].end, document.length);
        assert.deepEqual(lines.map(line => line.top), [0, 19, 38, 57]);
        assert.equal(layout.height, 76);
    });

    it('un mot écrit en plusieurs styles n\'est pas coupé entre deux styles', () => {
        const document = make('aaaa bbbb cccc ddddeeee');
        document.setCharStyle(19, 23, style => style.with({ italic: true }));
        assert.deepEqual(texts(build(document)), ['aaaa bbbb cccc ', 'dddd|eeee']);
    });

    it('un mot plus large que la ligne est coupé au caractère', () => {
        assert.deepEqual(texts(build(make('a 0123456789012345678901234'))), ['a ', '01234567890123456789', '01234']);
    });

    it('une plus grande police donne une ligne plus haute, et une ligne de base commune', () => {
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

    it('un titre est plus grand et en gras ; les alignements placent la ligne', () => {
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

    it('les listes : puce, numéros qui se suivent par niveau et repartent, retrait du texte', () => {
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

    it('la puce n\'est que sur la première ligne d\'un élément replié, et toutes ses lignes sont en retrait', () => {
        const document = make('aaaa bbbb cccc dddd eeee');
        document.setParagraphStyle(0, 0, style => style.with({ list: 'bullet' }));
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => [line.marker, line.x, line.first]), [['•', 24, true], [null, 24, false]]);
        assert.deepEqual(texts(layout), ['aaaa bbbb cccc ', 'dddd eeee']);
    });

    it('une image repose sur la ligne de base, fait grandir la ligne, et est réduite si elle est trop large', () => {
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

    it('un paragraphe vide a la hauteur de la police qu\'on y taperait', () => {
        const document = make('a\n\nb');
        document.setCharStyle(1, 3, style => style.with({ size: 32 }));
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => line.height), [19, 38, 19]);
    });

    it('la position sous un point, et le point d\'une position, se répondent', () => {
        const document = make('petit GRAND\nab');
        document.setCharStyle(6, 11, style => style.with({ size: 32 }));
        document.insertImage(13, 'a.png', 40, 30);
        const layout = build(document, 400);
        for(let position = 0; position <= document.length; position++){
            const caret = layout.caret(position);
            assert.equal(layout.hit(caret.x + 0.1, caret.top + 1).position, position, `position ${position}`);
        }
        assert.equal(layout.hit(48 + 16 * 2 + 9, 5).position, 9, 'au-delà du milieu d\'un grand caractère : la frontière suivante');
        assert.equal(layout.hit(8 + 10, 45).position, 13, 'moitié gauche de l\'image');
        assert.equal(layout.hit(8 + 30, 45).position, 14, 'moitié droite de l\'image');
        assert.equal(layout.hit(9999, 9999).position, document.length);
        assert.equal(layout.hit(-5, -5).position, 0);
    });

    it('entre deux lignes repliées, la même position est la fin de l\'une ou le début de l\'autre', () => {
        const layout = build(make('aaaa bbbb cccc dddd eeee'));
        assert.equal(layout.lineOf(20), 1);
        assert.equal(layout.lineOf(20, true), 0);
        assert.deepEqual(layout.positionInLine(0, 999), { position: 20, rowEnd: true });
        assert.equal(layout.caret(20, true).x, 160);
        assert.equal(layout.caret(20).x, 0);
    });

    it('changer la police par défaut ou l\'interligne refait les polices et les hauteurs', () => {
        const layout = new RichLayout(measure);
        const document = make('ab');
        layout.build(document, 160, BASE, 1.2);
        assert.deepEqual([layout.lines[0].segments[0].font.size, layout.lines[0].height], [16, 19]);
        layout.build(document, 160, { ...BASE, size: 20 }, 1.2);
        assert.deepEqual([layout.lines[0].segments[0].font.size, layout.lines[0].height], [20, 24]);
        layout.build(document, 160, BASE, 2);
        assert.deepEqual([layout.lines[0].segments[0].font.size, layout.lines[0].height], [16, 32]);
    });

    it('l\'italique et le gras se retrouvent dans la police du segment', () => {
        const document = make('abc');
        document.setCharStyle(0, 2, style => style.with({ italic: true }));
        document.setCharStyle(1, 2, bold);
        assert.deepEqual(build(document).lines[0].segments.map(segment => segment.font.style), ['italic', 'italic bold', 'normal']);
    });

    it('un émoji n\'est jamais coupé en deux, ni par un clic, ni par le repli', () => {
        const document = make('😀😀😀😀');
        const layout = build(document);
        assert.deepEqual([1, 20, 27, 63].map(x => layout.hit(x, 5).position), [0, 2, 4, 8]);
        for(let x = 0; x <= 64; x++) assert.equal(layout.hit(x, 5).position % 2, 0, `x = ${x}`);
        assert.deepEqual(texts(build(document, 40)), ['😀😀', '😀😀']);
        assert.deepEqual(texts(build(make('a😀😀'), 24)), ['a😀', '😀']);
    });

    it('un clic à gauche ou à droite d\'une ligne centrée vise son début ou sa fin', () => {
        const document = make('abc');
        document.setParagraphStyle(0, 0, style => style.with({ align: 'center' }));
        const layout = build(document);
        assert.deepEqual([layout.hit(10, 5).position, layout.hit(150, 5).position, layout.hit(68 + 9, 5).position], [0, 3, 1]);
    });

    it('les espaces de fin de ligne ne comptent pas pour aligner à droite', () => {
        const document = make('aaaa bbbb cccc dddd eeee');
        document.setParagraphStyle(0, 0, style => style.with({ align: 'right' }));
        assert.deepEqual(build(document).lines.map(line => line.x), [8, 128]);
    });

    it('une image qui ne tient plus sur la ligne passe à la suivante', () => {
        const document = make('aaaa bbbb ');
        document.insertImage(10, 'a.png', 100, 20);
        const layout = build(document);
        assert.deepEqual(layout.lines.map(line => line.segments.map(segment => segment.image === null ? segment.text : 'image')), [['aaaa bbbb '], ['image']]);
    });

    it('une ligne exactement pleine ne se replie pas ; un caractère de plus, si', () => {
        assert.deepEqual(texts(build(make('a'.repeat(20)))), ['a'.repeat(20)]);
        assert.deepEqual(texts(build(make('aaaa bbbb cccc ddddd'))), ['aaaa bbbb cccc ddddd']);
        assert.deepEqual(texts(build(make('a'.repeat(21)))), ['a'.repeat(20), 'a']);
        assert.deepEqual(texts(build(make('aaaa bbbb cccc dddddd'))), ['aaaa bbbb cccc ', 'dddddd']);
    });

    it('la ligne à une hauteur donnée : le haut d\'une ligne lui appartient', () => {
        const layout = build(make('a\nb'));
        assert.deepEqual([-5, 0, 18.9, 19, 999].map(y => layout.lineAtY(y)), [0, 0, 0, 1, 1]);
    });

    it('un texte déjà mesuré n\'est pas remesuré', () => {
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

describe('Texte enrichi : saisie et mise en forme des caractères', () => {
    it('la frappe, le curseur sans limite à gauche, Entrée puis Tab : comme le champ de texte', () => {
        press('ArrowLeft'); press('ArrowLeft'); press('ArrowLeft');
        type('abc\n'); press('Tab'); type('d');
        assert.equal(r.text, 'abc\n    d');
        assert.equal(r.position, 9);
        dispatcher.frame();
    });

    it('Ctrl+B sans sélection règle le style de la prochaine frappe, jusqu\'au prochain Ctrl+B', () => {
        type('a'); press('b', 'ctrl');
        assert.equal(r.currentStyle().bold, true);
        type('bc'); press('b', 'ctrl'); type('d');
        assert.deepEqual(runs(r.document), [['a', {}], ['bc', { bold: true }], ['d', {}]]);
    });

    it('le style réglé pour la frappe est oublié si l\'on déplace le curseur', () => {
        type('ab'); press('b', 'ctrl'); press('ArrowLeft'); type('c');
        assert.deepEqual(runs(r.document), [['acb', {}]]);
    });

    it('la frappe continue le style du caractère d\'avant', () => {
        type('ab'); r.select(0, 2); press('i', 'ctrl'); press('End'); type('c');
        assert.deepEqual(runs(r.document), [['abc', { italic: true }]]);
    });

    it('Ctrl+B, Ctrl+I, Ctrl+U sur une sélection ; les redemander les retire', () => {
        type('abcdef'); r.select(1, 4);
        press('b', 'ctrl'); press('i', 'ctrl'); press('u', 'ctrl');
        assert.deepEqual(runs(r.document), [['a', {}], ['bcd', { bold: true, italic: true, underline: true }], ['ef', {}]]);
        assert.deepEqual(selected(r), [1, 4], 'la sélection est gardée');
        press('b', 'ctrl'); press('i', 'ctrl'); press('u', 'ctrl');
        assert.deepEqual(runs(r.document), [['abcdef', {}]]);
    });

    it('une sélection en partie en gras devient toute en gras, puis plus du tout', () => {
        type('abcdef'); r.select(0, 3); r.toggleBold(); r.select(1, 5);
        r.toggleBold();
        assert.deepEqual(runs(r.document), [['abcde', { bold: true }], ['f', {}]]);
        r.toggleBold();
        assert.deepEqual(runs(r.document), [['a', { bold: true }], ['bcdef', {}]]);
    });

    it('couleur, taille, police et barré ; null rend la valeur du thème', () => {
        type('abcd'); r.select(0, 2);
        r.setColor('#f00'); r.setSize(24); r.setFamily('Courier'); r.toggleStrike();
        assert.deepEqual(runs(r.document)[0], ['ab', { strike: true, color: '#f00', size: 24, family: 'Courier' }]);
        r.setColor(null); r.setSize(null); r.setFamily(null); r.toggleStrike();
        assert.deepEqual(runs(r.document), [['abcd', {}]]);
        assert.throws(() => r.setSize(-1), TypeError);
        assert.deepEqual(runs(r.document), [['abcd', {}]]);
    });

    it('Entrée garde le style de frappe pour le paragraphe suivant', () => {
        press('b', 'ctrl'); type('a\n\nb');
        assert.deepEqual(runs(r.document), [['a\n\nb', { bold: true }]]);
    });

    it('en lecture seule : ni frappe, ni mise en forme, ni image ; la sélection et la copie marchent', () => {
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

    it('onChange est appelée à chaque modification, pas pour un style de frappe ni un déplacement', () => {
        let changes = 0;
        r.onChange = () => changes++;
        type('ab'); press('b', 'ctrl'); press('ArrowLeft');
        assert.equal(changes, 2);
        r.select(0, 2); press('b', 'ctrl'); r.setAlign('center'); r.undo();
        assert.equal(changes, 5);
    });
});

describe('Texte enrichi : paragraphes, titres et listes', () => {
    it('alignement, titre, liste et retrait touchent tous les paragraphes de la sélection', () => {
        type('un\ndeux\ntrois'); r.select(1, 5);
        r.setAlign('center'); r.setHeading(2); r.setList('bullet'); r.indent();
        assert.deepEqual(r.document.paragraphs.map(p => p.toJSON()), [
            { align: 'center', list: 'bullet', heading: 2, indent: 1 }, { align: 'center', list: 'bullet', heading: 2, indent: 1 }, {}]);
        assert.equal(r.setAlign('center'), false, 'déjà centré : rien à faire');
        r.setList('bullet'); r.outdent(); r.outdent();
        assert.deepEqual(r.document.paragraphs.map(p => [p.list, p.indent]), [['none', 0], ['none', 0], ['none', 0]]);
    });

    it('à la fin d\'un titre, Entrée commence un paragraphe normal ; au milieu, elle le coupe en deux titres', () => {
        type('Titre'); r.setHeading(1); type('\nsuite');
        assert.deepEqual(r.document.paragraphs.map(p => p.heading), [1, 0]);
        r.select(2); type('\n');
        assert.deepEqual(r.document.paragraphs.map(p => p.heading), [1, 1, 0]);
    });

    it('dans une liste : Entrée continue la liste, Entrée sur un élément vide en sort', () => {
        r.setList('number'); type('un\ndeux\n');
        assert.deepEqual(r.document.paragraphs.map(p => p.list), ['number', 'number', 'number']);
        type('\n');
        assert.equal(r.text, 'un\ndeux\n');
        assert.deepEqual(r.document.paragraphs.map(p => p.list), ['number', 'number', 'none']);
    });

    it('dans une liste : Tab et Maj+Tab changent le retrait, sans insérer d\'espaces', () => {
        r.setList('bullet'); type('a');
        press('Tab'); press('Tab');
        assert.equal(r.currentParagraphStyle().indent, 2);
        press('Tab', 'shift');
        assert.equal(r.currentParagraphStyle().indent, 1);
        assert.equal(r.text, 'a');
    });

    it('Retour arrière au début d\'un élément retire la liste, puis le retrait, puis rejoint le paragraphe d\'avant', () => {
        type('a\nb'); r.setList('bullet'); r.indent(); press('Home');
        press('Backspace');
        assert.deepEqual([r.currentParagraphStyle().list, r.currentParagraphStyle().indent, r.text], ['none', 1, 'a\nb']);
        press('Backspace');
        assert.deepEqual([r.currentParagraphStyle().indent, r.text], [0, 'a\nb']);
        press('Backspace');
        assert.equal(r.text, 'ab');
    });
});

describe('Texte enrichi : images', () => {
    it('une image s\'insère à la place de la sélection, se traverse et s\'efface comme un caractère', () => {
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

    it('le dessin place l\'image sur la ligne de base ; une image absente ne lève rien', () => {
        type('ab'); r.select(1);
        r.insertImage('a.png', 40, 30); r.insertImage('absente.png', 20, 20);
        drawn = [];
        dispatcher.frame();
        // Le texte commence en (50, 50) dans la fenêtre ; la ligne fait 30 px au-dessus de la ligne de base.
        assert.deepEqual(drawn.filter(d => d.image !== undefined), [{ image: 'a.png', x: 58, y: 50, width: 40, height: 30 }]);
        assert.deepEqual(drawn.filter(d => d.text !== undefined).map(d => [d.text, d.x, d.y]), [['a', 50, 80], ['b', 118, 80]]);
    });
});

describe('Texte enrichi : le dessin du texte', () => {
    it('chaque morceau est dessiné dans sa police et sa couleur ; le gras du thème est ignoré', () => {
        type('ab '); press('b', 'ctrl'); type('cd'); r.select(3, 5); r.setColor('#f00'); r.setSize(32);
        drawn = [];
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => [d.text, d.font, d.color, d.x]), [
            ['ab ', 'normal 16px Arial', '#000', 50],
            ['cd', 'bold 32px Arial', '#f00', 74]]);
        assert.equal(drawn[0].y, drawn[1].y, 'une seule ligne de base');
    });

    it('le texte gris d\'un document vide ; il disparaît à la première frappe', () => {
        r.placeholder = 'Écrivez ici';
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => [d.text, d.color]), [['Écrivez ici', '#888888']]);
        type('a'); drawn = [];
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text), ['a']);
    });

    it('seules les lignes visibles sont dessinées, et la liste montre ses numéros', () => {
        r.setList('number'); type('a\nb\nc\nd\ne\nf\ng\nh');
        r.scroll = 0;
        drawn = [];
        dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text).filter(text => !/\./.test(text)), ['a', 'b', 'c', 'd', 'e', 'f']);
        assert.deepEqual(drawn.map(d => d.text).filter(text => /\./.test(text)), ['1.', '2.', '3.', '4.', '5.', '6.']);
    });
});

describe('Texte enrichi : annuler, refaire, presse-papiers', () => {
    it('des frappes rapprochées s\'annulent ensemble ; un changement de style s\'annule à part', () => {
        type('abc'); r.select(0, 3); press('b', 'ctrl');
        press('z', 'ctrl');
        assert.deepEqual(runs(r.document), [['abc', {}]]);
        assert.deepEqual(selected(r), [0, 3], 'annuler rend la sélection');
        press('z', 'ctrl');
        assert.equal(r.text, '');
        press('y', 'ctrl'); press('Z', 'ctrl', 'shift');
        assert.deepEqual(runs(r.document), [['abc', { bold: true }]]);
        assert.equal(r.canRedo(), false);
    });

    it('une pause commence un nouveau groupe ; une frappe vide ce qui pouvait être refait', () => {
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

    it('annuler rend aussi les paragraphes et les images', () => {
        type('a\nb'); r.setList('bullet'); r.insertImage('a.png', 10, 10);
        const full = JSON.stringify(r.toJSON());
        r.undo(); r.undo();
        assert.deepEqual(r.toJSON(), { version: 1, text: 'a\nb', runs: [{ length: 3 }], paragraphs: [{}, {}] });
        r.redo(); r.redo();
        assert.equal(JSON.stringify(r.toJSON()), full);
    });

    it('copier puis coller dans un champ enrichi garde la mise en forme, les paragraphes et les images', () => {
        type('un\ndeux'); r.select(0, 2); r.toggleBold(); r.select(4); r.insertImage('a.png', 10, 10);
        r.setList('bullet');
        r.select(1, 6);
        press('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'n\nd e', 'le texte simple, l\'image comptant pour un espace');
        const other = new FactoryRichText().create(20, 170, 200, 100);
        A.add(other);
        Core.focus = other;
        type('['); press('v', 'ctrl'); type(']');
        assert.equal(other.text, '[n\nd' + OBJECT + 'e]');
        assert.deepEqual(runs(other.document).map(run => [run[0].length, run[1]]), [[1, {}], [1, { bold: true }], [2, {}], [1, {}], [2, {}]], 'l\'image est un morceau à elle seule');
        assert.equal(other.document.imageAt(4).url, 'a.png');
    });

    it('un texte venu d\'ailleurs est collé dans le style courant ; couper retire la sélection', () => {
        ControlText.clipboard.write('du dehors\r\nligne');
        press('b', 'ctrl'); press('v', 'ctrl');
        assert.deepEqual(runs(r.document), [['du dehors\nligne', { bold: true }]]);
        r.select(0, 3); press('x', 'ctrl');
        assert.equal(r.text, 'dehors\nligne');
        assert.equal(ControlText.clipboard.read(), 'du ');
        r.paste('');
        assert.equal(r.text, 'dehors\nligne');
    });

    it('le presse-papiers est partagé avec les champs de texte simples', () => {
        const plain = new FactoryText().create(20, 170, 200, 100);
        A.add(plain);
        type('gras'); r.select(0, 4); r.toggleBold(); press('c', 'ctrl');
        Core.focus = plain;
        press('v', 'ctrl');
        assert.equal(plain.text, 'gras');
    });
});

describe('Texte enrichi : enregistrer et relire', () => {
    it('toJSON puis fromJSON rend le même document, vide l\'historique et remet le curseur au début', () => {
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

    it('setText remplace tout par du texte simple, et peut être annulé', () => {
        type('gras'); r.select(0, 4); r.toggleBold(); r.setList('bullet');
        r.setText('simple\ntexte');
        assert.deepEqual(r.toJSON(), { version: 1, text: 'simple\ntexte', runs: [{ length: 12 }], paragraphs: [{}, {}] });
        r.undo();
        assert.equal(r.text, 'gras');
        assert.equal(r.currentParagraphStyle().list, 'bullet');
    });
});

describe('Texte enrichi : déplacements et souris', () => {
    // La page sous un point du rectangle de texte.
    const at = (x, y) => [150 + x, 150 + y];
    function down(x, y){ dispatcher.pointerMove(...at(x, y), 0); dispatcher.pointerDown('left'); }
    function up(){ dispatcher.pointerUp('left'); }
    function click(x, y){ down(x, y); up(); }

    it('Haut et Bas traversent des lignes de hauteurs différentes en gardant la colonne', () => {
        type('abcdef\nGRAND\nabcdef'); r.select(7, 12); r.setSize(32); r.select(5);
        press('ArrowDown');
        assert.equal(r.position, 9, 'x = 40 : entre le 2e et le 3e grand caractère');
        press('ArrowDown');
        assert.equal(r.position, 18);
        press('ArrowUp'); press('ArrowUp');
        assert.equal(r.position, 5);
    });

    it('Début, Fin, Ctrl+flèches, Maj pour sélectionner, Ctrl+A sans faire défiler', () => {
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

    it('Fin reste sur la ligne repliée', () => {
        r.setText('aaaa bbbb cccc dddd eeee'); r.select(0);
        press('End');
        assert.deepEqual([r.position, r.caret().line], [20, 0]);
        press('ArrowDown'); press('Home');
        assert.deepEqual([r.position, r.caret().line], [20, 1]);
    });

    it('un clic vise la bonne ligne et le bon caractère, même sous une grande ligne', () => {
        r.setText('GRAND\nabcdef'); r.select(0, 5); r.setSize(32);
        Core.focus = null;
        click(16 * 2 + 3, 10);
        assert.deepEqual([r.position, Core.focus], [2, r]);
        click(8 * 3 + 1, 38 + 5);
        assert.equal(r.position, 9);
        click(8 * 3 + 6, 38 + 5);
        assert.equal(r.position, 10);
        click(150, 90);
        assert.equal(r.position, 12, 'sous la dernière ligne, à droite');
    });

    it('glisser sélectionne ; double clic : le mot ; triple clic : le paragraphe ; une image se sélectionne seule', () => {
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

    it('le glisser continue hors du champ, à chaque image, et le champ défile', () => {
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
        assert.deepEqual([r.scroll, r.position], [60, position], 'relâché : plus rien ne bouge');
    });

    it('la molette fait défiler en pixels, et laisse la page défiler au bout ou sans rien à faire défiler', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 0;
        dispatcher.pointerMove(...at(10, 10), 0);
        assert.equal(dispatcher.wheel(0, -100), false);
        assert.equal(dispatcher.wheel(0, 50), true);
        assert.equal(r.scroll, 50);
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(r.scroll, 90, '10 lignes de 19 px, 100 px visibles');
        assert.equal(dispatcher.wheel(0, 100), false);
        r.setText('court');
        assert.equal(dispatcher.wheel(0, 100), false);
    });

    it('la barre de défilement n\'existe que si le document dépasse, et se fait glisser', () => {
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

    it('double clic puis glisser : la sélection grandit mot par mot, des deux côtés du mot de départ', () => {
        r.setText('un deux trois\nfin');
        clock = 1000; click(8 * 4, 5);
        clock += 100; down(8 * 4, 5);
        dispatcher.pointerMove(...at(8 * 10, 5), 1);
        assert.deepEqual([r.anchor, r.position], [3, 13]);
        dispatcher.pointerMove(...at(8, 5), 1);
        assert.deepEqual([r.anchor, r.position], [7, 0]);
        up();
    });

    it('triple clic puis glisser : la sélection grandit paragraphe par paragraphe', () => {
        r.setText('un deux trois\nfin');
        clock = 1000; click(8 * 4, 5);
        clock += 100; click(8 * 4, 5);
        clock += 100; down(8 * 4, 5);
        dispatcher.pointerMove(...at(8, 25), 1);
        assert.deepEqual([r.anchor, r.position], [0, 17]);
        up();
    });

    it('le défilement en glissant hors du champ avance à son rythme, pas à chaque image', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 0;
        clock = 1000;
        down(0, 5);
        dispatcher.pointerMove(150, 900, 1);
        clock += 60; dispatcher.frame();
        const scroll = r.scroll;
        dispatcher.frame(); dispatcher.frame();
        assert.equal(r.scroll, scroll, 'trois images au même instant : un seul pas');
        up();
    });

    it('après une frappe, Haut et Bas partent de la nouvelle colonne', () => {
        r.setText('abcdef\nabcdef'); r.select(3);
        type('xx'); press('ArrowDown');
        assert.equal(r.position, 14);
    });

    it('le curseur de souris : la barre de texte sur le texte, la flèche sur la bordure et la barre de défilement', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj');
        dispatcher.pointerMove(...at(10, 10), 0);
        assert.equal(r.mouseCursor(), 'text');
        dispatcher.pointerMove(133, 133, 0);
        assert.equal(r.mouseCursor(), 'default');
        dispatcher.pointerMove(315, 200, 0);
        assert.equal(r.mouseCursor(), 'default');
    });

    it('acceptsKey : les touches dont le champ se sert, pas celles du navigateur ni le presse-papiers', () => {
        const keys = (key, ...mods) => ({ key, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });
        for(const yes of [keys('a'), keys(' '), keys('Tab'), keys('Enter'), keys('Backspace'), keys('ArrowUp'), keys('PageDown'),
            keys('b', 'ctrl'), keys('U', 'ctrl', 'shift'), keys('a', 'ctrl'), keys('z', 'meta'), keys('ArrowLeft', 'ctrl'), keys('ArrowUp', 'ctrl'), keys('@', 'ctrl', 'alt'), keys('Escape')])
            assert.equal(r.acceptsKey(yes), true, JSON.stringify(yes));
        for(const no of [keys('F5'), keys('r', 'ctrl'), keys('t', 'ctrl'), keys('c', 'ctrl'), keys('x', 'ctrl'), keys('v', 'ctrl'),
            keys('Insert', 'shift'), keys('ArrowLeft', 'alt'), keys('Shift'), keys('Delete', 'shift'), keys('')])
            assert.equal(r.acceptsKey(no), false, JSON.stringify(no));
        // En lecture seule : seuls les déplacements, Échap et Ctrl+A servent ; Tab et Espace restent au navigateur.
        r.readonly = true;
        for(const yes of [keys('ArrowUp'), keys('End', 'ctrl'), keys('Escape'), keys('a', 'ctrl')])
            assert.equal(r.acceptsKey(yes), true, JSON.stringify(yes));
        for(const no of [keys('a'), keys(' '), keys('Tab'), keys('Enter'), keys('Backspace'), keys('Delete'), keys('b', 'ctrl'), keys('z', 'ctrl')])
            assert.equal(r.acceptsKey(no), false, JSON.stringify(no));
    });

    it('le champ sans fenêtre garde son document et ne lève rien', () => {
        const alone = new FactoryRichText().create(0, 0, 200, 100);
        alone.insertAtCursor('abc\ndef'); alone.toggleBold(); alone.moveLine(-1); alone.select(0, 3); alone.toggleItalic();
        assert.deepEqual(runs(alone.document), [['abc', { italic: true }], ['\ndef', {}]]);
        assert.equal(alone.mouseCursor(), 'default');
    });
});

describe('Texte enrichi : défilement, historique et cas limites du champ', () => {
    it('le champ défile pour garder le curseur visible, vers le bas comme vers le haut', () => {
        type('a\nb\nc\nd\ne\nf\ng\nh');
        dispatcher.frame();
        assert.equal(r.scroll, 52, '8 lignes de 19 px, 100 px visibles');
        press('ArrowUp'); press('ArrowUp'); press('ArrowUp'); press('ArrowUp'); press('ArrowUp');
        assert.equal(r.scroll, 38, 'la ligne c en haut');
        press('Home', 'ctrl');
        assert.equal(r.scroll, 0);
        r.scroll = 52; press('ArrowDown');
        assert.equal(r.scroll, 19, 'un déplacement ramène au curseur : la ligne b en haut');
    });

    it('la mise en page n\'est pas refaite d\'une image à l\'autre si rien n\'a changé', () => {
        type('abc');
        dispatcher.frame();
        const lines = r.layoutLines;
        dispatcher.frame();
        assert.equal(r.layoutLines, lines);
        type('d');
        assert.notEqual(r.layoutLines, lines);
    });

    it('un document vide sans texte gris ne dessine rien', () => {
        dispatcher.frame();
        assert.deepEqual(drawn, []);
    });

    it('avec une sélection, le style courant est celui de son premier caractère', () => {
        type('ab'); r.select(1, 2); r.toggleBold();
        assert.equal(r.currentStyle().bold, true);
        r.select(0, 2);
        assert.equal(r.currentStyle().bold, false);
    });

    it('Bas sur la dernière ligne va à la fin, Haut sur la première va au début', () => {
        type('abc\ndef'); r.select(5);
        press('ArrowDown');
        assert.equal(r.position, 7);
        r.select(1); press('ArrowUp');
        assert.equal(r.position, 0);
    });

    it('un déplacement entre deux frappes les sépare dans l\'historique', () => {
        clock = 1000;
        type('ab'); press('ArrowLeft'); press('ArrowRight'); type('c');
        r.undo();
        assert.equal(r.text, 'ab');
    });

    it('un texte inséré d\'un bloc ne se regroupe pas avec la frappe ; un texte vide ne compte pas', () => {
        clock = 1000;
        type('a');
        r.insertAtCursor('xyz');
        assert.equal(r.insertAtCursor(''), false);
        r.undo();
        assert.equal(r.text, 'a');
        r.undo();
        assert.equal(r.canUndo(), false);
    });

    it('l\'historique garde au plus 200 étapes', () => {
        clock = 1000;
        for(let i = 0; i < 205; i++){ clock += 2000; type('a'); }
        let count = 0;
        while(r.undo()) count++;
        assert.equal(count, 200);
        assert.equal(r.text, 'aaaaa');
    });

    it('en lecture seule, refaire et coller ne font rien', () => {
        type('a'); r.undo();
        r.readonly = true;
        assert.equal(r.redo(), false);
        assert.equal(r.paste('x'), false);
        assert.equal(r.text, '');
    });

    it('relire un document vide ce qui pouvait être refait, et la sélection', () => {
        type('abc'); r.undo();
        r.fromJSON({ version: 1, text: 'xyz', runs: [{ length: 3 }], paragraphs: [{}] });
        assert.equal(r.canRedo(), false);
        r.select(1, 3);
        r.fromJSON({ version: 1, text: 'xyz', runs: [{ length: 3 }], paragraphs: [{}] });
        assert.deepEqual([r.anchor, r.position], [0, 0]);
    });

    it('Retour arrière et Suppr retirent la sélection ; au bout du texte, ils ne font rien et ne s\'annulent pas', () => {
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

    it('le retrait s\'arrête à 8 ; copier sans sélection ne touche pas au presse-papiers ; coller une image seule ne colle rien', () => {
        type('a');
        for(let i = 0; i < 10; i++) r.indent();
        assert.equal(r.currentParagraphStyle().indent, 8);
        ControlText.clipboard.write('avant');
        assert.equal(r.copy(), '');
        assert.equal(ControlText.clipboard.read(), 'avant');
        assert.equal(r.paste(OBJECT), false);
        assert.equal(r.text, 'a');
    });

    it('la marge à gauche du texte garde la flèche ; une molette immobile n\'est pas prise', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh\ni\nj'); r.scroll = 20;
        dispatcher.pointerMove(140, 200, 0);
        assert.equal(r.mouseCursor(), 'default');
        assert.equal(dispatcher.wheel(0, 0), false);
    });
});

describe('Répartiteur : un appui hors de tout contrôle retire le focus', () => {
    it('gauche ou droit dans le vide : plus de focus ; le bouton du milieu et les autres n\'y touchent pas', () => {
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

    it('un appui sur un contrôle ou sur sa fenêtre donne le focus, comme avant', () => {
        Core.focus = null;
        dispatcher.pointerMove(160, 160, 0);
        dispatcher.pointerDown('left'); dispatcher.pointerUp('left');
        assert.equal(Core.focus, r);
        dispatcher.pointerMove(450, 350, 0);
        dispatcher.pointerDown('left'); dispatcher.pointerUp('left');
        assert.equal(Core.focus, A);
    });

    it('après un appui dans le vide, le champ ne reçoit plus les touches et ne montre plus son curseur', () => {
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

describe('Texte enrichi : Alt seul n\'est pas pour le champ', () => {
    it('Alt+flèche, Alt+Début, Alt+Retour arrière, Alt+Entrée et Alt+lettre ne font rien ; AltGr écrit toujours', () => {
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

describe('Répartiteur : texte et presse-papiers venus du support', () => {
    const keys = (key, ...mods) => ({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });

    it('acceptsText : seulement si le contrôle qui a le focus est un champ de texte', () => {
        assert.equal(dispatcher.acceptsText(), true);
        Core.focus = A;
        assert.equal(dispatcher.acceptsText(), false);
        A.insertAtCursor = () => true;
        assert.equal(dispatcher.acceptsText(), false, 'une seule des deux méthodes ne suffit pas');
        Core.focus = null;
        assert.equal(dispatcher.acceptsText(), false);
    });

    it('text : le texte du support est inséré au curseur ; sans champ de texte, il est refusé', () => {
        assert.equal(dispatcher.text('ê日本'), true);
        assert.equal(r.text, 'ê日本');
        Core.focus = null;
        assert.equal(dispatcher.text('x'), false);
        assert.equal(r.text, 'ê日本');
    });

    it('copy et cut rendent le texte pour le presse-papiers du support, "" s\'il n\'y a rien', () => {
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

    it('paste : true dès qu\'un champ de texte a le focus, même pour un texte vide ou en lecture seule', () => {
        assert.equal(dispatcher.paste('abc'), true);
        assert.equal(dispatcher.paste(''), true);
        r.readonly = true;
        assert.equal(dispatcher.paste('x'), true);
        assert.equal(r.text, 'abc');
        Core.focus = null;
        assert.equal(dispatcher.paste('x'), false);
    });

    it('keyDown rend true si le champ de texte se sert de la touche, false sinon', () => {
        assert.deepEqual([keys('a'), keys('Tab'), keys('b', 'ctrl')].map(k => dispatcher.keyDown(k)), [true, true, true]);
        assert.deepEqual([keys('F5'), keys('r', 'ctrl'), keys('c', 'ctrl')].map(k => dispatcher.keyDown(k)), [false, false, false]);
        Core.focus = A;
        assert.equal(dispatcher.keyDown(keys('a')), false, 'un contrôle qui n\'est pas un champ de texte');
        Core.focus = null;
        assert.equal(dispatcher.keyDown(keys('a')), false);
    });

    it('keyDown, pour un champ de texte simple qui ne dit pas ses touches : celles d\'un champ de texte', () => {
        const plain = new FactoryText().create(20, 170, 200, 100);
        A.add(plain);
        Core.focus = plain;
        assert.deepEqual([keys('a'), keys('Enter'), keys('z', 'ctrl'), keys('Home', 'ctrl'), keys('@', 'ctrl', 'alt')].map(k => dispatcher.keyDown(k)), [true, true, true, true, true]);
        assert.deepEqual([keys('u', 'ctrl'), keys('F5'), keys('ArrowLeft', 'alt'), keys(''), keys(undefined)].map(k => dispatcher.keyDown(k)), [false, false, false, false, false]);
    });

    it('pointerMove rend le curseur choisi par le contrôle survolé, sauf pendant un déplacement', () => {
        r.setText('abc');
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
        assert.equal(dispatcher.pointerMove(110, 110, 0), 'default', 'la fenêtre n\'a pas de mouseCursor');
        r.canResize = true;
        assert.equal(dispatcher.pointerMove(131, 200, 0), 'ew-resize', 'le redimensionnement passe avant');
        Core.transformation.control = r;
        Core.transformation.resize = true;
        Core.transformation.lock = true;
        assert.equal(dispatcher.pointerMove(160, 160, 0), null);
    });
});

describe('Texte enrichi : sélection, curseur, traits et cadres dessinés', () => {
    const SELECTION = '#2979ff';
    /** Dessine une image et renvoie les formes tracées. */
    function paint(){ shapes = []; dispatcher.frame(); return shapes; }
    const selection = () => paint().filter(shape => shape.rect !== undefined && shape.color === SELECTION).map(shape => shape.rect);
    const lines = () => paint().filter(shape => shape.line !== undefined).map(shape => shape.line);

    it('la sélection est peinte ligne par ligne, avec un petit bloc pour chaque retour à la ligne pris', () => {
        type('abc\ndef');
        r.select(1, 5);
        assert.deepEqual(selection(), [[58, 50, 22, 19], [50, 69, 8, 19]]);
        r.select(1, 3);
        assert.deepEqual(selection(), [[58, 50, 16, 19]], 'le retour à la ligne n\'est pas pris');
        r.select(3, 5);
        assert.deepEqual(selection(), [[74, 50, 6, 19], [50, 69, 8, 19]], 'la sélection commence au retour à la ligne');
        r.select(1, 4);
        assert.deepEqual(selection(), [[58, 50, 22, 19]], 'rien sur la ligne suivante, où la sélection s\'arrête au début');
        r.select(2);
        assert.deepEqual(selection(), []);
    });

    it('une ligne repliée sélectionnée n\'a pas de bloc de retour à la ligne ; sans le focus, la sélection pâlit', () => {
        r.setText('aaaa bbbb cccc dddd eeee'); r.select(0, 24);
        assert.deepEqual(selection(), [[50, 50, 160, 19], [50, 69, 32, 19]]);
        assert.deepEqual(paint().filter(shape => shape.color === SELECTION).map(shape => shape.alpha), [0.35, 0.35]);
        Core.focus = null;
        assert.deepEqual(paint().filter(shape => shape.color === SELECTION).map(shape => shape.alpha), [0.175, 0.175]);
    });

    it('le curseur clignote, de la hauteur de sa ligne ; ni en lecture seule, ni sans le focus', () => {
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

    it('le souligné et le barré sont des traits de la couleur du texte, sous et dans le texte', () => {
        clock = 1000;
        type('ab cd');
        r.select(0, 2); r.toggleUnderline(); r.setColor('#f00'); r.select(3, 5); r.toggleStrike(); r.select(5);
        clock += 530;
        const baseline = 50 + r.layoutLines[0].ascent;
        assert.deepEqual(paint().filter(shape => shape.line !== undefined), [
            { line: [50, baseline + 2.5, 66, baseline + 2.5], color: '#f00', width: 1 },
            { line: [74, Math.round(baseline - 4.48) + 0.5, 90, Math.round(baseline - 4.48) + 0.5], color: '#000', width: 1 }]);
    });

    it('les espaces de fin d\'une ligne repliée ne sont pas soulignés', () => {
        clock = 1000;
        r.setText('aaaa bbbb cccc dddd eeee'); r.select(0, 24); r.toggleUnderline(); r.select(0);
        clock += 530;
        assert.deepEqual(lines().map(line => [line[0], line[2]]), [[50, 202], [50, 82]]);
    });

    it('une image pas encore chargée laisse un cadre gris à sa place', () => {
        r.insertImage('absente.png', 20, 20);
        const drawnShapes = paint();
        assert.deepEqual(drawnShapes.filter(shape => shape.color === '#e0e0e0').map(shape => shape.rect), [[50, 50, 20, 20]]);
        assert.deepEqual(drawnShapes.filter(shape => shape.color === '#9e9e9e').map(shape => shape.frame), [[50.5, 50.5, 19, 19]]);
    });

    it('une ligne entièrement passée au-dessus n\'est plus dessinée ; une ligne à moitié visible l\'est', () => {
        r.setText('a\nb\nc\nd\ne\nf\ng\nh');
        r.scroll = 19; drawn = []; dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text), ['b', 'c', 'd', 'e', 'f', 'g']);
        r.scroll = 18; drawn = []; dispatcher.frame();
        assert.deepEqual(drawn.map(d => d.text), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    });

    it('Ctrl+Tab et Alt+Tab ne décalent rien ; AltGr écrit, Alt seul et Ctrl+lettre inconnue n\'écrivent pas', () => {
        r.setList('bullet'); type('a');
        press('Tab', 'ctrl'); press('Tab', 'alt');
        assert.deepEqual([r.currentParagraphStyle().indent, r.text], [0, 'a']);
        press('@', 'ctrl', 'alt'); press('x', 'alt'); press('k', 'ctrl');
        assert.equal(r.text, 'a@');
    });
});

describe('Texte enrichi : caractères, mots et bornes du document', () => {
    const make = text => { const document = new RichDocument(); document.replace(0, 0, text); return document; };

    it('avancer et reculer d\'un caractère ne s\'arrête pas au milieu d\'un émoji', () => {
        const document = make('a😀b');
        assert.deepEqual([0, 1, 3, 4].map(p => document.next(p)), [1, 3, 4, 4]);
        assert.deepEqual([4, 3, 1, 0].map(p => document.prev(p)), [3, 1, 0, 0]);
        assert.equal(make('𐀀').next(0), 2, 'les bornes basses des deux moitiés');
        assert.equal(make('􏿿').next(0), 2, 'les bornes hautes des deux moitiés');
        assert.equal(make('􏿿').prev(2), 0);
        assert.equal(make('a\uD83Db').next(1), 2, 'une moitié seule compte pour un caractère');
        assert.equal(make('\uDE00\uDE00').prev(2), 1);
        assert.equal(make('ab').next(0), 1);
        assert.equal(make('ab').prev(2), 1);
    });

    it('Ctrl+Gauche : le début du mot, en sautant les espaces ; un retour à la ligne compte pour un mot', () => {
        const document = make('ab, cd  ef\n\ngh');
        assert.deepEqual([14, 12, 11, 10, 8, 4, 2, 0, 13, 5].map(p => document.wordLeft(p)), [12, 11, 10, 8, 4, 2, 0, 0, 12, 4]);
        assert.equal(make('a\n  b').wordLeft(4), 2, 'les espaces du début de ligne ne font pas remonter d\'une ligne');
    });

    it('Ctrl+Droite : le début du mot suivant', () => {
        const document = make('ab, cd  ef\n\ngh');
        assert.deepEqual([0, 2, 4, 6, 8, 10, 11, 12, 14, 1].map(p => document.wordRight(p)), [2, 4, 8, 8, 10, 11, 12, 14, 14, 2]);
        assert.equal(make('ab  ').wordRight(0), 4);
    });

    it('le mot sous une position : lettres, ponctuation, espaces ou image, sans passer une fin de paragraphe', () => {
        const document = make('ab, cd  ef\n\ngh');
        assert.deepEqual([0, 2, 3, 5, 6, 10, 11, 14, 12].map(p => document.wordAt(p)), [[0, 2], [2, 3], [3, 4], [4, 6], [6, 8], [8, 10], [11, 11], [12, 14], [12, 14]]);
        const images = make('ab');
        images.insertImage(1, 'a.png', 10, 10); images.insertImage(1, 'b.png', 10, 10);
        assert.deepEqual([images.wordAt(1), images.wordAt(2), images.wordAt(3)], [[1, 2], [2, 3], [3, 4]]);
        assert.deepEqual(make('').wordAt(0), [0, 0]);
        assert.deepEqual(make('a\nb').wordAt(1), [0, 1]);
        assert.deepEqual(document.paragraphRange(5), [0, 10]);
    });

    it('hors du texte : pas d\'image, une position ramenée dans le texte, un paragraphe en trop ignoré', () => {
        const document = make('ab');
        document.insertImage(0, 'a.png', 10, 10);
        assert.equal(document.imageAt(-1), null);
        assert.equal(document.imageAt(3), null);
        assert.deepEqual([document.clamp(NaN), document.clamp(-3), document.clamp(99), document.clamp(1.9)], [0, 0, 3, 1]);
        document.setParagraphStyle(0, 99, style => style.with({ align: 'center' }));
        assert.equal(document.paragraphs[0].align, 'center');
        assert.equal(document.fragment('').runs.length, 0);
    });

    it('au début d\'un dernier paragraphe vide, le style est celui du retour à la ligne d\'avant', () => {
        const document = make('ab');
        document.setCharStyle(0, 2, bold);
        document.replace(2, 2, '\n', document.styleAt(2));
        assert.equal(document.styleAt(3).bold, true);
    });

    it('fromJSON refuse un morceau vide ; les styles ont une clé, et leurs bornes hautes sont permises', () => {
        const document = make('ab');
        assert.throws(() => document.fromJSON({ version: 1, text: 'ab', runs: [{ length: 0 }, { length: 2 }], paragraphs: [{}] }), TypeError);
        assert.equal(typeof CharStyle.default.key, 'string');
        assert.notEqual(CharStyle.get({ bold: true }).key, CharStyle.default.key);
        assert.deepEqual([ParagraphStyle.get({ heading: 3 }).heading, ParagraphStyle.get({ indent: 8 }).indent], [3, 8]);
    });
});
