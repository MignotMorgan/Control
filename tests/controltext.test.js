/**
 * Le champ de texte de Control (point 20), piloté par le Dispatcher : des touches, une souris, des images.
 *
 * Le faux canvas mesure 8 px par caractère. La scène (coordonnées de page) :
 *   - la fenêtre A en (100, 100), 400 × 300, bordure 10 ;
 *   - le champ t : page de (130, 130) à (330, 230) ; son texte commence en (150, 150),
 *     sur 160 px de large (20 caractères) et 60 px de haut (3 lignes de 18 px) ;
 *   - le champ u, à côté : page de (130, 250) à (330, 350).
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { DragDropManager } from '../dragdropmanager.js';
import { FactoryText, ControlText, ClipboardText } from '../Controls/controltext.js';

// Un faux contexte 2D : toute méthode existe et ne fait rien ; les textes mesurent 8 px par caractère.
let measures = 0;
const context = new Proxy({ measureText: text => { measures++; return { width: text.length * 8 }; } },
    { get: (target, key) => key in target ? target[key] : () => undefined });
globalThis.document = {
    body: { appendChild(){}, style: {} },
    createElement(){ return { style: {}, width: 0, height: 0, getContext(){ return context; } }; }
};

function resetCore(){
    Core.controls.length = 0;
    Object.assign(Core.mouse, { x: 0, y: 0, left: false, middle: false, right: false, middleControl: null });
    Object.assign(Core.mousehover, { control: null, candidate: null });
    Object.assign(Core.modifiers, { shift: false, ctrl: false, alt: false, meta: false, capslock: false, keyCode: 0, key: '', shortcut: '' });
    Object.assign(Core.transformation, { control: null, offsetX: 0, offsetY: 0, resize: false, left: false, top: false, right: false, bottom: false, lock: false });
    DragDropManager.reset();
    Core.focus = null;
}

let A, t, u, dispatcher;
const realNow = Date.now;
let clock = null;                 // une fausse horloge, quand un test en a besoin

function scene(){
    resetCore();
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
/** Une touche, avec ses modificateurs : press('ArrowLeft', 'shift', 'ctrl'). */
function press(key, ...mods){
    dispatcher.keyDown({ key, keyCode: 0, shift: mods.includes('shift'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), meta: mods.includes('meta') });
    dispatcher.keyUp({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false });
}
function type(text){ for(const character of text) press(character === '\n' ? 'Enter' : character); }
/** La page sous la colonne et la ligne affichée du champ t (au milieu de la ligne ; dx décale en pixels). */
const at = (column, line, dx = 0) => [150 + column * 8 + dx, 150 + line * LH + 9];
function down(column, line, dx = 0){ dispatcher.pointerMove(...at(column, line, dx), 0); dispatcher.pointerDown('left'); }
function up(){ dispatcher.pointerUp('left'); }
function click(column, line, dx = 0){ down(column, line, dx); up(); }
const selected = control => [control.selection.start, control.selection.end];

