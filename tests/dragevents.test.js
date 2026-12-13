/** The events of the drag and drop, the data a control carries, the label, the refusal and Escape. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { DragDropManager } from '../dragdropmanager.js';
import { FactoryDragLabel } from '../form.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryTable } from '../Controls/controltable.js';
import { PaintRecorder, createForm, createControl, inside } from './helpers.js';

class FactoryDragLabelRecorder extends FactoryDragLabel {
    createPaint(){ return new PaintRecorder(); }
}
DragDropManager.labelFactory = desktop => new FactoryDragLabelRecorder(desktop).create();

// The window is at (100, 50), 600 × 400, borders of 10: its inside starts at (110, 60) in the page.
// box (100 × 50, can be dragged) is at (20, 20) in it: (130, 80) in the page. bin (200 × 200, accepts drops) is at
// (300, 20): (410, 80) in the page; its inside starts at (420, 90).
let form, box, bin, dispatcher, told;
function scene(){
    form = createForm();
    delete Core.area;
    dispatcher = new Dispatcher();
    box = createControl(form, 'box', 20, 20, 100, 50, { canDrag: true });
    bin = createControl(form, 'bin', 300, 20, 200, 200, { canDrop: true });
    told = [];
}
/** Notes every event of the drag told to this control: [id, name, …what read gives]. */
function listen(control, read = () => []){
    for(const name of ['dragStart', 'dragEnter', 'dragOver', 'dragLeave', 'drop', 'dragEnd'])
        control.events.on(name, (c, event) => told.push([c.id, name, ...read(event)]));
}
const keys = key => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false });
const names = () => told.map(entry => entry[0] + ' ' + entry[1]);

describe('The events of the drag and drop: a control that is dragged', () => {
    it('the source tells dragStart and dragEnd, the target dragEnter, dragOver and drop', () => {
        scene();
        listen(box, event => event.result === undefined ? [] : [event.result]);
        listen(bin);
        dispatcher.pointerDown('left', 150, 100);
        assert.deepEqual(told, [], 'armed: nothing is told yet');
        dispatcher.pointerMove(160, 100, 1);
        // The first move still aims at the control itself: it has no target.
        assert.deepEqual(names(), ['box dragStart']);
        dispatcher.pointerMove(450, 150, 1);
        dispatcher.pointerMove(460, 150, 1);
        dispatcher.pointerUp('left', 460, 150);
        assert.deepEqual(told, [['box', 'dragStart'], ['bin', 'dragEnter'], ['bin', 'dragOver'], ['bin', 'dragOver'], ['bin', 'dragOver'],
            ['bin', 'drop'], ['box', 'dragEnd', 'dropped']]);
        assert.deepEqual([box.parent, inside(box)], [bin, [460 - 20 - 420, 150 - 20 - 90]]);
        assert.deepEqual([Core.dragdrop.control, Core.dragdrop.dragging], [null, false]);
    });
    it('the listeners receive the source, the target, and the mouse in the control that is told', () => {
        scene();
        let start = null, over = null, end = null;
        box.events.on('dragStart', (control, event) => { start = { ...event }; });
        bin.onDragOver = event => { over = { ...event }; };
        box.onDragEnd = event => { end = { ...event }; };
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        dispatcher.pointerMove(450, 150, 1);
        dispatcher.pointerUp('left', 450, 150);
        assert.deepEqual(start, { source: box, target: null, data: null, text: "", x: 30, y: 20, cancel: false });
        assert.deepEqual(over, { source: box, target: bin, data: null, text: "", x: 40, y: 70, cancel: false });
        assert.deepEqual([end.source, end.target, end.result], [box, bin, 'dropped']);
    });
    it('a listener of dragStart refuses: the press stays an ordinary press', () => {
        scene();
        const calls = [];
        for(const name of ['leftDown', 'leftUp', 'click']) box.mouse[name] = () => calls.push(name);
        box.events.on('dragStart', (control, event) => { told.push('start'); event.cancel = true; });
        listen(bin);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(170, 110, 1);
        dispatcher.pointerMove(190, 120, 1);
        assert.deepEqual([inside(box), Core.dragdrop.dragging, told], [[20, 20], false, ['start']], 'asked once');
        dispatcher.pointerUp('left', 190, 120);
        assert.deepEqual([calls, Core.dragdrop.control], [['leftDown', 'leftUp', 'click'], null]);
    });
    it('a listener of dragOver refuses: the cursor says so, and the control goes back to its place', () => {
        scene();
        listen(box, event => event.result === undefined ? [] : [event.result]);
        let refuse = true;
        bin.events.on('dragOver', (control, event) => { event.cancel = refuse; });
        bin.events.on('drop', () => told.push('drop'));
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        assert.equal(dispatcher.pointerMove(450, 150, 1), 'not-allowed');
        refuse = false;
        assert.equal(dispatcher.pointerMove(451, 150, 1), 'default');
        refuse = true;
        dispatcher.pointerUp('left', 452, 150);
        assert.deepEqual([told, box.parent, inside(box)], [[['box', 'dragStart'], ['box', 'dragEnd', 'refused']], form, [20, 20]]);
    });
    it('the parts still decide: Drop.validate refuses like a listener', () => {
        scene();
        bin.drop.validate = () => false;
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        assert.equal(dispatcher.pointerMove(450, 150, 1), 'not-allowed');
        dispatcher.pointerUp('left', 450, 150);
        assert.deepEqual([box.parent, inside(box)], [form, [20, 20]]);
    });
    it('outside every target: the cursor forbids, even outside every control, and the drop is refused', () => {
        scene();
        listen(box, event => event.result === undefined ? [] : [event.result]);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        assert.equal(dispatcher.pointerMove(250, 300, 1), 'not-allowed', 'over the window, which takes no drop');
        assert.equal(dispatcher.pointerMove(900, 600, 1), 'not-allowed', 'outside every control');
        dispatcher.pointerUp('left', 900, 600);
        assert.deepEqual([told.at(-1), inside(box)], [['box', 'dragEnd', 'refused'], [20, 20]]);
        assert.equal(dispatcher.pointerMove(901, 600, 0), '', 'the cursor is given back to the host');
    });
    it('the target tells dragLeave when the mouse leaves it', () => {
        scene();
        listen(bin);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        dispatcher.pointerMove(450, 150, 1);
        dispatcher.pointerMove(250, 350, 1);
        assert.deepEqual(names(), ['bin dragEnter', 'bin dragOver', 'bin dragLeave']);
    });
});

