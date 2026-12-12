/**
 * Les premiers tests de Control : le Dispatcher, appelé directement.
 *
 * Aucun événement de navigateur, aucun runtime.js : on donne au Dispatcher
 * des positions, des noms de boutons et des touches, comme le ferait
 * n'importe quel adaptateur. Les fenêtres et les contrôles sont réels ; seul
 * le canvas est faux, car PaintCanvas en demande un au document.
 *
 * La scène (coordonnées de page) :
 *   - la fenêtre A en (100, 100), 400 × 300, bordure 10 ;
 *   - dans A, le contrôle c : page de (160, 160) à (260, 240) ;
 *   - la fenêtre B en (300, 150), 300 × 300, au-dessus de A (créée après).
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { DragDropManager } from '../dragdropmanager.js';

// Un faux contexte 2D : toute méthode existe et ne fait rien.
const context = new Proxy({}, { get: (target, key) => key in target ? target[key] : () => undefined });
if(globalThis.document === undefined)
    globalThis.document = {
        body: { appendChild(){}, style: {} },
        createElement(){ return { style: {}, width: 0, height: 0, getContext(){ return context; } }; }
    };

/** Remet Core à zéro : tout y est statique et partagé entre les tests. */
function resetCore(){
    Core.controls.length = 0;
    Object.assign(Core.mouse, { x: 0, y: 0, left: false, middle: false, right: false, middleControl: null });
    Object.assign(Core.mousehover, { control: null, candidate: null });
    Object.assign(Core.modifiers, { shift: false, ctrl: false, alt: false, meta: false, capslock: false, keyCode: 0, key: '', shortcut: '' });
    Object.assign(Core.transformation, { control: null, offsetX: 0, offsetY: 0, resize: false, left: false, top: false, right: false, bottom: false, lock: false });
    DragDropManager.reset();
    Core.focus = null;
}

/** Remplace les méthodes de souris et de clavier d'un contrôle par des espions. */
function spy(control){
    const calls = [];
    for(const name of ['enter', 'leave', 'leftDown', 'leftUp', 'rightDown', 'rightUp', 'middleDown', 'middleUp', 'dragMiddle'])
        control.Mouse[name] = () => calls.push(name);
    control.Mouse.wheel = (dx, dy) => { calls.push(`wheel ${dx} ${dy}`); return control.wheelAnswer; };
    control.Keyboard.keyDown = () => calls.push('keyDown');
    control.Keyboard.keyUp = () => calls.push('keyUp');
    return calls;
}

let A, B, c, calls, dispatcher;
const outside = [5000, 5000];      // hors de toute fenêtre
const inC = [200, 200];
const inA = [200, 120];            // dans A, loin des bords et de c
const inB = [550, 300];            // dans B seulement
const both = [400, 300];           // dans A et dans B

/** Chaque test part d'une scène neuve, construite au début du test lui-même. */
function scene(){
    resetCore();
    A = new FactoryForm().create(100, 100, 400, 300);
    A.id = 'A';
    c = new Factory().create(50, 50, 100, 80);
    c.id = 'c';
    A.add(c);
    B = new FactoryForm().create(300, 150, 300, 300);
    B.id = 'B';
    calls = { A: spy(A), B: spy(B), c: spy(c) };
    dispatcher = new Dispatcher();
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });

describe('Dispatcher : survol', () => {
    it('la fenêtre du dessus gagne, et un enfant gagne sur sa fenêtre', () => {
        dispatcher.pointerMove(...both, null);
        assert.equal(Core.mousehover.control, B);
        dispatcher.pointerMove(...inC, null);
        assert.equal(Core.mousehover.control, c);
        dispatcher.pointerMove(...outside, null);
        assert.equal(Core.mousehover.control, null);
    });

    it('enter et leave ne sont appelés qu\'au changement de contrôle', () => {
        dispatcher.pointerMove(...inB, null);
        dispatcher.pointerMove(inB[0] + 5, inB[1], null);
        dispatcher.pointerMove(...inC, null);
        assert.deepEqual(calls.B, ['enter', 'leave']);
        assert.deepEqual(calls.c, ['enter']);
    });
});

