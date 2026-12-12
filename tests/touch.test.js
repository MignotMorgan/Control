/**
 * Le doigt, vu du répartiteur : l'appui long qui vaut le bouton droit, les bords plus faciles
 * à saisir, le geste interrompu. Sans navigateur : c'est runtime.test.js qui vérifie les événements.
 *
 * La fenêtre est en (100, 50), 600 × 400, bords de 10. Dans la page, le contrôle c est en (210, 160), 200 × 160.
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { createForm, createControl, box } from './helpers.js';

let form, c, calls, dispatcher;
function scene(){
    form = createForm();
    c = createControl(form, 'c', 100, 100, 200, 160);
    calls = [];
    for(const name of ['leftDown', 'leftUp', 'rightDown', 'rightUp', 'leave']) c.Mouse[name] = () => calls.push(name);
    dispatcher = new Dispatcher();
}
const it = (name, fn) => nodeIt(name, () => { scene(); fn(); });
/** Un doigt posé en (x, y) assez longtemps. */
function hold(x, y){
    dispatcher.pointerDown('left', x, y);
    return dispatcher.longPress();
}
const slide = (x, y) => dispatcher.pointerMove(x, y, 2);

describe('Appui long : déplacer', () => {
    it('le contrôle suit le doigt', () => {
        c.canMove = true;
        assert.equal(hold(310, 240), true);
        slide(330, 250);
        assert.deepEqual(box(c), [130, 120, 200, 160]);
        assert.deepEqual(calls, ['leftDown', 'leftUp', 'rightDown']);
    });

    it('un contrôle qui ne se déplace pas fait déplacer sa fenêtre', () => {
        form.canMove = true;
        hold(310, 240); slide(330, 250);
        assert.deepEqual([form.Inside.x, form.Inside.y], [120, 60]);
    });

    it('un contrôle à glisser-déposer ne reçoit ni clic ni dépôt, et se déplace', () => {
        c.canMove = true; c.canDrag = true; form.canDrop = true;
        assert.equal(hold(310, 240), true);
        assert.deepEqual([calls, Core.dragdrop.control], [['rightDown'], null]);
        slide(330, 250); dispatcher.pointerUp('right', 330, 250);
        assert.deepEqual(box(c), [130, 120, 200, 160]);
        assert.deepEqual(calls, ['rightDown', 'rightUp']);
    });

    it('rien ne change hors de tout contrôle, sans appui, ou pendant un glisser-déposer', () => {
        assert.equal(dispatcher.longPress(), false);
        assert.equal(hold(5000, 5000), false);
        assert.equal(Core.mouse.left, true);
        dispatcher.pointerUp('left');
        c.canDrag = true;
        dispatcher.pointerDown('left', 310, 240); dispatcher.pointerMove(330, 240, 1);
        assert.equal(dispatcher.longPress(), false);
        assert.deepEqual([Core.dragdrop.dragging, Core.mouse.right], [true, false]);
    });
});

describe('Appui long : redimensionner', () => {
    it('le bord se saisit à 20 pixels, et garde sa distance au doigt', () => {
        c.canResize = true;
        hold(395, 240);                       // le bord droit est en 410
        assert.equal(Core.transformation.resize, true);
        slide(395, 240);
        assert.deepEqual(box(c), [110, 110, 200, 160], 'sans mouvement, rien ne saute');
        slide(425, 240);
        assert.deepEqual(box(c), [110, 110, 230, 160]);
    });

    it('les quatre bords', () => {
        for(const [x, y, expected] of [[225, 240, [120, 110, 190, 160]], [395, 240, [110, 110, 210, 160]], [310, 175, [110, 115, 200, 155]], [310, 305, [110, 110, 200, 165]]]){
            scene(); c.canResize = true;
            hold(x, y); slide(x + 10, y + 5);
            assert.deepEqual(box(c), expected);
        }
    });

    it('la fenêtre aussi, par un coin', () => {
        form.canResize = true;
        hold(112, 62); slide(102, 57);
        assert.deepEqual([form.Inside.x, form.Inside.y, form.Size.width, form.Size.height], [90, 45, 610, 405]);
        scene(); form.canResize = true;
        hold(688, 438); slide(698, 443);
        assert.deepEqual([form.Inside.x, form.Inside.y, form.Size.width, form.Size.height], [100, 50, 610, 405]);
    });

    it('un petit contrôle garde un milieu par où le déplacer', () => {
        const small = createControl(form, 'small', 400, 100, 40, 40, { canMove: true, canResize: true });
        hold(530, 180);
        assert.deepEqual([Core.transformation.control, Core.transformation.resize], [small, false]);
    });

    it('la souris garde son bord de 5 pixels, et le bord vient sous elle, même après un appui long', () => {
        c.canResize = true;
        hold(395, 240); dispatcher.pointerUp('right', 395, 240);
        dispatcher.pointerMove(395, 240, 0);
        assert.equal(Core.transformation.right, false);
        dispatcher.pointerDown('right', 407, 240); slide(420, 240);
        assert.deepEqual(box(c), [110, 110, 210, 160]);
    });
});

describe('Geste interrompu et doigt levé', () => {
    it('un contrôle saisi mais pas encore glissé ne reçoit pas de clic', () => {
        c.canDrag = true;
        dispatcher.pointerDown('left', 310, 240); dispatcher.pointerCancel();
        assert.deepEqual([calls, Core.mouse.left, Core.dragdrop.control], [[], false, null]);
    });

    it('un contrôle retiré pendant qu\'on le glisse ne revient pas', () => {
        c.canDrag = true;
        dispatcher.pointerDown('left', 310, 240); dispatcher.pointerMove(330, 240, 1);
        form.Lineage.remove(c);
        dispatcher.pointerCancel();
        assert.deepEqual([c.form, Core.dragdrop.control, Core.mouse.left], [null, null, false]);
    });

    it('pointerLeave : le contrôle survolé est quitté une seule fois', () => {
        dispatcher.pointerMove(310, 240, 0);
        dispatcher.pointerLeave(); dispatcher.pointerLeave();
        assert.deepEqual([calls, Core.mousehover.control], [['leave'], null]);
    });
});