describe('The drag and drop: Escape and the interrupted gesture', () => {
    it('Escape cancels: the control goes back, the source tells dragEnd, and the release is not a click', () => {
        scene();
        const calls = [];
        for(const name of ['leftDown', 'click']) box.mouse[name] = () => calls.push(name);
        listen(box, event => event.result === undefined ? [] : [event.result]);
        listen(bin);
        assert.equal(dispatcher.acceptsKey(keys('Escape')), false);
        dispatcher.pointerDown('left', 150, 100);
        assert.equal(dispatcher.acceptsKey(keys('Escape')), false, 'armed only: Escape is not for the drag');
        dispatcher.pointerMove(160, 100, 1);
        dispatcher.pointerMove(450, 150, 1);
        assert.equal(dispatcher.acceptsKey(keys('Escape')), true);
        assert.equal(dispatcher.keyDown(keys('Escape')), true);
        assert.deepEqual(names(), ['box dragStart', 'bin dragEnter', 'bin dragOver', 'bin dragLeave', 'box dragEnd']);
        assert.deepEqual([told.at(-1)[2], box.parent, inside(box), Core.dragdrop.dragging], ['cancelled', form, [20, 20], false]);
        assert.equal(dispatcher.pointerMove(455, 150, 1), 'default');
        dispatcher.pointerUp('left', 150, 100);
        assert.deepEqual([calls, inside(box)], [[], [20, 20]]);
    });
    it('a gesture interrupted by the host is cancelled too', () => {
        scene();
        listen(box, event => event.result === undefined ? [] : [event.result]);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        dispatcher.pointerMove(450, 150, 1);
        dispatcher.pointerCancel();
        assert.deepEqual([told.at(-1), inside(box)], [['box', 'dragEnd', 'cancelled'], [20, 20]]);
    });
    it('a press released without a move tells nothing', () => {
        scene();
        listen(box);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerUp('left', 150, 100);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerCancel();
        assert.deepEqual(told, []);
    });
});