describe('Dispatcher : boutons', () => {
    it('gauche : focus et clic sur le contrôle survolé, relâchement sur lui', () => {
        dispatcher.pointerMove(...inC, null);
        assert.equal(dispatcher.pointerDown('left'), false);
        assert.equal(Core.mouse.left, true);
        assert.equal(Core.focus, c);
        dispatcher.pointerUp('left');
        assert.equal(Core.mouse.left, false);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leftUp']);
    });

    it('droit : focus, saisie de la fenêtre pour la déplacer, puis libération', () => {
        A.canMove = true;
        dispatcher.pointerMove(...inA, null);
        assert.equal(dispatcher.pointerDown('right'), false);
        assert.equal(Core.focus, A);
        assert.equal(Core.transformation.control, A);
        dispatcher.pointerMove(inA[0] + 50, inA[1] + 30, 2);
        assert.deepEqual([A.Inside.x, A.Inside.y], [150, 130]);
        dispatcher.pointerUp('right');
        assert.equal(Core.transformation.control, null);
        assert.deepEqual(calls.A, ['enter', 'rightDown', 'rightUp']);
    });

    it('milieu : renvoie true, et le glisser comme le relâchement vont au contrôle saisi', () => {
        dispatcher.pointerMove(...inC, null);
        assert.equal(dispatcher.pointerDown('middle'), true);
        assert.equal(Core.mouse.middleControl, c);
        dispatcher.pointerMove(...outside, 4);
        dispatcher.pointerUp('middle');
        assert.equal(Core.mouse.middleControl, null);
        assert.deepEqual(calls.c, ['enter', 'middleDown', 'leave', 'dragMiddle', 'middleUp']);
    });

    it('milieu : le glisser va au contrôle saisi, même s\'il laisse le focus à sa fenêtre', () => {
        c.canFocus = false;
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('middle');
        assert.equal(Core.focus, A);
        dispatcher.pointerMove(inC[0] + 10, inC[1], 4);
        dispatcher.pointerUp('middle');
        assert.deepEqual(calls.c, ['enter', 'middleDown', 'dragMiddle', 'middleUp']);
        assert.deepEqual(calls.A, []);
    });

    it('milieu hors de tout contrôle : rien, même pour le contrôle qui a le focus', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerUp('left');
        dispatcher.pointerMove(...outside, null);
        assert.equal(dispatcher.pointerDown('middle'), true);
        dispatcher.pointerMove(outside[0] + 10, outside[1], 4);
        dispatcher.pointerUp('middle');
        assert.equal(Core.focus, c);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leftUp', 'leave']);
    });

    it('un autre bouton (précédent, suivant) ne fait rien', () => {
        dispatcher.pointerMove(...inC, null);
        assert.equal(dispatcher.pointerDown('other'), false);
        dispatcher.pointerUp('other');
        assert.equal(Core.mouse.left, false);
        assert.equal(Core.focus, null);
        assert.deepEqual(calls.c, ['enter']);
    });

    it('l\'appui et le relâchement refont le survol à la position donnée', () => {
        dispatcher.pointerMove(...outside, null);
        dispatcher.pointerDown('left', ...inC);
        assert.equal(Core.focus, c);
        dispatcher.pointerUp('left', ...inA);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leave']);
        assert.deepEqual(calls.A, ['enter', 'leftUp']);
    });

    it('glisser-déposer armé puis relâché sans bouger : un clic', () => {
        c.canDrag = true;
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        assert.equal(Core.dragdrop.armed, true);
        dispatcher.pointerUp('left');
        assert.equal(Core.dragdrop.armed, false);
        assert.equal(Core.dragdrop.control, null);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'leftUp']);
    });
});

