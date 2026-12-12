/**
 * Les défauts trouvés à la relecture de Control (12 décembre 2026), chacun avec l'essai qui l'avait montré :
 * le texte enrichi rempli hors d'une fenêtre, le dessin du contrôle glissé, le dépôt au-dessus d'un enfant
 * déplaçable, le clic gauche pendant un déplacement, les thèmes qui échouaient en silence, l'état du
 * contexte après un dessin, et Move.toIn sans parent.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { DragDropManager } from '../dragdropmanager.js';
import { Theme, Themes } from '../theme.js';
import { PaintCanvas } from '../paint.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';

// Un faux contexte 2D : il garde les valeurs qu'on lui donne, mesure 10 px par caractère, et ne dessine rien.
function fakeContext(){
    return new Proxy({ font: '10px sans-serif', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1,
        measureText: text => ({ width: text.length * 10 }), getLineDash: () => [] },
        { get: (target, key) => key in target ? target[key] : () => undefined });
}
const savedDocument = globalThis.document;
globalThis.document = {
    body: { appendChild(){}, style: {} },
    createElement(){ const context = fakeContext(); return { style: {}, width: 0, height: 0, getContext(){ return context; } }; }
};
if(savedDocument !== undefined) globalThis.document = savedDocument;

const factory = new Factory();
let dispatcher;
beforeEach(() => {
    Core.controls.length = 0;
    Object.assign(Core.mouse, { x: 0, y: 0, left: false, middle: false, right: false, middleControl: null });
    Object.assign(Core.mousehover, { control: null, candidate: null });
    Object.assign(Core.transformation, { control: null, offsetX: 0, offsetY: 0, resize: false, left: false, top: false, right: false, bottom: false, lock: false });
    DragDropManager.reset();
    Core.focus = null;
    dispatcher = new Dispatcher();
});

function make(id, x, y, width, height, flags = {}){
    const control = factory.create(x, y, width, height);
    control.id = id;
    Object.assign(control, flags);
    return control;
}
/** Compte les dessins d'un contrôle : { all, tinted }. */
function count(control){
    const counts = { all: 0, tinted: 0 };
    const draw = control.Draw.draw.bind(control.Draw);
    const drawDrag = control.Draw.drawDrag.bind(control.Draw);
    control.Draw.draw = () => { counts.all++; draw(); };
    control.Draw.drawDrag = () => { counts.tinted++; drawDrag(); };
    return counts;
}