describe('The drag and drop: carrying data', () => {
    it('a listener of dragStart gives data: the control stays, a label follows the mouse, the target reads the data', () => {
        scene();
        const sword = { name: 'Sword' };
        box.events.on('dragStart', (control, event) => { event.data = sword; event.text = 'Sword'; });
        let dropped = null;
        bin.events.on('drop', (control, event) => { dropped = [event.source, event.data, event.x, event.y]; });
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        const label = Core.dragDropManager.label;
        assert.deepEqual([Core.dragdrop.moves, inside(box), Core.controls.at(-1), label.text], [false, [20, 20], label, 'Sword']);
        // 14 away from the mouse; 'Sword' is 5 characters of 8, with 8 on each side and a border of 1.
        assert.deepEqual([label.inside.x, label.inside.y, label.size.width], [174, 114, 40 + 16 + 2]);
        assert.equal(dispatcher.pointerMove(450, 150, 1), 'default');
        assert.deepEqual([label.inside.x, label.inside.y, Core.mousehover.control], [464, 164, bin]);
        dispatcher.pointerUp('left', 450, 150);
        assert.deepEqual(dropped, [box, sword, 40, 70]);
        assert.deepEqual([box.parent, inside(box), Core.controls.includes(label)], [form, [20, 20], false]);
    });
    it('the source stays under the mouse: data can be dropped on the control it comes from', () => {
        scene();
        box.canDrop = true;
        box.events.on('dragStart', (control, event) => { event.data = 1; });
        listen(box, event => event.result === undefined ? [] : [event.result]);
        dispatcher.pointerDown('left', 150, 100);
        dispatcher.pointerMove(160, 100, 1);
        dispatcher.pointerUp('left', 170, 100);
        assert.deepEqual(names(), ['box dragStart', 'box dragEnter', 'box dragOver', 'box dragOver', 'box drop', 'box dragEnd']);
        assert.equal(Core.dragDropManager.label, null, 'no text: no label');
    });
    it('carry() starts from the code of a control, in Mouse.dragLeft', () => {
        scene();
        const pad = createControl(form, 'pad', 20, 200, 100, 100);
        let moves = 0;
        pad.mouse.dragLeft = () => { moves++; if(moves === 2) assert.equal(Core.dragDropManager.carry(pad, 'gold', '10 gold'), true); };
        listen(pad, event => [event.data, event.text]);
        let dropped = null;
        bin.onDrop = event => { dropped = event.data; };
        dispatcher.pointerDown('left', 150, 300);
        dispatcher.pointerMove(152, 300, 1);
        assert.equal(Core.dragdrop.control, null);
        dispatcher.pointerMove(300, 300, 1);
        assert.deepEqual([Core.dragdrop.control, Core.dragdrop.dragging, Core.dragDropManager.label.text], [pad, true, '10 gold']);
        assert.equal(Core.dragDropManager.carry(box, 1), false, 'one drag at a time');
        dispatcher.pointerMove(450, 150, 1);
        assert.equal(moves, 2, 'dragLeft is not called during the drag');
        dispatcher.pointerUp('left', 450, 150);
        assert.deepEqual([dropped, told], ['gold', [['pad', 'dragStart', 'gold', '10 gold'], ['pad', 'dragEnd', 'gold', '10 gold']]]);
    });
    it('dragLeft follows the press outside the control, and stops at the release', () => {
        scene();
        const pad = createControl(form, 'pad', 20, 200, 100, 100);
        let moves = 0;
        pad.mouse.dragLeft = () => moves++;
        dispatcher.pointerMove(150, 300, 0);
        dispatcher.pointerDown('left', 150, 300);
        dispatcher.pointerMove(900, 600, 1);
        dispatcher.pointerUp('left', 900, 600);
        const held = moves;
        dispatcher.pointerMove(150, 300, 0);
        assert.deepEqual([held >= 1, moves], [true, held]);
    });
    it('a listener of dragStart refuses carry()', () => {
        scene();
        box.canDrag = false;
        box.events.on('dragStart', (control, event) => { event.cancel = true; });
        assert.deepEqual([Core.dragDropManager.carry(box, 1, 'one'), Core.dragdrop.control], [false, null]);
    });
});

