/** ScreenEditor (Editor/screeneditor.js): the screen, the palette, the history, the clipboard, the panel. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Control } from '../control.js';
import { Factory } from '../factory.js';
import { Dispatcher } from '../dispatcher.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { ScreenEditor } from '../Editor/screeneditor.js';
import { PaintRecorder } from './helpers.js';

// Without a browser, the windows are created with a painter that records.
class FactoryWindowRecorder extends FactoryWindow { createPaint(){ return new PaintRecorder(); } }

// A control of the program: the editor must take it without knowing it.
class Gauge extends Control {
    value = 30;
    max = 100;
    onChange(){}
    writeState(){ return { ...super.writeState(), value: this.value, max: this.max }; }
}
class FactoryGauge extends Factory {
    static type = 'gauge';
    createControl(){ return new Gauge(); }
}

/** A place to keep the screen, in memory. */
function memory(){
    const kept = new Map();
    return { kept, get: key => kept.has(key) ? JSON.parse(kept.get(key)) : null, set: (key, value) => { kept.set(key, JSON.stringify(value)); return true; } };
}
function starter(){
    const window = new FactoryWindowRecorder().create(270, 20, 460, 340);
    window.title = "Screen";
    window.add(Object.assign(new FactoryButton().create(20, 60, 120, 32), { id: 'play', text: "Play", actions: { click: 'start' } }));
    window.add(Object.assign(new FactoryCheckBox().create(20, 110, 160, 24), { id: 'sound', text: "Sound" }));
    return window;
}
const keys = (key, more = {}) => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false, ...more });

let editor, store, dispatcher;
function scene(options = {}){
    Core.reset();
    delete Core.area;
    Actions.clear();
    Actions.register('start', () => {});
    Actions.register('quit', () => {});
    Controls.register(FactoryWindowRecorder);
    Controls.register(FactoryGauge);
    store = options.storage ?? memory();
    dispatcher = new Dispatcher();
    editor = new ScreenEditor({ storage: store, storageKey: 'test', screen: starter, windowFactory: FactoryWindowRecorder, ...options });
}
const ids = () => editor.screen.children.map(control => control.id);
const select = id => { Core.selection = id === 'screen' ? editor.screen : editor.screen.find(id); return Core.selection; };
const line = id => editor.panel.find(id);
const status = () => editor.tools.find('status').text;
/** Types in a field of the panel, then Enter. */
function type(id, text){
    const field = line(id);
    field.setText(text);
    field.notify('keyDown', keys('Enter'));
}

describe('ScreenEditor: the screen and its windows', () => {
    it('opens three windows, puts the desktop in edit mode, and shows the screen of the first visit', () => {
        scene();
        assert.deepEqual(Core.controls.map(control => control.id).sort(), ['properties', 'screen', 'tools']);
        assert.deepEqual([Core.editing, editor.screen.selecting, editor.trying, ids()], [true, true, false, ['play', 'sound']]);
        assert.deepEqual([editor.tools.id, editor.panel.id, editor.selection], ['tools', 'properties', null]);
        assert.ok(editor.screen.find('play').canMove && editor.screen.find('play').canResize);
    });
    it('without a first screen, an empty window', () => {
        scene({ screen: null });
        assert.deepEqual([ids(), editor.screen.title, editor.screen.isForm()], [[], 'Screen', true]);
    });
    it('the palette: every registered type but the windows, the types of the program included', () => {
        scene();
        assert.ok(editor.types.includes('gauge') && editor.types.includes('button'));
        assert.ok(!editor.types.includes('window') && !editor.types.includes('form'));
        assert.deepEqual(editor.tools.find('palette').items, editor.types);
        scene({ types: ['button', 'gauge'] });
        assert.deepEqual(editor.types, ['button', 'gauge']);
        assert.equal(editor.add('label'), null);
        assert.match(status(), /no label/);
    });
    it('trying puts the desktop in use and selects nothing; the check box follows', () => {
        scene();
        select('play');
        editor.trying = true;
        assert.deepEqual([Core.editing, Core.selection, editor.tools.find('try').checked], [false, null, true]);
        editor.trying = false;
        assert.deepEqual([Core.editing, editor.tools.find('try').checked], [true, false]);
    });
    it('the Delete key does not remove the screen itself', () => {
        scene();
        select('screen');
        dispatcher.keyDown(keys('Delete'));
        assert.equal(Core.controls.includes(editor.screen), true);
    });
    it('dispose closes its windows, and gives back the shortcuts of the program', () => {
        Core.reset();
        const mine = () => null;
        Core.shortcut = mine;
        editor = new ScreenEditor({ storage: memory(), screen: starter, windowFactory: FactoryWindowRecorder });
        assert.notEqual(Core.shortcut, mine);
        editor.dispose();
        editor.dispose();
        assert.deepEqual([Core.controls.length, Core.shortcut, Core.selection, editor.screen], [0, mine, null, null]);
    });
});