describe('Relecture : glisser-déposer', () => {
    it('le contrôle glissé est dessiné une fois par image, et teinté seulement pendant le glisser', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const item = make('item', 400, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(item);
        const counts = count(item);
        dispatcher.pointerMove(420, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.frame();
        assert.deepEqual(counts, { all: 1, tinted: 0 });       // appui sans mouvement
        dispatcher.pointerMove(300, 150, 1);
        counts.all = 0;
        dispatcher.frame();
        assert.deepEqual(counts, { all: 1, tinted: 1 });       // glisser en cours
        const other = new FactoryForm().create(900, 0, 100, 100);
        counts.all = 0; counts.tinted = 0;
        dispatcher.frame();
        assert.deepEqual(counts, { all: 1, tinted: 1 });       // une autre fenêtre ne le redessine pas
        other.dispose();
        dispatcher.pointerUp('left');
    });

    it('un contrôle se dépose dans un conteneur même au-dessus d\'un enfant déplaçable', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const box = make('box', 100, 100, 300, 300, { canDrop: true });
        form.add(box);
        box.add(make('child', 10, 10, 200, 200, { canMove: true }));
        const item = make('item', 500, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(item);
        dispatcher.pointerMove(520, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(400, 200, 1);
        dispatcher.pointerMove(200, 200, 1);
        assert.equal(Core.dragdrop.target, box);
        dispatcher.pointerUp('left');
        assert.equal(item.parent, box);
    });

    it('le contrôle glissé et la cible sont prévenus : enter, over, leave, puis drop', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const box = make('box', 100, 100, 200, 200, { canDrop: true });
        const other = make('other', 100, 350, 200, 200, { canDrop: true });
        const item = make('item', 500, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(box); form.add(other); form.add(item);
        const log = [];
        for(const control of [box, other, item])
            for(const name of ['enter', 'over', 'leave', 'drop']){
                control.Drag[name] = () => log.push(control.id + ' Drag.' + name);
                control.Drop[name] = () => log.push(control.id + ' Drop.' + name);
            }
        dispatcher.pointerMove(520, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(480, 120, 1);          // dans la fenêtre, hors de toute cible
        dispatcher.pointerMove(200, 200, 1);          // dans box
        dispatcher.pointerMove(200, 450, 1);          // dans other
        dispatcher.pointerUp('left');
        assert.deepEqual(log, [
            'item Drag.enter', 'box Drop.enter', 'item Drag.over', 'box Drop.over',
            'item Drag.leave', 'box Drop.leave', 'item Drag.enter', 'other Drop.enter', 'item Drag.over', 'other Drop.over',
            'item Drag.drop', 'other Drop.drop'
        ]);
        assert.equal(item.parent, other);
    });

    it('un glisser refusé prévient la cible qu\'il la quitte', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const box = make('box', 100, 100, 200, 200, { canDrop: true });
        const item = make('item', 500, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(box); form.add(item);
        const log = [];
        box.Drop.validate = () => false;
        box.Drop.leave = () => log.push('box leave');
        box.Drop.drop = () => log.push('box drop');
        dispatcher.pointerMove(520, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(200, 200, 1);
        dispatcher.pointerUp('left');
        assert.deepEqual(log, ['box leave']);
        assert.equal(item.parent, form);
    });

    it('un clic gauche n\'arrête pas un déplacement fait au bouton droit', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const control = make('c', 100, 100, 100, 100, { canMove: true });
        form.add(control);
        dispatcher.pointerMove(150, 150, 0);
        dispatcher.pointerDown('right');
        dispatcher.pointerMove(160, 160, 2);
        dispatcher.pointerDown('left');
        dispatcher.pointerUp('left');
        assert.equal(Core.transformation.control, control);
        dispatcher.pointerMove(200, 200, 2);
        assert.deepEqual([control.Absolute.x, control.Absolute.y], [160, 160]);    // la fenêtre a 10 px de bordure
        dispatcher.pointerUp('right');
        assert.equal(Core.transformation.control, null);
    });
});

describe('Relecture : texte enrichi', () => {
    it('un texte inséré avant d\'être posé dans une fenêtre est mesuré une fois la fenêtre là', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const editor = new FactoryRichText().create(20, 20, 400, 300);
        editor.insertAtCursor('Bonjour le monde');
        assert.equal(editor.layoutLines[0].width, 0);
        form.add(editor);
        editor.layout();
        assert.ok(editor.layoutLines[0].width > 0);
        const posed = new FactoryRichText().create(20, 20, 400, 300);
        form.add(posed);
        posed.insertAtCursor('Bonjour le monde');
        assert.equal(editor.layoutLines[0].width, posed.layoutLines[0].width);
    });
});

describe('Relecture : thèmes', () => {
    it('un nom inconnu rend null, un nom déjà pris lève une erreur', () => {
        assert.equal(Themes.get('relecture-inconnu'), null);
        assert.equal(Themes.has('relecture-inconnu'), false);
        const first = Themes.add(new Theme('relecture-bleu'));
        assert.equal(Themes.get('relecture-bleu'), first);
        assert.throws(() => Themes.add(new Theme('relecture-bleu')), /already exists/);
        assert.equal(Themes.get('relecture-bleu'), first);
    });

    it('remove retire un thème partagé, mais pas celui par défaut', () => {
        Themes.add(new Theme('relecture-rouge'));
        assert.equal(Themes.remove('relecture-rouge'), true);
        assert.equal(Themes.remove('relecture-rouge'), false);
        assert.equal(Themes.has('relecture-rouge'), false);
        assert.throws(() => Themes.remove(Themes.default.name), /default/);
        assert.equal(Themes.get(Themes.default.name), Themes.default);
    });

    it('un thème posé refuse une base inconnue, sans rien changer', () => {
        const theme = Themes.default.derive();
        theme.background.color = '#123456';
        const json = theme.toJSON();
        json.base = 'relecture-absente';
        json.background.color = '#654321';
        assert.throws(() => theme.fromJSON(json), /unknown base/);
        assert.equal(theme.background.color, '#123456');
        assert.equal(theme.base, Themes.default);
    });
});

describe('Relecture : dessin et déplacement', () => {
    it('strokeRectangle, drawLine et drawText rendent le contexte comme ils l\'ont trouvé', () => {
        const paint = new PaintCanvas(0, 0, 100, 100);
        const context = paint.context;
        context.strokeStyle = '#111111'; context.lineWidth = 3; context.fillStyle = '#222222'; context.font = '9px serif';
        paint.strokeRectangle(0, 0, 10, 10, '#ff0000', 5);
        paint.drawLine(0, 0, 10, 10, '#00ff00', 7);
        paint.drawText(0, 0, 'abc', { family: 'Arial', size: 20, style: 'bold', color: '#0000ff' });
        assert.deepEqual([context.strokeStyle, context.lineWidth, context.fillStyle, context.font], ['#111111', 3, '#222222', '9px serif']);
    });

    it('Move.toIn sans parent place le contrôle comme Move.to', () => {
        const control = make('seul', 0, 0, 10, 10);
        control.Move.toIn(5, 7);
        assert.deepEqual([control.Absolute.x, control.Absolute.y, control.Inside.x, control.Inside.y], [5, 7, 5, 7]);
    });
});