describe('Dispatcher : relâchements perdus', () => {
    it('un mouvement sans bouton relâche ce que Control croyait enfoncé', () => {
        A.canMove = true;
        dispatcher.pointerMove(...inA, null);
        dispatcher.pointerDown('right');
        dispatcher.pointerMove(inA[0] + 50, inA[1], 0);
        assert.equal(Core.mouse.right, false);
        assert.equal(Core.transformation.control, null);
        assert.deepEqual([A.Inside.x, A.Inside.y], [100, 100], 'la fenêtre ne bouge pas');
        assert.deepEqual(calls.A, ['enter', 'rightDown', 'rightUp']);
    });

    it('sans information sur les boutons (null), rien n\'est relâché', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(inC[0] + 1, inC[1], null);
        assert.equal(Core.mouse.left, true);
    });

    it('seul le bouton qui manque est relâché', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerDown('middle');
        dispatcher.pointerMove(inC[0] + 1, inC[1], 1);
        assert.equal(Core.mouse.left, true);
        assert.equal(Core.mouse.middle, false);
    });

    it('blur relâche tous les boutons, chacun par son chemin normal', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerDown('middle');
        dispatcher.blur();
        assert.deepEqual([Core.mouse.left, Core.mouse.middle, Core.mouse.right], [false, false, false]);
        assert.equal(Core.mouse.middleControl, null);
        assert.deepEqual(calls.c, ['enter', 'leftDown', 'middleDown', 'leftUp', 'middleUp']);
    });
});

describe('Dispatcher : redimensionnement et curseur', () => {
    it('le curseur suit le bord ou le coin survolé', () => {
        A.canResize = true;
        assert.equal(dispatcher.pointerMove(103, 200, null), 'ew-resize');
        assert.equal(dispatcher.pointerMove(200, 103, null), 'ns-resize');
        assert.equal(dispatcher.pointerMove(103, 103, null), 'nwse-resize');
        assert.equal(dispatcher.pointerMove(497, 103, null), 'nesw-resize');
        assert.equal(dispatcher.pointerMove(...inA, null), 'default');
        // Hors de tout contrôle : le curseur est rendu au support une fois (""), puis laissé tel quel (null).
        assert.equal(dispatcher.pointerMove(...outside, null), '');
        assert.equal(dispatcher.pointerMove(...outside, null), null);
        assert.equal(dispatcher.pointerMove(...inA, null), 'default');
    });

    it('un appui droit sur un bord redimensionne la fenêtre', () => {
        A.canResize = true;
        dispatcher.pointerMove(103, 200, null);
        dispatcher.pointerDown('right');
        assert.equal(Core.transformation.resize, true);
        dispatcher.pointerMove(90, 200, 2);
        assert.deepEqual([A.Inside.x, A.Size.width], [90, 410]);
        dispatcher.pointerUp('right');
        assert.equal(Core.transformation.resize, false);
    });

    it('pendant un redimensionnement verrouillé, le curseur ne change pas (null)', () => {
        A.canResize = true;
        Object.assign(Core.transformation, { control: A, resize: true, lock: true });
        assert.equal(dispatcher.pointerMove(...inA, null), null);
    });
});

describe('Dispatcher : molette', () => {
    it('va au contrôle survolé, et renvoie ce qu\'il répond', () => {
        dispatcher.pointerMove(...inC, null);
        c.wheelAnswer = true;
        assert.equal(dispatcher.wheel(0, -100), true);
        c.wheelAnswer = undefined;
        assert.equal(dispatcher.wheel(0, -100), false, 'seul true compte');
        assert.deepEqual(calls.c, ['enter', 'wheel 0 -100', 'wheel 0 -100']);
    });

    it('hors de tout contrôle, à personne, même au contrôle qui a le focus', () => {
        dispatcher.pointerMove(...outside, null);
        assert.equal(dispatcher.wheel(0, 50), false);
        Core.focus = c;
        c.wheelAnswer = true;
        assert.equal(dispatcher.wheel(0, 50), false);
        assert.deepEqual(calls.c, []);
    });
});