describe('ScreenEditor: adding controls', () => {
    it('add creates a control of the type, selects it and gives it a free id', () => {
        scene();
        const first = editor.add('button', 100, 150);
        const second = editor.add('button');
        assert.deepEqual([first.id, second.id, ids()], ['button1', 'button2', ['play', 'sound', 'button1', 'button2']]);
        assert.deepEqual([first.inside.x, first.inside.y, first.text, first.canMove], [100, 150, 'Button', true]);
        assert.equal(editor.selection, second);
        assert.equal(status(), 'Added button2.');
    });
    it('a control of the program is added like the others, with the start the program gives', () => {
        scene({ starts: { gauge: { width: 160, height: 20, value: 60 } } });
        const gauge = editor.add('gauge');
        assert.deepEqual([gauge.type, gauge.size.width, gauge.size.height, gauge.value, gauge.max], ['gauge', 160, 20, 60, 100]);
    });
    it('every type of the palette can be added', () => {
        scene();
        for(const type of editor.types) assert.notEqual(editor.add(type), null, type + ': ' + status());
        assert.equal(ids().length, 2 + editor.types.length);
    });
    it('a plain control holds others: a control is added inside it', () => {
        scene();
        const box = editor.add('control', 200, 20);
        const inside = editor.add('label', 5, 5, box);
        assert.deepEqual([inside.parent, box.canDrop, editor.screen.canDrop], [box, true, true]);
    });
});

describe('ScreenEditor: save and open', () => {
    it('what is saved is the screen, without what the editor set to design it', () => {
        scene();
        assert.equal(editor.save(), true);
        const json = store.get('test');
        assert.deepEqual([json.version, json.control.type, json.control.children.map(child => child.id)], [Controls.version, 'window', ['play', 'sound']]);
        assert.ok(!JSON.stringify(json).includes('canMove') && !JSON.stringify(json).includes('canDrop') && !JSON.stringify(json).includes('selecting'));
        assert.deepEqual(json.control.children[0].actions, { click: 'start' });
    });
    it('a new editor opens what was saved; New empties the screen; Open brings it back', () => {
        scene();
        editor.add('gauge').value = 75;
        editor.save();
        scene({ storage: store });
        assert.deepEqual([ids(), editor.screen.find('gauge1').value, editor.screen.find('gauge1').canMove], [['play', 'sound', 'gauge1'], 75, true]);
        editor.newScreen();
        assert.deepEqual([ids(), editor.screen.selecting], [[], true]);
        assert.equal(editor.open(), true);
        assert.deepEqual(ids(), ['play', 'sound', 'gauge1']);
        assert.equal(Core.controls.filter(control => control.id === 'screen').length, 1, 'the screen before is closed');
    });
    it('nothing saved, something that is not a screen, a place that refuses: said, and the screen is kept', () => {
        scene();
        const screen = editor.screen;
        assert.equal(editor.open(), false);
        store.set('test', { version: Controls.version, control: { type: 'button', x: 0, y: 0, width: 10, height: 10 } });
        assert.equal(editor.open(), false);
        assert.match(status(), /not a window/);
        store.set('test', { version: 99, control: {} });
        assert.equal(editor.open(), false);
        assert.match(status(), /Cannot open/);
        assert.equal(editor.screen, screen);
        scene({ storage: { get: () => null, set: () => false } });
        assert.equal(editor.save(), false);
    });
});