describe('Champ de texte : les trois défauts du point 20', () => {
    it('trois flèches à gauche dans un champ vide, puis « abc » : le texte est « abc »', () => {
        press('ArrowLeft'); press('ArrowLeft'); press('ArrowLeft');
        assert.equal(t.cursor.position, 0);
        type('abc');
        assert.equal(t.text, 'abc');
        assert.equal(t.cursor.position, 3);
    });

    it('« abc », Entrée, Tab : la deuxième ligne existe, et le dessin ne lève rien', () => {
        type('abc\n'); press('Tab');
        assert.equal(t.text, 'abc\n    ');
        dispatcher.frame();
        assert.deepEqual(t.lines, ['abc', '    ']);
        assert.deepEqual([t.cursor.line, t.cursor.column], [1, 4]);
    });

    it('vider le champ par programme après une saisie sur plusieurs lignes : le dessin ne lève rien', () => {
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

describe('Champ de texte : saisie et suppression', () => {
    it('insère au curseur, au milieu du texte', () => {
        type('ac'); press('ArrowLeft'); type('b');
        assert.equal(t.text, 'abc');
        assert.equal(t.cursor.position, 2);
    });

    it('Retour arrière et Suppr effacent un caractère, et rien au bout du texte', () => {
        type('abcd'); press('Backspace');
        assert.equal(t.text, 'abc');
        press('Home'); press('Delete');
        assert.equal(t.text, 'bc');
        press('Backspace');
        assert.equal(t.text, 'bc');
        press('End'); press('Delete');
        assert.equal(t.text, 'bc');
    });

    it('Ctrl+Retour arrière et Ctrl+Suppr effacent un mot', () => {
        type('un deux trois'); press('Backspace', 'ctrl');
        assert.equal(t.text, 'un deux ');
        press('Home'); press('Delete', 'ctrl');
        assert.equal(t.text, 'deux ');
    });

    it('la frappe remplace la sélection ; Retour arrière l\'efface', () => {
        type('abcdef'); t.select(1, 4); type('X');
        assert.equal(t.text, 'aXef');
        assert.equal(t.cursor.position, 2);
        t.select(3, 1); press('Backspace');
        assert.equal(t.text, 'af');
        assert.deepEqual(selected(t), [1, 1]);
    });

    it('maxLength coupe ce qui dépasse, à la frappe comme au collage', () => {
        t.maxLength = 5;
        type('abcdefg');
        assert.equal(t.text, 'abcde');
        t.select(1, 3); t.paste('123456');
        assert.equal(t.text, 'a123de'.slice(0, 1) + '12' + 'de');
    });

    it('en lecture seule : aucune modification par l\'utilisateur, mais déplacement, sélection et copie', () => {
        t.text = 'abc';
        t.readonly = true;
        ControlText.clipboard.write('collé');
        type('x'); press('Backspace'); press('Delete'); press('Enter'); press('Tab'); press('v', 'ctrl'); press('Insert', 'shift');
        assert.equal(t.text, 'abc');
        press('a', 'ctrl');
        assert.deepEqual(selected(t), [0, 3]);
        press('x', 'ctrl'); press('Delete', 'shift'); press('v', 'ctrl');
        assert.equal(t.text, 'abc');
        assert.equal(ControlText.clipboard.read(), 'collé', 'couper refusé : le presse-papiers est intact');
        press('c', 'ctrl');
        assert.equal(ControlText.clipboard.read(), 'abc');
        t.setText('par programme');
        assert.equal(t.text, 'par programme', 'le programme, lui, peut modifier');
        press('z', 'ctrl');
        assert.equal(t.text, 'par programme', 'et l\'utilisateur ne peut pas l\'annuler');
        t.readonly = false;
        press('z', 'ctrl'); t.readonly = true; press('y', 'ctrl');
        assert.equal(t.text, 'abc', 'ni le refaire');
    });

    it('sur une seule ligne : Entrée ne fait rien, un texte collé perd ses retours à la ligne', () => {
        t.multiline = false;
        type('ab'); press('Enter');
        assert.equal(t.text, 'ab');
        t.paste('c\nd\r\ne');
        assert.equal(t.text, 'abc d e');
        dispatcher.frame();
        assert.equal(t.lines.length, 1);
    });

    it('AltGr (Ctrl+Alt) tape son caractère ; Ctrl ou Alt avec une lettre ne tape rien', () => {
        press('@', 'ctrl', 'alt');
        assert.equal(t.text, '@');
        press('k', 'ctrl'); press('k', 'alt'); press('k', 'meta'); press('F5'); press('Dead'); press('Shift');
        assert.equal(t.text, '@');
    });

    it('un émoji (deux unités) se tape, se traverse et s\'efface d\'un seul geste', () => {
        type('a😀b');
        assert.equal(t.text, 'a😀b');
        press('ArrowLeft'); press('ArrowLeft');
        assert.equal(t.cursor.position, 1);
        press('ArrowRight');
        assert.equal(t.cursor.position, 3);
        press('Backspace');
        assert.equal(t.text, 'ab');
    });

    it('onChange est appelée à chaque modification de l\'éditeur, pas par text = ...', () => {
        let changes = 0;
        t.onChange = () => changes++;
        type('ab'); press('Backspace'); t.undo(); t.setText('x');
        assert.equal(changes, 5);
        t.text = 'y'; press('ArrowLeft');
        assert.equal(changes, 5);
    });
});

describe('Champ de texte : déplacements', () => {
    it('les flèches ne sortent jamais du texte', () => {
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

    it('Début, Fin, Ctrl+Début, Ctrl+Fin', () => {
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

    it('Ctrl+Droite et Ctrl+Gauche vont de mot en mot, ponctuation et lignes comprises', () => {
        t.text = 'un, deux\ntrois';
        const stops = [];
        for(let i = 0; i < 6; i++){ press('ArrowRight', 'ctrl'); stops.push(t.cursor.position); }
        assert.deepEqual(stops, [2, 4, 8, 9, 14, 14]);
        const back = [];
        for(let i = 0; i < 6; i++){ press('ArrowLeft', 'ctrl'); back.push(t.cursor.position); }
        assert.deepEqual(back, [9, 8, 4, 2, 0, 0]);
    });

    it('Haut et Bas gardent la colonne visée à travers une ligne plus courte', () => {
        t.text = 'abcdef\nab\nabcdef';
        t.select(5);
        press('ArrowDown');
        assert.deepEqual([t.cursor.line, t.cursor.column], [1, 2]);
        press('ArrowDown');
        assert.deepEqual([t.cursor.line, t.cursor.column], [2, 5]);
        press('ArrowUp'); press('ArrowUp');
        assert.equal(t.cursor.position, 5);
    });

    it('Maj étend la sélection ; une flèche seule la referme sur son bord', () => {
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

    it('Ctrl+A sélectionne tout sans faire défiler', () => {
        t.text = 'a\nb\nc\nd\ne\nf';
        dispatcher.frame();
        press('a', 'ctrl');
        assert.deepEqual(selected(t), [0, 11]);
        assert.equal(t.scroll, 0);
    });

    it('Page suivante et Page précédente avancent d\'une hauteur de champ, et le champ défile', () => {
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

describe('Champ de texte : lignes repliées', () => {
    // 20 caractères par ligne.
    const text = 'aaaa bbbb cccc dddd eeee ffff gggg hhhh';

    it('chaque caractère reste dans une ligne : les espaces ne sont pas perdus', () => {
        t.text = text + '\n  deux espaces devant, et un mot beaucouptroplongpourtenirdansla ligne';
        dispatcher.frame();
        assert.equal(t.lines.join('').length, t.text.length - 1, 'tout sauf le retour à la ligne');
        assert.deepEqual(t.lines.slice(0, 2), ['aaaa bbbb cccc dddd ', 'eeee ffff gggg hhhh']);
        assert.ok(t.lines.every(line => line.trimEnd().length <= 20));
        assert.equal(t.lines[2].startsWith('  deux'), true);
        for(let i = 1; i < t.rows.length; i++)
            assert.ok(t.rows[i].start === t.rows[i - 1].end || t.rows[i].start === t.rows[i - 1].end + 1);
    });

    it('un mot qui dépasse passe entier à la ligne ; plus large que le champ, il est coupé', () => {
        t.text = 'aaaaaaa bbbbbbb ccccccc';
        dispatcher.frame();
        assert.deepEqual(t.lines, ['aaaaaaa bbbbbbb ', 'ccccccc']);
        t.text = 'a 0123456789012345678901234';
        dispatcher.frame();
        assert.deepEqual(t.lines, ['a ', '01234567890123456789', '01234']);
    });

    it('le curseur suit le texte tapé d\'une ligne repliée à l\'autre', () => {
        type(text);
        dispatcher.frame();
        assert.deepEqual([t.cursor.line, t.cursor.column], [1, 19]);
        press('Home');
        assert.equal(t.cursor.position, 20);
        press('ArrowLeft');
        assert.deepEqual([t.cursor.line, t.cursor.column], [0, 19]);
    });

    it('Fin reste sur la ligne repliée, Début de la suivante est la même position', () => {
        t.text = text;
        press('End');
        assert.deepEqual([t.cursor.position, t.cursor.line], [20, 0]);
        press('ArrowDown'); press('Home');
        assert.deepEqual([t.cursor.position, t.cursor.line], [20, 1]);
        press('End');
        assert.deepEqual([t.cursor.position, t.cursor.line], [39, 1]);
    });

    it('sans repli, le champ défile à l\'horizontale pour garder le curseur visible', () => {
        t.wrap = false;
        type('0123456789012345678901234567890123456789');
        dispatcher.frame();
        assert.equal(t.lines.length, 1);
        assert.equal(t.scrollX, 40 * 8 - 160 + 2);
        assert.ok(t.cursor.x <= 160);
        press('Home');
        assert.equal(t.scrollX, 0);
    });

    it('redimensionné, le champ replie de nouveau', () => {
        t.text = text;
        dispatcher.frame();
        assert.equal(t.lines.length, 2);
        t.Resize.to(120, 100);
        dispatcher.frame();
        assert.equal(t.lines.length, 4);
    });
});

describe('Champ de texte : presse-papiers', () => {
    it('Ctrl+C, Ctrl+X, Ctrl+V, d\'un champ à l\'autre', () => {
        type('bonjour monde'); t.select(0, 7);
        press('c', 'ctrl');
        assert.equal(t.text, 'bonjour monde');
        Core.focus = u;
        press('v', 'ctrl'); press('v', 'ctrl');
        assert.equal(u.text, 'bonjourbonjour');
        u.select(0, 7); press('x', 'ctrl');
        assert.equal(u.text, 'bonjour');
        assert.equal(ControlText.clipboard.read(), 'bonjour');
        press('Insert', 'shift');
        assert.equal(u.text, 'bonjourbonjour');
    });

    it('sans sélection, copier et couper ne changent ni le texte ni le presse-papiers', () => {
        ControlText.clipboard.write('avant');
        type('abc'); press('c', 'ctrl'); press('x', 'ctrl');
        assert.equal(t.text, 'abc');
        assert.equal(ControlText.clipboard.read(), 'avant');
    });

    it('le presse-papiers peut être remplacé par celui d\'un adaptateur', () => {
        const calls = [];
        ControlText.clipboard = { read(){ return 'du système'; }, write(text){ calls.push(text); } };
        type('abc'); press('a', 'ctrl'); press('c', 'ctrl');
        assert.deepEqual(calls, ['abc']);
        press('v', 'ctrl');
        assert.equal(t.text, 'du système');
    });
});

describe('Champ de texte : annuler et refaire', () => {
    it('des frappes rapprochées s\'annulent ensemble, puis se refont', () => {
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

    it('une pause, un déplacement ou un autre geste commence un nouveau groupe', () => {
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

    it('annuler rend aussi la sélection ; une nouvelle frappe vide ce qui pouvait être refait', () => {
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

    it('text = ... vide l\'historique ; setText, lui, peut être annulé', () => {
        type('abc');
        t.text = 'remplacé';
        assert.equal(t.canUndo(), false);
        press('z', 'ctrl');
        assert.equal(t.text, 'remplacé');
        t.setText('nouveau');
        assert.equal(t.undo(), true);
        assert.equal(t.text, 'remplacé');
    });
});

describe('Champ de texte : méthodes pour le programme', () => {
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
        assert.equal(t.clear(), false, 'déjà vide : rien n\'a changé');
    });

    it('le curseur et la sélection restent dans le texte quand le programme le raccourcit', () => {
        type('abcdefgh'); t.select(2, 8);
        t.text = 'abc';
        dispatcher.frame();
        assert.deepEqual(selected(t), [2, 3]);
        assert.equal(t.getSelectedText(), 'c');
    });
});

describe('Champ de texte : souris', () => {
    const text = 'un deux trois\nquatre cinq';

    it('un clic place le curseur à la frontière la plus proche, et donne le focus', () => {
        t.text = text;
        Core.focus = null;
        click(3, 0, 1);
        assert.equal(Core.focus, t);
        assert.equal(t.cursor.position, 3);
        click(3, 0, 6);
        assert.equal(t.cursor.position, 4);
        click(15, 0);
        assert.equal(t.cursor.position, 13, 'après la fin de la ligne');
        click(2, 1);
        assert.equal(t.cursor.position, 16);
        click(2, 2);
        assert.equal(t.cursor.position, 16, 'sous la dernière ligne');
    });

    it('Maj+clic étend la sélection', () => {
        t.text = text;
        click(3, 0);
        dispatcher.keyDown({ key: 'Shift', keyCode: 16, shift: true, ctrl: false, alt: false, meta: false });
        click(7, 0);
        assert.deepEqual(selected(t), [3, 7]);
    });

    it('glisser sélectionne, dans les deux sens, et s\'arrête au relâchement', () => {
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

    it('le glisser continue hors du champ, à chaque image, et le champ défile', () => {
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        clock = 1000;
        down(0, 0);
        dispatcher.pointerMove(150, 500, 1);        // loin sous le champ, hors de lui
        for(let i = 0; i < 4; i++){ clock += 60; dispatcher.frame(); }
        assert.equal(t.scroll, 4);
        assert.equal(t.selection.anchor, 0);
        assert.equal(t.cursor.line, 6, 'la dernière ligne entière visible');
        dispatcher.pointerMove(150, 0, 1);          // au-dessus
        for(let i = 0; i < 2; i++){ clock += 60; dispatcher.frame(); }
        assert.equal(t.scroll, 2);
        assert.equal(t.cursor.line, 2);
    });

    it('relâché hors du champ, le glisser s\'arrête quand même', () => {
        t.text = text;
        down(3, 0);
        dispatcher.pointerMove(900, 900, 1);
        up();                                       // le relâchement va au contrôle survolé : personne
        dispatcher.frame();
        dispatcher.pointerMove(...at(8, 0), 0);
        assert.equal(t.selection.anchor, 3);
        assert.notEqual(t.cursor.position, 8);
    });

    it('double clic : le mot ; triple clic : le paragraphe ; puis de nouveau un clic simple', () => {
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
        assert.equal(t.selection.empty, true, 'deux clics lents ne font pas un double clic');
    });

    it('double clic puis glisser : la sélection s\'étend mot par mot', () => {
        t.text = text;
        clock = 1000;
        click(4, 0);
        clock += 100; down(4, 0);
        dispatcher.pointerMove(...at(10, 0), 1);
        assert.equal(t.getSelectedText(), 'deux trois');
        dispatcher.pointerMove(...at(1, 0), 1);
        assert.equal(t.getSelectedText(), 'un deux');
    });

    it('la molette fait défiler, et laisse la page défiler quand le champ est au bout', () => {
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        dispatcher.pointerMove(...at(1, 1), 0);
        assert.equal(dispatcher.wheel(0, -100), false, 'déjà en haut');
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(t.scroll, 3);
        assert.equal(dispatcher.wheel(0, 100), true);
        assert.equal(t.scroll, 5);
        assert.equal(dispatcher.wheel(0, 100), false, 'déjà en bas');
        t.text = 'court';
        assert.equal(dispatcher.wheel(0, 100), false, 'rien à faire défiler');
    });

    it('la barre de défilement n\'existe que si le texte dépasse, et se fait glisser', () => {
        t.text = 'court';
        dispatcher.frame();
        assert.equal(t.scrollbarRectangle(), null);
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh';
        dispatcher.frame();
        const bar = t.scrollbarRectangle();
        assert.equal(bar.thumbY, bar.y);
        // La zone de la barre : les 10 px à gauche de la bordure droite du champ (page x de 310 à 320).
        dispatcher.pointerMove(315, 130 + bar.y + 2, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(315, 130 + bar.y + bar.height, 1);
        assert.equal(t.scroll, 5);
        dispatcher.pointerMove(315, 50, 1);          // au-dessus du champ, hors de lui
        dispatcher.frame();
        assert.equal(t.scroll, 0);
        up();
        assert.equal(t.selection.empty, true, 'la barre ne touche pas à la sélection');
    });
});

describe('Champ de texte : mise en lignes (point 24)', () => {
    it('un texte remis identique à chaque image n\'est pas remesuré', () => {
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
        assert.ok(measures > 0, 'un texte changé est remesuré');
    });

    it('le champ sans fenêtre garde son texte et ne lève rien', () => {
        const alone = new FactoryText().create(0, 0, 200, 100);
        alone.text = 'abc\ndef';
        alone.insertAtCursor('x');
        alone.moveLine(1);
        assert.equal(alone.text, 'xabc\ndef');
        assert.deepEqual(alone.lines, ['xabc', 'def']);
    });
});

describe('Champ de texte : ce que le répartiteur lui demande', () => {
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

    it('acceptsKey : les touches de saisie, de déplacement et d\'annulation, pas celles du navigateur ni du presse-papiers', () => {
        assert.deepEqual(accepted(t, EDITS), names(EDITS));
        assert.deepEqual(accepted(t, ALWAYS), names(ALWAYS));
        assert.deepEqual(accepted(t, NEVER), []);
    });

    it('acceptsKey sur une seule ligne : Entrée reste au support, le reste ne change pas', () => {
        t.multiline = false;
        assert.deepEqual(names(EDITS.filter(k => !t.acceptsKey(k))), ['Enter']);
        assert.deepEqual(accepted(t, ALWAYS), names(ALWAYS));
        assert.deepEqual(accepted(t, NEVER), []);
    });

    it('acceptsKey en lecture seule : seuls les déplacements, Échap et Ctrl+A', () => {
        t.readonly = true;
        assert.deepEqual(accepted(t, EDITS), []);
        assert.deepEqual(accepted(t, ALWAYS), names(ALWAYS));
        assert.deepEqual(accepted(t, NEVER), []);
    });

    it('acceptsKey dit vrai : une touche refusée ne change ni le texte, ni le curseur, ni la sélection, ni l\'historique', () => {
        // Les touches du presse-papiers agissent ici, par le presse-papiers interne : le support les envoie autrement.
        const clipboard = k => (k.ctrl && ['c', 'x', 'v', 'Insert'].includes(k.key)) || (k.shift && ['Insert', 'Delete'].includes(k.key));
        for(const [readonly, multiline] of [[false, true], [false, false], [true, true]]){
            for(const k of [...EDITS, ...ALWAYS, ...NEVER]){
                if(clipboard(k)) continue;
                scene();
                t.multiline = multiline;
                t.text = multiline ? 'un deux\ntrois quatre\ncinq' : 'un deux trois';
                t.select(4, 6);
                dispatcher.frame();
                t.readonly = readonly;
                const before = JSON.stringify([t.text, t.cursor.position, selected(t), t.canUndo()]);
                const used = dispatcher.keyDown(k);
                const after = JSON.stringify([t.text, t.cursor.position, selected(t), t.canUndo()]);
                assert.equal(used, t.acceptsKey(k), `le répartiteur rend la réponse du champ : ${names([k])}`);
                if(!used) assert.equal(after, before, `touche refusée mais suivie d'effet : ${names([k])} (lecture seule ${readonly}, plusieurs lignes ${multiline})`);
            }
        }
    });

    it('acceptsKey dit vrai : une touche de saisie acceptée change le texte ou l\'historique', () => {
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

    it('mouseCursor : la barre de texte sur le texte, la flèche sur la bordure et la marge', () => {
        t.text = 'abc';
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
        assert.equal(dispatcher.pointerMove(150, 150, 0), 'text', 'le coin du rectangle de texte');
        assert.equal(dispatcher.pointerMove(149, 160, 0), 'default', 'la marge de gauche');
        assert.equal(dispatcher.pointerMove(160, 149, 0), 'default', 'la marge du haut');
        assert.equal(dispatcher.pointerMove(133, 133, 0), 'default', 'la bordure');
        const rect = t.rectangleText();
        assert.equal(dispatcher.pointerMove(150 + rect.width, 150 + rect.height, 0), 'text', 'le coin opposé');
        assert.equal(dispatcher.pointerMove(150 + rect.width + 1, 160, 0), 'default');
        assert.equal(dispatcher.pointerMove(160, 150 + rect.height + 1, 0), 'default');
    });

    it('mouseCursor : la barre de texte en lecture seule aussi ; la flèche sur la barre de défilement', () => {
        t.readonly = true;
        t.text = 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj';
        dispatcher.frame();
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
        const bar = t.scrollbarRectangle();
        // Le champ t commence en (130, 130) dans la page.
        assert.equal(dispatcher.pointerMove(130 + bar.x + 1, 130 + bar.y + 40, 0), 'default');
        assert.equal(t.mouseCursor(), 'default');
        t.customTheme().text.margin.right = 0;
        dispatcher.frame();
        const wide = t.scrollbarRectangle();
        assert.equal(wide.x + 1 - t.Border.left - t.margin.left < t.rectangleText().width, true, 'la barre est dans le rectangle de texte');
        assert.equal(dispatcher.pointerMove(130 + wide.x + 1, 130 + wide.y + 40, 0), 'default', 'même quand la barre recouvre le rectangle de texte');
        assert.equal(dispatcher.pointerMove(160, 160, 0), 'text');
    });

    it('mouseCursor : un champ sans fenêtre ne lève rien', () => {
        assert.equal(new FactoryText().create(0, 0, 200, 100).mouseCursor(), 'default');
    });
});