describe('The drag and drop: the rows of a list', () => {
    let list;
    function rows(Factory = FactoryList){
        scene();
        list = Object.assign(new Factory().create(20, 100, 150, 200, 1), { id: 'list' });
        form.add(list);
        list.items = ['One', 'Two', 'Three'];
        dispatcher.frame();
    }
    // The list is at (130, 160) in the page, with a border of 1.
    const rowY = row => 161 + list.headerHeight() + row * list.lineHeight() + 5;
    it('dragRows: a row is carried to the target, with its text for label', () => {
        rows();
        list.dragRows = true;
        listen(list, event => [event.data, event.text]);
        let dropped = null, changes = 0;
        bin.events.on('drop', (control, event) => { dropped = [event.source, event.data]; });
        list.onChange = () => changes++;
        dispatcher.pointerDown('left', 150, rowY(1));
        dispatcher.pointerMove(152, rowY(1), 1);
        assert.equal(Core.dragdrop.control, null, 'not far enough yet');
        dispatcher.pointerMove(170, rowY(1), 1);
        assert.deepEqual([Core.dragdrop.control, Core.dragdrop.payload, Core.dragDropManager.label.text], [list, 'Two', 'Two']);
        dispatcher.pointerMove(450, 150, 1);
        dispatcher.pointerUp('left', 450, 150);
        assert.deepEqual([dropped, changes, list.selectedIndex], [[list, 'Two'], 0, -1]);
        assert.deepEqual(told, [['list', 'dragStart', 'Two', 'Two'], ['list', 'dragEnd', 'Two', 'Two']]);
    });
    it('a click still chooses the row; without dragRows, nothing is carried', () => {
        rows();
        list.dragRows = true;
        dispatcher.pointerDown('left', 150, rowY(2));
        dispatcher.pointerUp('left', 150, rowY(2));
        assert.equal(list.selectedIndex, 2);
        list.dragRows = false;
        dispatcher.pointerDown('left', 150, rowY(0));
        dispatcher.pointerMove(200, rowY(0), 1);
        assert.equal(Core.dragdrop.control, null);
        dispatcher.pointerUp('left', 200, rowY(0));
        list.dragRows = true;
        dispatcher.pointerDown('left', 150, rowY(2) + 100);
        dispatcher.pointerMove(200, rowY(2) + 100, 1);
        assert.equal(Core.dragdrop.control, null, 'under the last row: nothing to carry');
    });
    it('a table carries its row, with its first cell for label, and its headers are not dragged', () => {
        rows(FactoryTable);
        list.columns = [{ title: 'Name', key: 'name', width: 80 }, { title: 'Size', key: 'size', width: 40 }];
        list.items = [{ name: 'a.txt', size: 1 }, { name: 'b.txt', size: 2 }];
        list.dragRows = true;
        dispatcher.frame();
        dispatcher.pointerDown('left', 150, 161 + 5);
        dispatcher.pointerMove(150, 161 + 60, 1);
        assert.equal(Core.dragdrop.control, null, 'pressed on a header');
        dispatcher.pointerUp('left', 150, 161 + 60);
        dispatcher.pointerDown('left', 150, rowY(1));
        dispatcher.pointerMove(170, rowY(1), 1);
        assert.deepEqual([Core.dragdrop.payload, Core.dragdrop.text], [list.items[1], 'b.txt']);
    });
});

describe('The events of a drop coming from the host', () => {
    it('the target tells dragEnter, dragOver and drop; the data is { text, files }', () => {
        scene();
        listen(bin, event => [event.source, event.data.text]);
        dispatcher.dropEnter(450, 150);
        dispatcher.dropOver(455, 150);
        dispatcher.drop(455, 150, { text: 'hello', files: null });
        assert.deepEqual(told, [['bin', 'dragEnter', null, ''], ['bin', 'dragOver', null, ''], ['bin', 'dragOver', null, ''], ['bin', 'drop', null, 'hello']]);
    });
    it('a listener of dragOver refuses it', () => {
        scene();
        const calls = [];
        bin.drop.drop = () => calls.push('part');
        bin.events.on('dragOver', (control, event) => { event.cancel = true; });
        bin.events.on('drop', () => calls.push('event'));
        dispatcher.dropOver(450, 150);
        dispatcher.drop(450, 150, { text: 'hello', files: null });
        assert.deepEqual(calls, []);
        dispatcher.dropOver(450, 150);
        dispatcher.dropLeave();
        bin.events.clear('dragOver');
        dispatcher.drop(450, 150, { text: 'hello', files: null });
        assert.deepEqual(calls, ['part', 'event']);
    });
});