describe('ScreenEditor: a file to export and to import', () => {
    /** The files of the user, in memory: what was given, and what the user will choose. */
    function folder(chosen = null){
        const given = [];
        return { given, chosen, save(name, text){ given.push([name, text]); return true; }, open(){ return Promise.resolve(this.chosen); } };
    }
    it('export gives the screen as a file of JSON, named after the key', () => {
        const files = folder();
        scene({ files });
        assert.equal(editor.exportFile(), true);
        const [name, text] = files.given[0];
        assert.equal(name, 'test.json');
        assert.deepEqual(JSON.parse(text), editor.written());
        assert.ok(text.includes('\n'), 'laid out to be read');
        editor.exportFile('menu.json');
        assert.deepEqual([files.given[1][0], status()], ['menu.json', 'Exported as menu.json.']);
    });
    it('import shows the screen of the chosen file; it is a state to undo', async () => {
        const files = folder();
        scene({ files });
        editor.add('gauge');
        editor.exportFile();
        editor.newScreen();
        files.chosen = { name: 'menu.json', text: files.given[0][1] };
        assert.equal(await editor.importFile(), true);
        assert.deepEqual([ids(), status(), editor.screen.find('gauge1').canMove], [['play', 'sound', 'gauge1'], 'Imported menu.json.', true]);
        editor.undo();
        assert.deepEqual(ids(), []);
    });
    it('no file, a file that is not JSON, a file that is not a screen: said, and the screen is kept', async () => {
        const files = folder();
        scene({ files });
        assert.equal(await editor.importFile(), false);
        assert.equal(status(), 'No file was chosen.');
        files.chosen = { name: 'notes.txt', text: 'hello' };
        assert.equal(await editor.importFile(), false);
        assert.equal(status(), 'Cannot open notes.txt: it is not JSON.');
        files.chosen = { name: 'other.json', text: '{"version":1,"control":{"type":"rocket","x":0,"y":0,"width":1,"height":1}}' };
        assert.equal(await editor.importFile(), false);
        assert.match(status(), /unknown type "rocket"/);
        files.chosen = { name: 'button.json', text: JSON.stringify(editor.screen.find('play').write()) };
        assert.equal(await editor.importFile(), false);
        assert.match(status(), /not a window/);
        assert.deepEqual([ids(), editor.canUndo], [['play', 'sound'], false]);
    });
    it('a place that refuses the file: said', () => {
        scene({ files: { save: () => false, open: () => Promise.resolve(null) } });
        assert.equal(editor.exportFile(), false);
        assert.equal(status(), 'The file could not be written.');
    });
    it('load shows a screen given by the program', () => {
        scene();
        const json = editor.written();
        editor.newScreen();
        assert.equal(editor.load(json), true);
        assert.deepEqual(ids(), ['play', 'sound']);
    });
});

