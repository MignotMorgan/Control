/** The standard window (ControlWindow): its title bar, its buttons, and the left button that moves and resizes it. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { PaintRecorder, createForm, createControl, box, ids } from './helpers.js';

class FactoryWindowRecorder extends FactoryWindow {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), 400 × 300; its title bar is 32 high. Its buttons are 46 wide: close from x = 453, maximise from 407.
let w, dispatcher;
function scene(flags = {}){
    Core.reset();
    delete Core.area;
    w = Object.assign(new FactoryWindowRecorder().create(100, 50, 400, 300), { id: 'w', title: 'Title' }, flags);
    dispatcher = new Dispatcher();
}
const place = control => [control.inside.x, control.inside.y, control.size.width, control.size.height];
const TITLE = [200, 60], CLOSE = [470, 60], MAXIMIZE = [420, 60], CONTENT = [300, 200];
function click(at){ dispatcher.pointerDown('left', ...at); dispatcher.pointerUp('left', ...at); }
function drag(button, from, to){
    dispatcher.pointerDown(button, ...from);
    dispatcher.pointerMove(...to, button === 'left' ? 1 : 2);
    dispatcher.pointerUp(button, ...to);
}
const realNow = Date.now;

describe('ControlWindow: the left button', () => {
    it('the title bar moves the window, until the release', () => {
        scene();
        dispatcher.pointerDown('left', ...TITLE);
        dispatcher.pointerMove(230, 100, 1);
        assert.deepEqual(place(w), [130, 90, 400, 300]);
        dispatcher.pointerUp('left', 230, 100);
        dispatcher.pointerMove(300, 300, 0);
        assert.deepEqual(place(w), [130, 90, 400, 300]);
        assert.equal(Core.transformation.control, null);
    });
    it('the content does not move it; the right button still moves it from anywhere', () => {
        scene();
        drag('left', CONTENT, [350, 260]);
        assert.deepEqual(place(w), [100, 50, 400, 300]);
        drag('right', CONTENT, [350, 260]);
        assert.deepEqual(place(w), [150, 110, 400, 300]);
    });
    it('an edge resizes it, even under a control that fills it, and shows its cursor', () => {
        scene();
        const fill = createControl(w, 'fill', 0, 0, 10, 10, { dock: 'fill' });
        dispatcher.frame();
        assert.deepEqual(box(fill), [1, 32, 398, 267]);
        assert.equal(dispatcher.pointerMove(497, 200, 0), 'ew-resize');
        assert.equal(Core.mousehover.control, w);
        // As for any control, the grabbed edge comes under the mouse.
        drag('left', [497, 200], [547, 200]);
        assert.deepEqual(place(w), [100, 50, 447, 300]);
        dispatcher.pointerMove(300, 200, 0);
        assert.equal(Core.mousehover.control, fill, 'away from the edges, the control has the mouse');
        dispatcher.frame();
        assert.deepEqual(box(fill), [1, 32, 445, 267]);
    });
    it('it is not made smaller than minWidth and minHeight', () => {
        scene();
        drag('left', [498, 348], [110, 60]);
        assert.deepEqual(place(w), [100, 50, 160, 80]);
    });
    it('a window that cannot be moved or resized is not grabbed', () => {
        scene();
        w.canMove = false; w.canResize = false;
        drag('left', TITLE, [250, 100]);
        drag('left', [498, 200], [550, 200]);
        assert.deepEqual(place(w), [100, 50, 400, 300]);
    });
    it('the right button does not take over a move started with the left one, and the reverse', () => {
        scene();
        dispatcher.pointerDown('left', ...TITLE);
        dispatcher.pointerDown('right', ...TITLE);
        dispatcher.pointerUp('right', ...TITLE);
        dispatcher.pointerMove(210, 70, 1);
        assert.deepEqual(place(w), [110, 60, 400, 300], 'the left move goes on');
        dispatcher.pointerUp('left', 210, 70);
        dispatcher.pointerDown('right', 300, 200);
        click([300, 200]);
        dispatcher.pointerMove(310, 210, 2);
        assert.deepEqual(place(w), [120, 70, 400, 300], 'the right move goes on');
        dispatcher.pointerUp('right', 310, 210);
        assert.equal(Core.transformation.button, null);
    });
    it('a long press, an interrupted gesture or the loss of the focus end the move', () => {
        for(const end of [() => dispatcher.pointerCancel(), () => dispatcher.blur(), () => dispatcher.pointerMove(200, 60, 0)]){
            scene();
            dispatcher.pointerDown('left', ...TITLE);
            end();
            dispatcher.pointerMove(260, 120, 0);
            assert.deepEqual(place(w), [100, 50, 400, 300]);
            assert.equal(Core.transformation.control, null);
        }
        // A finger grabs the edges from 20 pixels away: lower in the title bar, the long press moves.
        scene();
        dispatcher.pointerDown('left', 200, 76);
        dispatcher.longPress();
        assert.equal(Core.transformation.button, 'right');
        dispatcher.pointerMove(210, 86, 2);
        dispatcher.pointerUp('right', 210, 86);
        assert.deepEqual(place(w), [110, 60, 400, 300]);
    });
    it('an ordinary control is still not moved by the left button', () => {
        const form = createForm();
        const control = createControl(form, 'c', 20, 20, 100, 100, { canMove: true, canResize: true });
        dispatcher = new Dispatcher();
        drag('left', [180, 120], [220, 160]);
        drag('left', [131, 120], [100, 120]);
        assert.deepEqual(box(control), [30, 30, 100, 100]);
    });
});

describe('ControlWindow: the buttons of the title bar', () => {
    it('close closes the window, unless onClosing refuses', () => {
        scene();
        click(CLOSE);
        assert.deepEqual(Core.controls, []);
        scene();
        w.onClosing = () => false;
        click(CLOSE);
        assert.deepEqual(Core.controls, [w]);
    });
    it('a press on a button released elsewhere does nothing, and does not move the window', () => {
        scene();
        dispatcher.pointerDown('left', ...CLOSE);
        dispatcher.pointerMove(...MAXIMIZE, 1);
        dispatcher.pointerUp('left', ...MAXIMIZE);
        drag('left', TITLE, CLOSE);
        assert.deepEqual(Core.controls, [w]);
        assert.equal(w.maximized, false);
    });
    it('closable and maximizable hide their button', () => {
        scene({ closable: false });
        assert.deepEqual(w.titleButtons().map(b => [b.name, b.x]), [['maximize', 353]]);
        assert.equal(w.titleButtonAt(...MAXIMIZE), null);
        scene({ maximizable: false });
        assert.deepEqual(w.titleButtons().map(b => [b.name, b.x, b.y, b.width, b.height]), [['close', 353, 0, 46, 32]]);
        scene({ closable: false, maximizable: false });
        click(CLOSE);
        assert.deepEqual(Core.controls, [w]);
    });
    it('maximise fills the area of the host, follows it, then gives the place back', () => {
        scene();
        let area = { x: 0, y: 20, width: 800, height: 600 };
        Core.area = () => area;
        click(MAXIMIZE);
        assert.equal(w.maximized, true);
        assert.deepEqual(place(w), [0, 20, 800, 600]);
        assert.deepEqual([w.canMove, w.canResize], [false, false]);
        drag('left', [200, 30], [300, 130]);
        assert.deepEqual(place(w), [0, 20, 800, 600], 'maximised, it is not moved');
        area = { x: 0, y: 0, width: 1000, height: 500 };
        dispatcher.frame();
        assert.deepEqual(place(w), [0, 0, 1000, 500]);
        click([930, 10]);
        assert.equal(w.maximized, false);
        assert.deepEqual(place(w), [100, 50, 400, 300]);
        assert.deepEqual([w.canMove, w.canResize], [true, true]);
    });
    it('without an area given by the host, maximise changes nothing', () => {
        scene();
        assert.equal(w.maximize(), false);
        assert.equal(w.maximized, false);
        assert.deepEqual(place(w), [100, 50, 400, 300]);
    });
    it('a double click on the title bar maximises, then restores; two slow clicks, a move or a click elsewhere do not', () => {
        try{
            scene();
            Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
            let now = 1000;
            Date.now = () => now;
            click(TITLE); now += 100; click(TITLE);
            assert.equal(w.maximized, true);
            now += 1000;
            click([200, 10]); now += 100; click([200, 10]);
            assert.equal(w.maximized, false);
            now += 1000;
            click(TITLE); now += 500; click(TITLE);
            assert.equal(w.maximized, false, 'too slow');
            now += 1000;
            click(TITLE); click(CONTENT); click(TITLE);
            assert.equal(w.maximized, false, 'a click elsewhere in between');
            now += 1000;
            click(TITLE); drag('left', TITLE, [210, 60]);
            assert.equal(w.maximized, false, 'the end of a move');
            scene({ maximizable: false });
            Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
            click(TITLE); click(TITLE);
            assert.equal(w.maximized, false);
        } finally { Date.now = realNow; }
    });
});

describe('ControlWindow: in front of the others', () => {
    it('a click on it or on one of its controls brings it in front; an ordinary window stays where it is', () => {
        scene();
        const inner = createControl(w, 'inner', 20, 20, 100, 100);
        const other = Object.assign(new FactoryWindowRecorder().create(600, 50, 200, 200), { id: 'other' });
        assert.deepEqual(ids(Core.controls), ['w', 'other']);
        click([150, 120]);
        assert.deepEqual(ids(Core.controls), ['other', 'w']);
        assert.equal(Core.focus, inner);
        assert.deepEqual(w.paint.named('open'), [[]]);
        click([700, 60]);
        assert.deepEqual(ids(Core.controls), ['w', 'other']);
        click([700, 60]);
        assert.deepEqual(other.paint.named('open'), [[]], 'already in front: nothing');

        const form = createForm();
        const second = Object.assign(new FactoryWindowRecorder().create(0, 0, 50, 50), { id: 'second' });
        dispatcher = new Dispatcher();
        click([400, 300]);
        assert.deepEqual(Core.controls, [form, second]);
    });
    it('toFront does nothing for a closed window', () => {
        scene();
        w.close();
        w.toFront();
        assert.deepEqual(Core.controls, []);
    });
});

describe('ControlWindow: the drawing', () => {
    function drawn(){
        w.paint.calls = [];
        dispatcher.frame();
        return w.paint;
    }
    it('the title bar replaces the top border, with its title and the signs of its buttons', () => {
        scene();
        const paint = drawn();
        assert.deepEqual(paint.named('fillRectangle').slice(0, 2), [[1, 32, 398, 267, '#ffffff'], [0, 0, 400, 32, '#f0f0f0']]);
        assert.deepEqual(paint.named('drawText').map(call => call.slice(0, 3)), [[11, 22, 'Title']]);
        assert.equal(paint.named('drawLine').length, 2, 'the cross');
        assert.equal(paint.named('strokeRectangle').length, 1, 'the square');
        assert.deepEqual(paint.named('strokeRectangleStyled'), [], 'no line around the content');
    });
    it('the title fades when another window is in front', () => {
        scene();
        assert.deepEqual(drawn().named('withAlpha'), []);
        new FactoryWindowRecorder().create(600, 50, 200, 200);
        assert.deepEqual(drawn().named('withAlpha'), [[0.4]]);
    });
    it('a hovered button is tinted, red for close; held down, it is darker', () => {
        scene();
        dispatcher.pointerMove(...CLOSE, 0);
        assert.deepEqual(drawn().named('fillRectangle').filter(call => call[4] === '#d93025'), [[353, 1, 46, 30, '#d93025']]);
        dispatcher.pointerMove(...MAXIMIZE, 0);
        assert.deepEqual(drawn().named('withAlpha'), [[0.08]]);
        dispatcher.pointerDown('left', ...MAXIMIZE);
        assert.deepEqual(drawn().named('withAlpha'), [[0.2]]);
        dispatcher.pointerMove(...TITLE, 1);
        assert.deepEqual(drawn().named('withAlpha'), []);
        dispatcher.pointerUp('left', ...TITLE);
    });
    it('a maximised window shows the restore sign, and never the resize handles', () => {
        scene();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        w.maximize();
        dispatcher.pointerMove(400, 300, 0);
        const paint = drawn();
        assert.equal(paint.named('drawLine').length, 4);
        scene();
        dispatcher.pointerMove(499, 200, 0);
        assert.equal(drawn().named('strokeRectangle').length, 1, 'only the maximise sign');
    });
});
