/**
 * The defects found when reviewing Control (12 December 2026), each with the test that had shown it:
 * the rich text filled outside a window, the drawing of the dragged control, the drop above a child that can
 * be moved, the left click during a move, the themes that failed silently, the state of the
 * context after a drawing, and Move.toIn without a parent.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { Dispatcher } from '../dispatcher.js';
import { Theme, Themes } from '../theme.js';
import { PaintCanvas } from '../paint.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';

// A fake 2D context: it keeps the values it is given, measures 10 px per character, and draws nothing.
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
    Core.reset();
    dispatcher = new Dispatcher();
});

function make(id, x, y, width, height, flags = {}){
    const control = factory.create(x, y, width, height);
    control.id = id;
    Object.assign(control, flags);
    return control;
}
/** Counts the drawings of a control: { all, tinted }. */
function count(control){
    const counts = { all: 0, tinted: 0 };
    const draw = control.drawing.draw.bind(control.drawing);
    const drawDrag = control.drawing.drawDrag.bind(control.drawing);
    control.drawing.draw = () => { counts.all++; draw(); };
    control.drawing.drawDrag = () => { counts.tinted++; drawDrag(); };
    return counts;
}

describe('Review: drag and drop', () => {
    it('the dragged control is drawn once per frame, and tinted only during the drag', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const item = make('item', 400, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(item);
        const counts = count(item);
        dispatcher.pointerMove(420, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.frame();
        assert.deepEqual(counts, { all: 1, tinted: 0 });       // press without a move
        dispatcher.pointerMove(300, 150, 1);
        counts.all = 0;
        dispatcher.frame();
        assert.deepEqual(counts, { all: 1, tinted: 1 });       // drag in progress
        const other = new FactoryForm().create(900, 0, 100, 100);
        counts.all = 0; counts.tinted = 0;
        dispatcher.frame();
        assert.deepEqual(counts, { all: 1, tinted: 1 });       // another window does not draw it again
        other.dispose();
        dispatcher.pointerUp('left');
    });

    it('a control drops into a container even above a child that can be moved', () => {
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

    it('the dragged control and the target are told: enter, over, leave, then drop', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const box = make('box', 100, 100, 200, 200, { canDrop: true });
        const other = make('other', 100, 350, 200, 200, { canDrop: true });
        const item = make('item', 500, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(box); form.add(other); form.add(item);
        const log = [];
        for(const control of [box, other, item])
            for(const name of ['enter', 'over', 'leave', 'drop']){
                control.drag[name] = () => log.push(control.id + ' Drag.' + name);
                control.drop[name] = () => log.push(control.id + ' Drop.' + name);
            }
        dispatcher.pointerMove(520, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(480, 120, 1);          // in the window, outside every target
        dispatcher.pointerMove(200, 200, 1);          // in box
        dispatcher.pointerMove(200, 450, 1);          // in other
        dispatcher.pointerUp('left');
        assert.deepEqual(log, [
            'item Drag.enter', 'box Drop.enter', 'item Drag.over', 'box Drop.over',
            'item Drag.leave', 'box Drop.leave', 'item Drag.enter', 'other Drop.enter', 'item Drag.over', 'other Drop.over',
            'item Drag.drop', 'other Drop.drop'
        ]);
        assert.equal(item.parent, other);
    });

    it('a refused drag tells the target that it leaves it', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const box = make('box', 100, 100, 200, 200, { canDrop: true });
        const item = make('item', 500, 100, 50, 50, { canMove: true, canDrag: true });
        form.add(box); form.add(item);
        const log = [];
        box.drop.validate = () => false;
        box.drop.leave = () => log.push('box leave');
        box.drop.drop = () => log.push('box drop');
        dispatcher.pointerMove(520, 120, 0);
        dispatcher.pointerDown('left');
        dispatcher.pointerMove(200, 200, 1);
        dispatcher.pointerUp('left');
        assert.deepEqual(log, ['box leave']);
        assert.equal(item.parent, form);
    });

    it('a left click does not stop a move made with the right button', () => {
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
        assert.deepEqual([control.absolute.x, control.absolute.y], [160, 160]);    // the window has a 10 px border
        dispatcher.pointerUp('right');
        assert.equal(Core.transformation.control, null);
    });
});

describe('Review: rich text', () => {
    it('a text inserted before being placed in a window is measured once the window is there', () => {
        const form = new FactoryForm().create(0, 0, 800, 600);
        const editor = new FactoryRichText().create(20, 20, 400, 300);
        editor.insertAtCursor('Hello everybody');
        assert.equal(editor.layoutLines[0].width, 0);
        form.add(editor);
        editor.layout();
        assert.ok(editor.layoutLines[0].width > 0);
        const posed = new FactoryRichText().create(20, 20, 400, 300);
        form.add(posed);
        posed.insertAtCursor('Hello everybody');
        assert.equal(editor.layoutLines[0].width, posed.layoutLines[0].width);
    });
});

describe('Review: themes', () => {
    it('an unknown name returns null, a name already taken throws', () => {
        assert.equal(Themes.get('review-unknown'), null);
        assert.equal(Themes.has('review-unknown'), false);
        const first = Themes.add(new Theme('review-bleu'));
        assert.equal(Themes.get('review-bleu'), first);
        assert.throws(() => Themes.add(new Theme('review-bleu')), /already exists/);
        assert.equal(Themes.get('review-bleu'), first);
    });

    it('remove removes a shared theme, but not the default one', () => {
        Themes.add(new Theme('review-rouge'));
        assert.equal(Themes.remove('review-rouge'), true);
        assert.equal(Themes.remove('review-rouge'), false);
        assert.equal(Themes.has('review-rouge'), false);
        assert.throws(() => Themes.remove(Themes.default.name), /default/);
        assert.equal(Themes.get(Themes.default.name), Themes.default);
    });

    it('a theme laid over another refuses an unknown base, without changing anything', () => {
        const theme = Themes.default.derive();
        theme.background.color = '#123456';
        const json = theme.toJSON();
        json.base = 'review-missing';
        json.background.color = '#654321';
        assert.throws(() => theme.fromJSON(json), /unknown base/);
        assert.equal(theme.background.color, '#123456');
        assert.equal(theme.base, Themes.default);
    });
});

describe('Review: drawing and moving', () => {
    it('strokeRectangle, drawLine and drawText leave the context as they found it', () => {
        const paint = new PaintCanvas(0, 0, 100, 100);
        const context = paint.context;
        context.strokeStyle = '#111111'; context.lineWidth = 3; context.fillStyle = '#222222'; context.font = '9px serif';
        paint.strokeRectangle(0, 0, 10, 10, '#ff0000', 5);
        paint.drawLine(0, 0, 10, 10, '#00ff00', 7);
        paint.drawText(0, 0, 'abc', { family: 'Arial', size: 20, style: 'bold', color: '#0000ff' });
        assert.deepEqual([context.strokeStyle, context.lineWidth, context.fillStyle, context.font], ['#111111', 3, '#222222', '9px serif']);
    });

    it('Move.toIn without a parent places the control like Move.to', () => {
        const control = make('seul', 0, 0, 10, 10);
        control.move.toIn(5, 7);
        assert.deepEqual([control.absolute.x, control.absolute.y, control.inside.x, control.inside.y], [5, 7, 5, 7]);
    });
});