describe('ScreenEditor: undo and redo', () => {
    it('each change is a state; undo and redo go through them and keep the selection', () => {
        scene();
        assert.deepEqual([editor.canUndo, editor.canRedo, editor.undo()], [false, false, false]);
        editor.add('button');
        editor.add('label');
        assert.equal(editor.undo(), true);
        assert.deepEqual([ids(), editor.canRedo], [['play', 'sound', 'button1'], true]);
        select('button1');
        editor.undo();
        assert.deepEqual([ids(), editor.selection], [['play', 'sound'], null]);
        editor.redo();
        editor.redo();
        assert.deepEqual([ids(), editor.redo(), status()], [['play', 'sound', 'button1', 'label1'], false, 'Nothing to redo.']);
        select('play');
        editor.undo();
        assert.equal(editor.selection, editor.screen.find('play'), 'found again by its id in the screen that came back');
    });
    it('a change after an undo forgets what could be redone', () => {
        scene();
        editor.add('button');
        editor.undo();
        editor.add('label');
        assert.deepEqual([editor.canRedo, ids()], [false, ['play', 'sound', 'label1']]);
    });
    it('a move by the arrows is noted at the next frame, and undone', () => {
        scene();
        select('play');
        dispatcher.keyDown(keys('ArrowRight', { shift: true }));
        assert.equal(editor.screen.find('play').inside.x, 30);
        editor.panel.update();
        assert.equal(editor.canUndo, true);
        editor.undo();
        assert.equal(editor.screen.find('play').inside.x, 20);
    });
    it('a control removed by the Delete key comes back', () => {
        scene();
        select('sound');
        dispatcher.keyDown(keys('Delete'));
        assert.deepEqual(ids(), ['play']);
        editor.undo();
        assert.deepEqual(ids(), ['play', 'sound']);
    });
    it('the shortcuts: Ctrl or Cmd, and none while the screen is tried', () => {
        scene();
        editor.add('button');
        assert.equal(dispatcher.keyDown(keys('z', { ctrl: true })), true);
        assert.deepEqual(ids(), ['play', 'sound']);
        dispatcher.keyDown(keys('z', { meta: true, shift: true }));
        assert.deepEqual(ids(), ['play', 'sound', 'button1']);
        dispatcher.keyDown(keys('z', { meta: true }));
        dispatcher.keyDown(keys('y', { ctrl: true }));
        assert.deepEqual(ids(), ['play', 'sound', 'button1']);
        editor.trying = true;
        assert.equal(dispatcher.keyDown(keys('z', { ctrl: true })), false);
        assert.deepEqual(ids(), ['play', 'sound', 'button1']);
    });
    it('no more than fifty states are kept', () => {
        scene();
        for(let i = 0; i < 60; i++){ select('play'); editor.duplicate(); }
        let undone = 0;
        while(editor.undo()) undone++;
        assert.equal(undone, 49);
    });
});

describe('ScreenEditor: copy, paste, duplicate, order', () => {
    it('duplicate: a copy beside the control, with a new id and the same settings', () => {
        scene();
        select('play');
        const copy = editor.duplicate();
        assert.deepEqual([copy.id, copy.text, copy.actions, copy.inside.x, copy.inside.y], ['button1', 'Play', { click: 'start' }, 36, 76]);
        assert.equal(editor.selection, copy);
    });
    it('copy then paste, twice: each a step further; by the shortcuts too', () => {
        scene();
        select('play');
        assert.equal(editor.copy(), true);
        const first = editor.paste();
        dispatcher.keyDown(keys('v', { ctrl: true }));
        const second = editor.selection;
        assert.deepEqual([[first.id, first.inside.x], [second.id, second.inside.x]], [['button1', 36], ['button2', 52]]);
        select('sound');
        dispatcher.keyDown(keys('c', { ctrl: true }));
        dispatcher.keyDown(keys('d', { ctrl: true }));
        assert.deepEqual(ids(), ['play', 'sound', 'button1', 'button2', 'checkBox1']);
        assert.equal(editor.paste().id, 'checkBox2');
    });
    it('what a copied control contains is copied with it, each with a new id', () => {
        scene();
        const box = editor.add('control', 200, 20);
        editor.add('label', 5, 5, box);
        select(box.id);
        const copy = editor.duplicate();
        assert.deepEqual([copy.id, copy.children.map(child => child.id), copy.children[0].canMove], ['control2', ['label2'], true]);
    });
    it('nothing selected, the screen selected, nothing copied: said, and nothing happens', () => {
        scene();
        assert.deepEqual([editor.copy(), editor.duplicate(), editor.order(true), editor.paste()], [false, null, false, null]);
        assert.equal(status(), 'Nothing is copied.');
        select('screen');
        assert.equal(editor.copy(), false);
        assert.match(status(), /Select a control/);
        assert.deepEqual(ids(), ['play', 'sound']);
    });
    it('order: in front of the others, or behind them; undone like the rest', () => {
        scene();
        editor.add('label');
        select('play');
        assert.equal(editor.order(true), true);
        assert.deepEqual(ids(), ['sound', 'label1', 'play']);
        editor.order(false);
        editor.order(false);
        assert.deepEqual(ids(), ['play', 'sound', 'label1']);
        editor.undo();
        assert.deepEqual(ids(), ['sound', 'label1', 'play']);
    });
});