describe('Dispatcher : clavier', () => {
    const keys = (key, more = {}) => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, ...more });

    it('compose le raccourci et prévient le contrôle qui a le focus', () => {
        Core.focus = c;
        dispatcher.keyDown(keys('a', { keyCode: 65, shift: true, ctrl: true }));
        assert.equal(Core.modifiers.shortcut, 'Ctrl+Shift+a');
        assert.equal(Core.modifiers.keyCode, 65);
        dispatcher.keyUp(keys('a', { keyCode: 65 }));
        assert.equal(Core.modifiers.shift, false);
        assert.deepEqual(calls.c, ['keyDown', 'keyUp']);
    });

    it('capslock suit l\'état donné par le support, et ne bouge pas s\'il ne le dit pas', () => {
        dispatcher.keyDown(keys('CapsLock', { capslock: true }));
        dispatcher.keyDown(keys('CapsLock', { capslock: true }));    // la touche tenue se répète
        assert.equal(Core.modifiers.capslock, true);
        dispatcher.keyUp(keys('CapsLock'));
        assert.equal(Core.modifiers.capslock, true);
        dispatcher.keyDown(keys('a', { capslock: false }));
        assert.equal(Core.modifiers.capslock, false);
    });

    it('le raccourci ne répète pas un modificateur, et suit le relâchement', () => {
        dispatcher.keyDown(keys('Shift', { shift: true }));
        assert.equal(Core.modifiers.shortcut, 'Shift');
        dispatcher.keyUp(keys('Shift'));
        assert.equal(Core.modifiers.shortcut, '');
    });

    it('la perte du focus relâche les modificateurs', () => {
        dispatcher.keyDown(keys('Shift', { shift: true, ctrl: true }));
        dispatcher.blur();
        assert.deepEqual([Core.modifiers.shift, Core.modifiers.ctrl, Core.modifiers.shortcut], [false, false, '']);
    });

    it('sans focus, la touche est notée sans erreur', () => {
        dispatcher.keyDown(keys('Enter'));
        assert.equal(Core.modifiers.shortcut, 'Enter');
    });
});