describe('ScreenEditor: the panel of properties', () => {
    it('nothing selected: a word; a control selected: its id, its place, then what its class adds', () => {
        scene();
        assert.notEqual(line('nothing'), null);
        select('play');
        assert.equal(line('nothing'), null);
        assert.deepEqual([line('p-id').text, line('p-x').text, line('p-width').text, line('p-text').text], ['play', '20', '120', 'Play']);
        assert.deepEqual([line('p-canMove'), line('p-canResize'), line('p-canDrop')], [null, null, null], 'what the editor sets is not shown');
        assert.equal(line('p-enabled').checked, true);
    });
    it('a text, a number and a check box are applied; each is a state to undo', () => {
        scene();
        const play = select('play');
        type('p-text', 'Start');
        type('p-width', '90');
        type('p-x', '44');
        line('p-enabled').onClick();
        assert.deepEqual([play.text, play.size.width, play.inside.x, play.enabled], ['Start', 90, 44, false]);
        editor.undo();
        editor.undo();
        const again = editor.screen.find('play');
        assert.deepEqual([again.text, again.size.width, again.inside.x, again.enabled], ['Start', 90, 20, true]);
    });
    it('a text that is not a number changes nothing, and the field shows the value again', () => {
        scene();
        const play = select('play');
        type('p-width', 'wide');
        assert.deepEqual([play.size.width, line('p-width').text, editor.canUndo], [120, '120', false]);
    });
    it('a limit can be left empty, and a list is typed with commas', () => {
        scene();
        const list = editor.add('list');
        type('p-maxWidth', '300');
        assert.equal(list.maxWidth, 300);
        type('p-maxWidth', '');
        assert.equal(list.maxWidth, Infinity);
        type('p-items', 'Red,  Green , Blue');
        assert.deepEqual([list.items, line('p-items').text], [['Red', 'Green', 'Blue'], 'Red, Green, Blue']);
    });
    it('the id typed in the panel is the one undo finds the control by', () => {
        scene();
        select('play');
        type('p-id', 'go');
        assert.deepEqual(ids(), ['go', 'sound']);
        type('p-text', 'Go');
        editor.undo();
        assert.deepEqual([editor.selection.id, editor.selection.text], ['go', 'Play']);
    });
    it('the panel follows the control while it moves', () => {
        scene();
        select('play');
        dispatcher.keyDown(keys('ArrowDown'));
        assert.equal(line('p-y').text, '61');
    });
    it('a control of the program shows what its writeState gives, and its events', () => {
        scene();
        const gauge = editor.add('gauge');
        assert.deepEqual([line('p-value').text, line('p-max').text], ['30', '100']);
        type('p-value', '80');
        assert.equal(gauge.value, 80);
        assert.notEqual(line('p-on-change'), null, 'it has onChange: the line of its action is there');
        assert.equal(line('p-on-click'), null);
    });
});

describe('ScreenEditor: the actions in the panel', () => {
    const choose = (id, index) => { const list = line(id); list.selectedIndex = index; list.onChange(); };
    it('a line for each event of the control, with the declared actions', () => {
        scene();
        const play = select('play');
        assert.deepEqual([line('p-on-click').items, line('p-on-click').selectedIndex], [['(none)', 'start', 'quit'], 1]);
        choose('p-on-click', 2);
        assert.deepEqual(play.actions, { click: 'quit' });
        choose('p-on-click', 0);
        assert.deepEqual(play.actions, {});
        editor.undo();
        assert.deepEqual(editor.screen.find('play').actions, { click: 'quit' });
    });
    it('an action that is not declared is shown as such, and kept', () => {
        scene();
        const play = editor.screen.find('play');
        play.actions = { click: 'later' };
        select('play');
        assert.deepEqual([line('p-on-click').items, line('p-on-click').selectedIndex], [['(none)', 'start', 'quit', 'later (not declared)'], 3]);
        choose('p-on-click', 3);
        assert.deepEqual(play.actions, { click: 'later' });
    });
    it('an event that already has an action has its line, even if the class has no method for it', () => {
        scene();
        editor.screen.find('play').actions = { click: 'start', resize: 'quit' };
        select('play');
        assert.equal(line('p-on-resize').selectedIndex, 2);
    });
});