describe('Dispatcher : glisser-déposer d\'un contrôle (point 21)', () => {
    /**
     * Dans A (B est retiré, il couvrirait la boîte) : une boîte qui accepte
     * les dépôts, page (310..460, 260..380), et un contrôle m à glisser,
     * page (130..190, 270..330).
     */
    function dndScene(max){
        Core.controls.splice(Core.controls.indexOf(B), 1);
        const box = new Factory().create(200, 150, 150, 120);
        box.id = 'box';
        box.canDrop = true;
        box.Lineage.setMax(max);
        A.add(box);
        const m = new Factory().create(20, 160, 60, 60);
        m.id = 'm';
        m.canDrag = true;
        m.canMove = true;
        A.add(m);
        return { box, m };
    }
    /** Saisit m, le glisse et le lâche en (x, y). */
    function dragTo(x, y){
        dispatcher.pointerMove(160, 300, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(200, 300, 1);
        dispatcher.pointerMove(x, y, 1);
        dispatcher.pointerUp('left');
    }

    it('lâché sur une cible qui a de la place, il y entre', () => {
        const { box, m } = dndScene(-1);
        dragTo(400, 320);
        assert.equal(m.parent, box);
        assert.ok(box.children.includes(m));
        assert.ok(!A.children.includes(m));
    });

    it('lâché sur une cible pleine, il reste dans son parent, à sa place et à son rang', () => {
        const { box, m } = dndScene(1);
        box.add(new Factory().create(10, 10, 20, 20));
        const before = { rank: A.children.indexOf(m), x: m.Absolute.x, y: m.Absolute.y };
        dragTo(400, 320);
        assert.equal(m.parent, A);
        assert.deepEqual({ rank: A.children.indexOf(m), x: m.Absolute.x, y: m.Absolute.y }, before);
        assert.equal(box.children.length, 1);
    });

    it('lâché sur une cible sans enfant possible (max = 0), il reste dans son parent', () => {
        const { box, m } = dndScene(0);
        dragTo(400, 320);
        assert.equal(m.parent, A);
        assert.ok(A.children.includes(m));
    });

    it('déplacé dans son propre parent plein, il y reste et change de place', () => {
        const { box, m } = dndScene(1);
        box.add(m);
        const before = [m.Absolute.x, m.Absolute.y];
        // m est maintenant dans la boîte : page (330..390, 270..330 environ).
        dispatcher.pointerMove(before[0] + 100 + 10, before[1] + 100 + 10, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(before[0] + 100 + 40, before[1] + 100 + 10, 1);
        dispatcher.pointerMove(before[0] + 100 + 50, before[1] + 100 + 20, 1);
        dispatcher.pointerUp('left');
        assert.equal(m.parent, box);
        assert.notDeepEqual([m.Absolute.x, m.Absolute.y], before);
    });

    it('un contrôle n\'accepte ni lui-même ni un de ses ancêtres', () => {
        const { box, m } = dndScene(-1);
        const inner = new Factory().create(5, 5, 10, 10);
        m.add(inner);
        assert.equal(m.Lineage.accepts(m), false);
        assert.equal(inner.Lineage.accepts(m), false);
        assert.equal(inner.Lineage.accepts(A), false);
        assert.equal(m.Lineage.accepts(box), true);
        assert.equal(inner.Lineage.add(m), false);
        assert.equal(m.parent, A);
    });
});

describe('Fenêtres : fermer, rouvrir, détruire (point 23)', () => {
    const shown = form => form.Paint.canvas.style.display !== 'none';

    it('fermée, elle n\'est plus dans la liste, sa surface est cachée, la souris la traverse', () => {
        A.close();
        assert.ok(!Core.controls.includes(A));
        assert.equal(shown(A), false);
        dispatcher.pointerMove(...inC, null);
        assert.equal(Core.mousehover.control, null);
        dispatcher.pointerMove(...both, null);
        assert.equal(Core.mousehover.control, B);
    });

    it('le focus est libéré s\'il était sur elle ou un de ses enfants, gardé ailleurs', () => {
        Core.focus = c;
        A.close();
        assert.equal(Core.focus, null);
        A.open();
        Core.focus = B;
        A.close();
        assert.equal(Core.focus, B);
    });

    it('le contrôle survolé reçoit leave, et le survol est vide', () => {
        dispatcher.pointerMove(...inC, null);
        A.close();
        assert.equal(Core.mousehover.control, null);
        assert.deepEqual(calls.c, ['enter', 'leave']);
    });

    it('un pan au bouton du milieu se termine : middleUp, puis plus de glisser', () => {
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('middle');
        A.close();
        assert.equal(Core.mouse.middleControl, null);
        dispatcher.pointerMove(inC[0] + 20, inC[1], 4);
        dispatcher.pointerUp('middle');
        assert.deepEqual(calls.c, ['enter', 'middleDown', 'leave', 'middleUp']);
    });

    it('un déplacement au bouton droit s\'arrête', () => {
        A.canMove = true;
        dispatcher.pointerMove(...inA, null);
        dispatcher.pointerDown('right');
        A.close();
        assert.equal(Core.transformation.control, null);
        dispatcher.pointerMove(inA[0] + 50, inA[1] + 30, 2);
        assert.deepEqual([A.Inside.x, A.Inside.y], [100, 100]);
    });

    it('un contrôle glissé revient à sa place, et le glisser-déposer est remis à zéro', () => {
        c.canDrag = true;
        const before = [c.Absolute.x, c.Absolute.y];
        dispatcher.pointerMove(...inC, null);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(inC[0] + 20, inC[1], 1);
        assert.equal(Core.dragdrop.dragging, true);
        A.close();
        assert.equal(Core.dragdrop.control, null);
        assert.equal(Core.dragdrop.dragging, false);
        assert.deepEqual([c.Absolute.x, c.Absolute.y], before);
        assert.equal(c.parent, A);
    });

    it('rouverte, elle revient au premier plan, montrée, atteinte, avec tout son état', () => {
        A.close();
        A.open();
        assert.equal(Core.controls[Core.controls.length - 1], A);
        assert.equal(shown(A), true);
        assert.deepEqual([A.Inside.x, A.Inside.y, A.Size.width, A.Size.height], [100, 100, 400, 300]);
        assert.deepEqual(A.children, [c]);
        dispatcher.pointerMove(...both, null);
        assert.equal(Core.mousehover.control, A, 'au premier plan, devant B');
    });

    it('fermer ou ouvrir deux fois ne change rien', () => {
        A.close();
        A.close();
        assert.equal(Core.controls.filter(f => f === A).length, 0);
        A.open();
        A.open();
        assert.equal(Core.controls.filter(f => f === A).length, 1);
    });

    it('détruite, sa surface est libérée et elle ne peut plus être rouverte', () => {
        A.dispose();
        assert.ok(!Core.controls.includes(A));
        assert.equal(A.Paint.canvas, null);
        assert.throws(() => A.open(), /disposed/);
        A.dispose();
    });

    it('une fenêtre qui se ferme pendant sa mise à jour n\'empêche pas la suivante d\'être dessinée', () => {
        const order = [];
        for(const form of [A, B]){
            form.Paint.clear = () => order.push(form.id + ' clear');
            form.update = () => order.push(form.id + ' update');
            form.draw = () => order.push(form.id + ' draw');
        }
        A.update = () => { order.push('A update'); A.close(); };
        dispatcher.frame();
        assert.deepEqual(order.filter(s => s.startsWith('B')), ['B clear', 'B update', 'B draw']);
    });
});

describe('Fenêtres : être prévenu de la fermeture (point 23, étape 3)', () => {
    const shown = form => form.Paint.canvas.style.display !== 'none';
    /** Note les appels de onClosing et onClosed de A ; closing : la réponse de onClosing. */
    function watch(closing = true){
        const log = [];
        A.onClosing = () => { log.push('closing'); return closing; };
        A.onClosed = () => log.push('closed');
        return log;
    }

    it('onClosing qui refuse : close() renvoie false, la fenêtre reste ouverte, intacte', () => {
        const log = watch(false);
        dispatcher.pointerMove(...inC, null);
        Core.focus = c;
        assert.equal(A.close(), false);
        assert.deepEqual(log, ['closing']);
        assert.ok(Core.controls.includes(A));
        assert.equal(shown(A), true);
        assert.equal(Core.focus, c);
        assert.equal(Core.mousehover.control, c);
        assert.deepEqual(calls.c, ['enter'], 'pas de leave');
    });

    it('onClosing qui accepte : onClosing est appelée fenêtre ouverte, onClosed fenêtre fermée, une fois chacune', () => {
        const seen = [];
        A.onClosing = () => { seen.push(['closing', Core.controls.includes(A), shown(A)]); return true; };
        A.onClosed = () => seen.push(['closed', Core.controls.includes(A), shown(A)]);
        Core.focus = c;
        assert.equal(A.close(), true);
        assert.deepEqual(seen, [['closing', true, true], ['closed', false, false]]);
        assert.equal(Core.focus, null, 'déjà libéré quand onClosed est appelée');
    });

    it('seul un false explicite refuse : un onClosing qui ne renvoie rien laisse fermer', () => {
        A.onClosing = () => {};
        assert.equal(A.close(), true);
        assert.ok(!Core.controls.includes(A));
    });

    it('déjà fermée : close() renvoie false, sans aucun appel', () => {
        A.close();
        const log = watch();
        assert.equal(A.close(), false);
        assert.deepEqual(log, []);
    });

    it('dispose() ne demande pas : onClosing jamais, onClosed seulement si elle était ouverte', () => {
        const log = watch(false);
        A.dispose();
        assert.deepEqual(log, ['closed']);
        assert.ok(!Core.controls.includes(A));
        const logB = [];
        B.close();
        B.onClosing = () => { logB.push('closing'); return true; };
        B.onClosed = () => logB.push('closed');
        B.dispose();
        assert.deepEqual(logB, []);
    });

    it('close() appelé depuis onClosing est ignoré : pas de boucle', () => {
        const log = [];
        A.onClosing = () => { log.push('closing'); log.push(A.close()); return true; };
        A.onClosed = () => log.push('closed');
        assert.equal(A.close(), true);
        assert.deepEqual(log, ['closing', false, 'closed']);
    });

    it('dispose() appelé depuis onClosing ferme la fenêtre une seule fois', () => {
        const log = [];
        A.onClosing = () => { log.push('closing'); A.dispose(); return true; };
        A.onClosed = () => log.push('closed');
        assert.equal(A.close(), false, 'déjà fermée par dispose');
        assert.deepEqual(log, ['closing', 'closed']);
        assert.ok(!Core.controls.includes(A));
        assert.equal(A.Paint.canvas, null);
    });

    it('open() appelé depuis onClosed rouvre la fenêtre', () => {
        A.onClosed = () => A.open();
        assert.equal(A.close(), true);
        assert.equal(Core.controls[Core.controls.length - 1], A);
        assert.equal(shown(A), true);
    });

    it('open() appelé depuis onClosed pendant dispose() lève une erreur, et la surface est quand même libérée', () => {
        A.onClosed = () => A.open();
        assert.throws(() => A.dispose(), /disposed/);
        assert.ok(!Core.controls.includes(A));
        assert.equal(A.Paint.canvas, null);
    });

    it('onClosing qui lève une erreur : la fenêtre reste ouverte, et un close() suivant marche', () => {
        A.onClosing = () => { throw new Error('refus'); };
        assert.throws(() => A.close(), /refus/);
        assert.ok(Core.controls.includes(A));
        A.onClosing = () => true;
        assert.equal(A.close(), true);
        assert.ok(!Core.controls.includes(A));
    });
});

describe('Contrôles : supprimer avec dispose(), déplacer avec remove() (point 23)', () => {
    /** Un contrôle d dans c : page (180..210, 180..210). */
    function withChild(){
        const d = new Factory().create(10, 10, 30, 30);
        d.id = 'd';
        c.add(d);
        calls.d = spy(d);
        return d;
    }
    const inD = [195, 195];

    it('focus sur le contrôle supprimé : libéré, et il ne reçoit plus les touches', () => {
        Core.focus = c;
        c.dispose();
        dispatcher.keyDown({ key: 'x', keyCode: 88, shift: false, ctrl: false, alt: false, meta: false });
        assert.equal(Core.focus, null);
        assert.deepEqual(calls.c, []);
    });

    it('focus sur un descendant du contrôle supprimé : libéré aussi', () => {
        const d = withChild();
        Core.focus = d;
        c.dispose();
        assert.equal(Core.focus, null);
    });

    it('focus ailleurs : gardé', () => {
        Core.focus = B;
        c.dispose();
        assert.equal(Core.focus, B);
    });

    it('un descendant survolé reçoit leave, et le survol est vide', () => {
        withChild();
        dispatcher.pointerMove(...inD, null);
        c.dispose();
        assert.equal(Core.mousehover.control, null);
        assert.deepEqual(calls.d, ['enter', 'leave']);
    });

    it('un pan du milieu sur un descendant se termine, puis plus de glisser', () => {
        withChild();
        dispatcher.pointerMove(...inD, null);
        dispatcher.pointerDown('middle');
        c.dispose();
        dispatcher.pointerMove(inD[0] + 30, inD[1], 4);
        dispatcher.pointerUp('middle');
        assert.deepEqual(calls.d, ['enter', 'middleDown', 'leave', 'middleUp']);
    });

    it('le contrôle supprimé quitte son parent', () => {
        c.dispose();
        assert.equal(c.parent, null);
        assert.ok(!A.children.includes(c));
    });

    it('remove ne fait que déplacer : le contrôle garde le focus en changeant de parent', () => {
        Core.focus = c;
        A.remove(c);
        B.add(c);
        assert.equal(Core.focus, c);
        assert.equal(c.parent, B);
    });

    it('la fenêtre, à sa fermeture, libère toujours ses descendants', () => {
        const d = withChild();
        Core.focus = d;
        A.close();
        assert.equal(Core.focus, null);
    });
});

describe('Contrôles hors de toute fenêtre : contains (point 24)', () => {
    it('jamais ajouté : aucun point, sans erreur', () => {
        const lone = new Factory().create(10, 10, 50, 50);
        assert.equal(lone.contains(20, 20), false);
        Object.assign(Core.mouse, { x: 20, y: 20 });
        assert.equal(lone.containsMouse(), false);
    });

    it('retiré par remove : aucun point, ni pour lui ni pour ses descendants', () => {
        const d = new Factory().create(10, 10, 30, 30);
        c.add(d);
        assert.equal(c.contains(...inC), true);
        assert.equal(d.contains(195, 195), true);
        A.remove(c);
        assert.equal(c.contains(...inC), false);
        assert.equal(d.contains(195, 195), false);
    });

    it('supprimé par dispose : aucun point', () => {
        c.dispose();
        assert.equal(c.contains(...inC), false);
    });

    it('remis dans une autre fenêtre : il répond selon sa nouvelle place', () => {
        A.remove(c);
        B.add(c);
        assert.equal(c.form, B);
        assert.equal(c.contains(410, 250), true);
        assert.equal(c.contains(...inC), false);
    });

    it('une fenêtre et un contrôle affiché répondent comme avant', () => {
        assert.equal(A.contains(...inA), true);
        assert.equal(A.contains(...outside), false);
        assert.equal(c.contains(...inC), true);
        assert.equal(c.contains(...inA), false);
    });
});

describe('Dispatcher : dépôt venu du support', () => {
    /** Note les crochets Drop d'un contrôle ; drop note aussi le texte reçu. */
    function hooks(control, log){
        control.Drop.enter = () => log.push(control.id + ' enter');
        control.Drop.over = () => log.push(control.id + ' over');
        control.Drop.leave = () => log.push(control.id + ' leave');
        control.Drop.drop = () => log.push(control.id + ' drop ' + Core.dragdrop.data.text);
    }

    it('drop met à jour la position, remet le texte à la cible, puis l\'oublie', () => {
        const log = [];
        A.id = 'A'; c.id = 'c'; c.canDrop = true;
        hooks(c, log);
        dispatcher.drop(...inC, { text: 'bonjour', files: [] });
        assert.deepEqual([Core.mouse.x, Core.mouse.y], inC);
        assert.equal(Core.mousehover.control, c);
        assert.deepEqual(log, ['c enter', 'c drop bonjour']);
        assert.equal(Core.dragdrop.data.text, '');
        assert.equal(Core.dragdrop.target, null);
    });

    it('la cible est prévenue quand le glisser arrive, bouge, change de cible et quitte le support', () => {
        const log = [];
        A.id = 'A'; c.id = 'c'; A.canDrop = true; c.canDrop = true;
        hooks(A, log); hooks(c, log);
        dispatcher.dropEnter(...inA);
        dispatcher.dropOver(...inA);
        dispatcher.dropOver(...inC);
        dispatcher.dropOver(...outside);
        dispatcher.dropOver(...inC);
        dispatcher.dropLeave();
        assert.deepEqual(log, ['A enter', 'A over', 'A over', 'A leave', 'c enter', 'c over', 'c leave', 'c enter', 'c over', 'c leave']);
    });

    it('sans cible sous la souris, le dépôt ne prévient personne', () => {
        const log = [];
        hooks(A, log); hooks(c, log);
        dispatcher.dropOver(...inC);
        dispatcher.drop(...inC, { text: 'perdu', files: [] });
        assert.deepEqual(log, []);
        assert.equal(Core.dragdrop.data.text, '');
    });

    it('drop sans données lisibles (null) garde les données précédentes', () => {
        dispatcher.drop(...inC, null);
        assert.equal(Core.dragdrop.data.text, '');
    });
});

describe('Dispatcher : image', () => {
    it('frame efface, met à jour puis dessine chaque fenêtre, dans l\'ordre', () => {
        const order = [];
        for(const form of [A, B]){
            form.Paint.clear = () => order.push(form.id + ' clear');
            form.update = () => order.push(form.id + ' update');
            form.draw = () => order.push(form.id + ' draw');
        }
        dispatcher.frame();
        assert.deepEqual(order, ['A clear', 'A update', 'A draw', 'B clear', 'B update', 'B draw']);
    });
});
