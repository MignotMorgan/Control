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
import { FactoryDialog } from '../Controls/controldialog.js';
import { Screens } from '../screens.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { runItem } from '../Controls/controlmenu.js';
import { ScreenEditor } from '../Editor/screeneditor.js';
import { PaintRecorder } from './helpers.js';

// Without a browser, the windows are created with a painter that records.
class FactoryWindowRecorder extends FactoryWindow { createPaint(){ return new PaintRecorder(); } }
class FactoryDialogRecorder extends FactoryDialog { createPaint(){ return new PaintRecorder(); } }

// A control of the program: the editor must take it without knowing it.
class Gauge extends Control {
    value = 30;
    max = 100;
    shape = 'round';
    onChange(){}
    writeState(){ return { ...super.writeState(), value: this.value, max: this.max, shape: this.shape }; }
    stateChoices(){ return { ...super.stateChoices(), shape: ['round', 'square'] }; }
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
    editor = new ScreenEditor({ storage: store, storageKey: 'test', screen: starter, windowFactory: FactoryWindowRecorder, dialogFactory: FactoryDialogRecorder, ...options });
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
    it('what is saved is the project: its screens, without what the editor set to design them', () => {
        scene();
        assert.equal(editor.save(), true);
        const project = store.get('test');
        assert.deepEqual([project.project, project.screens.length, project.screens[0].name], [Screens.version, 1, 'main']);
        const json = project.screens[0].screen;
        assert.deepEqual(json, editor.written());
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
    it('a screen saved alone by an earlier version is opened as the screen of the project', () => {
        scene();
        const alone = editor.written();
        const kept = memory();
        kept.set('test', alone);
        scene({ storage: kept, screen: null });
        assert.deepEqual([editor.screens, ids(), editor.canUndo], [['main'], ['play', 'sound'], false]);
        editor.save();
        assert.deepEqual(kept.get('test'), { project: Screens.version, screens: [{ name: 'main', screen: alone }] });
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
        assert.deepEqual(JSON.parse(text), { project: Screens.version, screens: [{ name: 'main', screen: editor.written() }] });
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
    it('a file that holds one screen alone is added to the project, under the name of the file', async () => {
        const files = folder();
        scene({ files });
        const alone = JSON.stringify(editor.written());
        editor.newScreen();
        files.chosen = { name: 'Menu.JSON', text: alone };
        assert.equal(await editor.importFile(), true);
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), status(), editor.canUndo], [['main', 'Menu'], 'Menu', ['play', 'sound'], 'Imported Menu.JSON.', true]);
        assert.equal(await editor.importFile(), true);
        assert.deepEqual(editor.screens, ['main', 'Menu', 'Menu2']);
        editor.showScreen('main');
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
        files.chosen = { name: 'project.json', text: JSON.stringify({ project: Screens.version, screens: [{ name: 'main', screen: editor.written() }, { name: 'bad', screen: editor.screen.find('play').write() }] }) };
        assert.equal(await editor.importFile(), false);
        assert.equal(status(), 'Cannot open: the screen "bad": it is not a window.');
        files.chosen = { name: 'future.json', text: '{"project":99,"screens":[]}' };
        assert.equal(await editor.importFile(), false);
        assert.match(status(), /unknown project version 99/);
        assert.deepEqual([ids(), editor.canUndo, editor.screens], [['play', 'sound'], false, ['main']]);
        assert.equal(Core.controls.length, 3, 'nothing is left of what was tried');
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

describe('ScreenEditor: several controls selected together', () => {
    const both = () => { Core.select([editor.screen.find('play'), editor.screen.find('sound')]); };
    const chosen = () => editor.selected.map(control => control.id);
    const place = id => [editor.screen.find(id).inside.x, editor.screen.find(id).inside.y];
    it('the panel says how many; with one again, it shows its lines', () => {
        scene();
        both();
        assert.deepEqual([chosen(), editor.selection.id, line('nothing').text], [['play', 'sound'], 'sound', '2 controls are selected.\nA value set here is set in each one.']);
        assert.equal(line('p-id'), null);
        select('play');
        assert.deepEqual([line('nothing'), line('p-id').text], [null, 'play']);
    });
    it('the panel shows the values they all have; "(several)" where they differ', () => {
        scene();
        both();
        assert.deepEqual([line('p-id'), line('p-image'), line('p-checked'), line('p-on-click')], [null, null, null, null], 'each one has its own');
        assert.deepEqual([line('p-x').text, line('p-x').placeholder, line('p-y').text, line('p-y').placeholder], ['20', '', '', '(several)']);
        assert.deepEqual([line('p-text').text, line('p-text').placeholder], ['', '(several)']);
        assert.deepEqual([line('p-enabled').checked, line('p-enabled').text], [true, '']);
        editor.screen.find('sound').enabled = false;
        Core.selection = null;
        both();
        assert.deepEqual([line('p-enabled').checked, line('p-enabled').text], [false, '(several)']);
    });
    it('a value typed, checked or chosen there is set in each one: one state to undo', () => {
        scene();
        both();
        type('p-text', 'Go');
        assert.deepEqual([editor.screen.find('play').text, editor.screen.find('sound').text, line('p-text').placeholder], ['Go', 'Go', '']);
        editor.undo();
        assert.deepEqual([editor.screen.find('play').text, editor.screen.find('sound').text, chosen()], ['Play', 'Sound', ['play', 'sound']]);
        // The place: each one goes there, the others do not follow the main one.
        type('p-y', '200');
        assert.deepEqual([place('play'), place('sound')], [[20, 200], [20, 200]]);
        editor.screen.find('sound').enabled = false;
        Core.selection = null;
        both();
        line('p-enabled').checked = true;
        line('p-enabled').notify('change');
        assert.deepEqual([editor.screen.find('play').enabled, editor.screen.find('sound').enabled, line('p-enabled').text], [true, true, '']);
        // A list of choices: nothing chosen when they differ.
        const first = editor.add('gauge'), second = editor.add('gauge');
        second.shape = 'square';
        editor.record();
        Core.select([first, second]);
        const shape = line('p-shape');
        assert.deepEqual([shape.items, shape.selectedIndex], [['round', 'square'], -1]);
        shape.selectedIndex = 1;
        shape.notify('change');
        assert.deepEqual([first.shape, second.shape, line('p-shape').selectedIndex], ['square', 'square', 1]);
        editor.undo();
        assert.deepEqual([editor.screen.find(first.id).shape, editor.screen.find(second.id).shape], ['round', 'square']);
    });
    it('a field left as it was shown changes nothing; a value one control refuses is refused by it alone', () => {
        scene();
        both();
        type('p-text', '');
        assert.deepEqual([editor.screen.find('play').text, editor.screen.find('sound').text], ['Play', 'Sound']);
        type('p-width', 'wide');
        assert.deepEqual([editor.screen.find('play').size.width, editor.screen.find('sound').size.width, editor.canUndo], [120, 160, false]);
        // The lines follow a move by the arrows.
        dispatcher.keyDown(keys('ArrowDown'));
        assert.equal(line('p-y').placeholder, '(several)');
        Core.select([editor.screen, editor.screen.find('play')]);
        assert.deepEqual([line('nothing').text.split('\n')[0], line('p-x').text], ['2 controls are selected.', '20']);
    });
    it('copy and paste take them all, at the same distances, and select the copies: one state to undo', () => {
        scene();
        both();
        assert.deepEqual([editor.copy(), status()], [true, 'Copied 2 controls.']);
        const first = editor.paste();
        assert.deepEqual([first.id, ids(), chosen(), status()], ['button1', ['play', 'sound', 'button1', 'checkBox1'], ['button1', 'checkBox1'], 'Pasted 2 controls.']);
        assert.deepEqual([place('button1'), place('checkBox1')], [[36, 76], [36, 126]]);
        editor.paste();
        assert.deepEqual([chosen(), place('button2'), place('checkBox2')], [['button2', 'checkBox2'], [52, 92], [52, 142]]);
        editor.undo();
        assert.deepEqual(ids(), ['play', 'sound', 'button1', 'checkBox1']);
        // In another screen too.
        editor.addScreen('options');
        editor.paste();
        assert.deepEqual(ids(), ['button1', 'checkBox1']);
    });
    it('duplicate: a copy of each one beside it, in its own parent', () => {
        scene();
        const panel = editor.add('control', 200, 150);
        panel.resize.to(240, 120);
        const label = editor.add('label', 10, 10, panel);
        Core.select([editor.screen.find('play'), label]);
        editor.duplicate();
        assert.deepEqual([chosen(), status(), editor.screen.find('button1').parent === editor.screen, editor.screen.find('label2').parent === panel], [['button1', 'label2'], 'Duplicated 2 controls.', true, true]);
        assert.deepEqual(place('label2'), [26, 26]);
    });
    it('a control inside another one selected with it is copied with it, not twice', () => {
        scene();
        const panel = editor.add('control', 200, 150);
        const label = editor.add('label', 10, 10, panel);
        Core.select([label, panel]);
        editor.copy();
        assert.equal(status(), 'Copied control1.');
        editor.paste();
        assert.deepEqual([chosen(), editor.screen.find('control2').children.map(child => child.id)], [['control2'], ['label2']]);
    });
    it('the order: in front or behind, in the order they had', () => {
        scene();
        editor.add('label');
        both();
        assert.deepEqual([editor.order(true), ids(), status()], [true, ['label1', 'play', 'sound'], '2 controls are in front.']);
        editor.order(false);
        assert.deepEqual([ids(), status()], [['play', 'sound', 'label1'], '2 controls are behind.']);
    });
    it('moved by the arrows, removed by Delete: one state each; undo and redo keep them selected', () => {
        scene();
        both();
        dispatcher.keyDown(keys('ArrowRight', { shift: true }));
        assert.deepEqual([place('play'), place('sound')], [[30, 60], [30, 110]]);
        editor.panel.update();
        editor.undo();
        assert.deepEqual([place('play'), place('sound'), chosen()], [[20, 60], [20, 110], ['play', 'sound']]);
        editor.redo();
        assert.deepEqual([place('play'), chosen()], [[30, 60], ['play', 'sound']]);
        dispatcher.keyDown(keys('Delete'));
        assert.deepEqual([ids(), chosen()], [[], []]);
        editor.panel.update();
        editor.undo();
        assert.deepEqual(ids(), ['play', 'sound']);
    });
    it('a rectangle drawn on the screen selects what it touches; the panel says how many; Delete is one state', () => {
        scene();
        const screen = editor.screen;
        const page = (x, y) => [screen.inside.x + x, screen.inside.y + y];
        dispatcher.pointerDown('left', ...page(300, 250));
        dispatcher.pointerMove(...page(100, 150), 1);
        dispatcher.pointerMove(...page(30, 90), 1);
        dispatcher.pointerUp('left', ...page(30, 90));
        assert.deepEqual([chosen(), line('nothing').text.split('\n')[0]], [['play', 'sound'], '2 controls are selected.']);
        dispatcher.keyDown(keys('Delete'));
        editor.panel.update();
        assert.deepEqual(ids(), []);
        editor.undo();
        assert.deepEqual(ids(), ['play', 'sound']);
    });
    it('"Align…" lines them up on the ends of the group: one state to undo; the list shows its title again', () => {
        scene();
        editor.add('label', 200, 30);
        Core.select(['play', 'sound', 'label1'].map(id => editor.screen.find(id)));
        const align = editor.tools.find('align');
        assert.deepEqual([align.items.slice(0, 3), align.items.length, align.selectedIndex], [['Align…', 'Left (Ctrl+Shift+←)', 'Centre'], 12, 0]);
        align.selectedIndex = align.items.indexOf('Top (Ctrl+Shift+↑)');
        align.notify('change');
        assert.deepEqual([place('play'), place('sound'), place('label1'), status(), align.selectedIndex], [[20, 30], [20, 30], [200, 30], '3 controls aligned at the top.', 0]);
        assert.deepEqual(chosen(), ['play', 'sound', 'label1']);
        editor.undo();
        assert.deepEqual([place('play'), place('sound'), chosen()], [[20, 60], [20, 110], ['play', 'sound', 'label1']]);
        assert.equal(editor.align('width'), true);
        assert.deepEqual([editor.screen.find('play').size.width, editor.screen.find('sound').size.width, status()], [160, 160, '3 controls given the same width.']);
        // Picking the title does nothing.
        align.selectedIndex = 0;
        align.notify('change');
        assert.equal(status(), '3 controls given the same width.');
    });
    it('Ctrl+Shift and an arrow line them up on that side, Cmd+Shift too; Ctrl+Z takes it back', () => {
        scene();
        editor.add('label', 200, 30);
        Core.select(['play', 'sound', 'label1'].map(id => editor.screen.find(id)));
        const before = ['play', 'sound', 'label1'].map(place);
        assert.equal(dispatcher.keyDown(keys('ArrowUp', { ctrl: true, shift: true })), true);
        assert.deepEqual([place('play'), place('sound'), place('label1'), status()], [[20, 30], [20, 30], [200, 30], '3 controls aligned at the top.']);
        editor.undo();
        assert.deepEqual(['play', 'sound', 'label1'].map(place), before);
        dispatcher.keyDown(keys('ArrowRight', { meta: true, shift: true }));
        assert.equal(status(), '3 controls aligned right.');
        const right = id => place(id)[0] + editor.screen.find(id).size.width;
        assert.deepEqual([right('play'), right('sound')], [right('label1'), right('label1')]);
        dispatcher.keyDown(keys('ArrowLeft', { ctrl: true, shift: true }));
        dispatcher.keyDown(keys('ArrowDown', { ctrl: true, shift: true }));
        assert.equal(status(), '3 controls aligned at the bottom.');
        assert.deepEqual(chosen(), ['play', 'sound', 'label1']);
    });
    it('Ctrl+Shift and an arrow: a word with one control; nothing while a field has the keys, nor without both keys', () => {
        scene();
        select('play');
        dispatcher.keyDown(keys('ArrowLeft', { ctrl: true, shift: true }));
        assert.equal(status(), 'Select two controls or more.');
        both();
        const before = [place('play'), place('sound')];
        // Ctrl alone or Shift alone with an arrow is not the shortcut (Shift and an arrow moves by ten).
        dispatcher.keyDown(keys('ArrowUp', { ctrl: true }));
        assert.deepEqual([place('play'), place('sound')], before);
        // A field of the panel has the keys: they are its own, nothing is lined up.
        const said = status();
        Core.focus = editor.panel.find('p-text');
        dispatcher.keyDown(keys('ArrowUp', { ctrl: true, shift: true }));
        dispatcher.keyDown(keys('ArrowDown', { ctrl: true, shift: true }));
        assert.deepEqual([place('play'), place('sound'), status()], [...before, said]);
        // A check box of the panel does not use the arrows: they are not given to the selection either.
        Core.focus = editor.panel.find('p-enabled');
        assert.notEqual(Core.focus, null);
        dispatcher.keyDown(keys('ArrowUp', { ctrl: true, shift: true }));
        assert.deepEqual([place('play'), place('sound'), status()], [...before, said]);
    });
    it('"Align…" with too few controls, a docked one, or an unknown way: a word, and nothing changes', () => {
        scene();
        select('play');
        assert.deepEqual([editor.align('left'), status()], [false, 'Select two controls or more.']);
        both();
        assert.deepEqual([editor.align('across'), status()], [false, 'Select three controls or more.']);
        assert.deepEqual([editor.align('diagonal'), status()], [false, 'No alignment is named\n"diagonal".']);
        editor.screen.find('sound').dock = 'top';
        assert.deepEqual([editor.align('left'), editor.canRedo], [false, false]);
    });
    it('the screen itself is never removed with them; nothing chosen, nothing is done', () => {
        scene();
        Core.select([editor.screen, editor.screen.find('play')]);
        dispatcher.keyDown(keys('Delete'));
        assert.deepEqual(ids(), ['play', 'sound']);
        select('screen');
        assert.deepEqual([editor.copy(), editor.duplicate(), editor.order(true), status()], [false, null, false, 'Select a control of the screen first.']);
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
    it('under each event, the text its action receives: typed, kept when the action changes, saved, undone', () => {
        scene();
        const play = select('play');
        assert.equal(line('p-on-click-value').text, '');
        type('p-on-click-value', ' options ');
        assert.deepEqual(play.actions, { click: { action: 'start', value: 'options' } });
        assert.equal(line('p-on-click-value').text, 'options');
        assert.deepEqual(editor.written().control.children[0].actions, { click: { action: 'start', value: 'options' } });
        choose('p-on-click', 2);
        assert.deepEqual(play.actions, { click: { action: 'quit', value: 'options' } });
        assert.deepEqual([line('p-on-click').selectedIndex, line('p-on-click-value').text], [2, 'options']);
        type('p-on-click-value', '');
        assert.deepEqual(play.actions, { click: 'quit' });
        editor.undo();
        assert.deepEqual(editor.screen.find('play').actions, { click: { action: 'quit', value: 'options' } });
        select('play');
        assert.equal(line('p-on-click-value').text, 'options');
        choose('p-on-click', 0);
        assert.deepEqual([editor.screen.find('play').actions, line('p-on-click-value').text], [{}, '']);
    });
    it('a value without an action is not kept, and the editor says why', () => {
        scene();
        const sound = select('sound');
        type('p-on-change-value', 'loud');
        assert.deepEqual([sound.actions, line('p-on-change-value').text, status()], [{}, '', 'Choose an action first.']);
    });
    it('an action that is not declared keeps its value', () => {
        scene();
        const play = editor.screen.find('play');
        play.actions = { click: { action: 'later', value: 'soon' } };
        select('play');
        assert.deepEqual([line('p-on-click').items.at(-1), line('p-on-click').selectedIndex, line('p-on-click-value').text], ['later (not declared)', 3, 'soon']);
        choose('p-on-click', 3);
        type('p-on-click-value', 'now');
        assert.deepEqual(play.actions, { click: { action: 'later', value: 'now' } });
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

describe('ScreenEditor: the content of a tree, a menu bar, tabs and a table', () => {
    const win = id => editor.contentWindow === null ? null : editor.contentWindow.find(id);
    it('a tree: a line for each node, two spaces to put it under the one above; open nodes stay open', () => {
        scene();
        const tree = editor.add('tree');
        assert.equal(editor.contentText(), 'One\n  Two\nThree');
        assert.equal(editor.setContentText('Weapons\n  Sword\n  Bow\n    Long bow\n\nOne\n  Two\n\tTab\nAlone'), true);
        assert.deepEqual(tree.roots, [{ text: 'Weapons', children: [{ text: 'Sword' }, { text: 'Bow', children: [{ text: 'Long bow' }] }] },
            { text: 'One', expanded: true, children: [{ text: 'Two' }, { text: 'Tab' }] }, { text: 'Alone' }]);
        assert.equal(editor.contentText(), 'Weapons\n  Sword\n  Bow\n    Long bow\nOne\n  Two\n  Tab\nAlone');
        assert.deepEqual(editor.written().control.children.at(-1).roots, tree.roots, 'saved with the screen');
        editor.undo();
        assert.equal(editor.contentText(editor.screen.find(tree.id)), 'One\n  Two\nThree');
    });
    it('a menu bar: menus, items with an action and a shortcut, separators, sub-menus', () => {
        scene();
        const bar = editor.add('menuBar');
        assert.equal(editor.contentText(), 'Menu\n  One\n  Two');
        bar.menus[0].items[1].enabled = false;
        editor.setContentText('File\n  New = start | Ctrl+N\n  Open | Ctrl+O\n  ---\n  Recent\n    a \\= b \\| c\n  Quit = quit\nMenu\n  Two = start\nEmpty');
        assert.deepEqual(bar.menus, [
            { text: 'File', items: [{ text: 'New', action: 'start', shortcut: 'Ctrl+N' }, { text: 'Open', shortcut: 'Ctrl+O' }, { separator: true },
                { text: 'Recent', items: [{ text: 'a = b | c' }] }, { text: 'Quit', action: 'quit' }] },
            { text: 'Menu', items: [{ enabled: false, text: 'Two', action: 'start' }] },
            { text: 'Empty', items: [] }]);
        assert.equal(editor.contentText(), 'File\n  New = start | Ctrl+N\n  Open | Ctrl+O\n  -\n  Recent\n    a \\= b \\| c\n  Quit = quit\nMenu\n  Two = start\nEmpty');
        assert.deepEqual(editor.written().control.children.at(-1).menus, bar.menus);
    });
    it('a menu bar: an item gives a value to its action after ":"; the value may hold any sign but a bare |', () => {
        scene();
        const bar = editor.add('menuBar');
        bar.menus[0].items[0].value = 'old';
        editor.setContentText('Go\n  Options = start : options | Ctrl+O\n  Say = start: a = b : c \\| d\n  One = quit\n  None = : lost\n  Odd = my\\:name : x\n  Two = start :');
        assert.deepEqual(bar.menus, [{ text: 'Go', items: [{ text: 'Options', action: 'start', value: 'options', shortcut: 'Ctrl+O' }, { text: 'Say', action: 'start', value: 'a = b : c | d' },
            { text: 'One', action: 'quit' }, { text: 'None' }, { text: 'Odd', action: 'my:name', value: 'x' }, { text: 'Two', action: 'start' }] }]);
        assert.equal(editor.contentText(), 'Go\n  Options = start : options | Ctrl+O\n  Say = start : a = b : c \\| d\n  One = quit\n  None\n  Odd = my\\:name : x\n  Two = start');
        const told = [];
        Actions.register('start', (control, value, item) => told.push([control.id, value, item.text]));
        runItem(bar.menus[0].items[1], bar);
        assert.deepEqual(told, [[bar.id, 'a = b : c | d', 'Say']]);
        assert.deepEqual(editor.written().control.children.at(-1).menus, bar.menus);
    });
    it('tabs: a press on a title, while they are designed, selects the tabs and shows that page; it is undone', () => {
        scene();
        const tabs = editor.add('tabs');
        let changes = 0;
        tabs.onChange = () => changes++;
        dispatcher.frame();
        const press = index => {
            const title = tabs.titles()[index];
            const x = tabs.form.inside.x + tabs.absolute.x + title.x + 5, y = tabs.form.inside.y + tabs.absolute.y + 5;
            dispatcher.pointerMove(x, y);
            dispatcher.pointerDown('left', x, y);
            dispatcher.pointerUp('left', x, y);
            dispatcher.frame();
        };
        select('play');
        assert.equal(tabs.selectedIndex, 0);
        press(1);
        assert.deepEqual([editor.selection, tabs.selectedIndex, changes, tabs.pages[1].control.visible, tabs.pages[0].control.visible], [tabs, 1, 0, true, false]);
        assert.equal(line('p-selectedIndex').text, '1', 'the panel follows');
        assert.equal(editor.written().control.children.at(-1).selectedIndex, 1);
        press(0);
        assert.equal(tabs.selectedIndex, 0);
        editor.undo();
        assert.equal(editor.screen.find(tabs.id).selectedIndex, 1);
        // In use, the same press uses the tabs: onChange is called.
        editor.trying = true;
        const used = editor.screen.find(tabs.id);
        used.onChange = () => changes++;
        const title = used.titles()[0];
        const x = used.form.inside.x + used.absolute.x + title.x + 5, y = used.form.inside.y + used.absolute.y + 5;
        dispatcher.pointerMove(x, y);
        dispatcher.pointerDown('left', x, y);
        dispatcher.pointerUp('left', x, y);
        assert.deepEqual([used.selectedIndex, changes], [0, 1]);
    });
    it('tabs: a line for each page; the pages keep what they contain, a line more adds one, a line less removes the last', () => {
        scene();
        const tabs = editor.add('tabs');
        assert.equal(editor.contentText(), 'One\nTwo');
        const [first, second] = tabs.pages.map(page => page.control);
        assert.deepEqual([first.id, second.id, first.type, first.canDrop, first.canMove, first.canResize], ['page1', 'page2', 'control', true, false, false]);
        const inside = editor.add('button', 10, 10, first);
        assert.equal(inside.parent, first);
        select(tabs.id);
        editor.setContentText('Sound\nKeys\nScreen');
        assert.deepEqual(tabs.pages.map(page => [page.title, page.control.id]), [['Sound', 'page1'], ['Keys', 'page2'], ['Screen', 'page3']]);
        assert.deepEqual([tabs.pages[0].control, inside.parent, tabs.pages[2].control.canDrop], [first, first, true]);
        editor.setContentText('Sound');
        assert.deepEqual([tabs.pages.map(page => page.title), second.desktop, editor.screen.find(inside.id)], [['Sound'], null, inside]);
        editor.undo();
        const again = editor.screen.find(tabs.id);
        assert.deepEqual(again.pages.map(page => [page.title, page.control.id]), [['Sound', 'page1'], ['Keys', 'page2'], ['Screen', 'page3']]);
        assert.notEqual(again.pages[0].control.find(inside.id), null);
        assert.equal(again.pages[1].control.canDrop, true, 'a page read again takes what is dropped on it');
    });
    it('a type is dropped in a page as in the window, and a copy pasted beside a page becomes a page', () => {
        scene();
        const tabs = editor.add('tabs');
        const page = tabs.pages[0].control;
        // The page takes the room below the bar at the next frame.
        dispatcher.frame();
        assert.deepEqual([page.size.width, page.size.height], [218, 89]);
        page.events.emit('drop', { source: editor.tools.find('palette'), data: 'label', x: 30, y: 40 });
        const label = editor.selection;
        assert.deepEqual([label.type, label.parent, label.inside.x - page.inside.x, label.inside.y - page.inside.y], ['label', page, 30, 40]);
        select(page.id);
        const copy = editor.duplicate();
        assert.deepEqual([tabs.pages.length, tabs.pages[2].control, tabs.pages[2].title, copy.children.length, copy.canMove], [3, copy, 'Page 3', 1, false]);
    });
    it('a table: the titles of the columns, then the rows; a column keeps its width and its key, a number stays a number', () => {
        scene();
        const table = editor.add('table');
        assert.equal(editor.contentText(), 'Name | Value\nOne | 1\nTwo | 2');
        assert.equal(line('p-items'), null, 'the rows are edited with the columns');
        table.columns[1].width = 60;
        editor.setContentText('Object | Price | Note\nSword | 12 | sharp \\| heavy\nBow | 8,5\n\nShield');
        assert.deepEqual(table.columns, [{ title: 'Object', key: 'Name' }, { title: 'Price', key: 'Value', width: 60 }, { title: 'Note', key: 'Note' }]);
        assert.deepEqual(table.items, [{ Name: 'Sword', Value: 12, Note: 'sharp | heavy' }, { Name: 'Bow', Value: '8,5', Note: '' }, { Name: 'Shield', Value: '', Note: '' }]);
        assert.equal(editor.contentText(), 'Object | Price | Note\nSword | 12 | sharp \\| heavy\nBow | 8,5 | \nShield |  | ');
        assert.deepEqual(editor.written().control.children.at(-1).items, table.items, 'saved with the screen');
        editor.setContentText('A | A |  | A');
        assert.deepEqual([table.columns.map(column => column.key), table.items], [['Name', 'Value', 'Note', 'A'], []]);
        editor.setContentText('');
        assert.deepEqual([table.columns, table.items], [[], []]);
        editor.setContentText('X | X');
        assert.deepEqual(table.columns.map(column => column.key), ['X', 'X2']);
    });
    it('the rows a program gave, which are not plain values, are left alone', () => {
        scene();
        const table = editor.add('table');
        const rows = [{ Name: 'a', more: { deep: true } }];
        table.items = rows;
        assert.equal(editor.contentText(), 'Name | Value');
        editor.setContentText('Title | Value\nignored | 1');
        assert.deepEqual([table.columns[0].title, table.items], ['Title', rows]);
    });
    it('the panel has a button for the content; it opens the window "Content", Apply sets it and closes', () => {
        scene();
        const tree = editor.add('tree');
        assert.deepEqual([line('p-roots').text, editor.contentWindow], ['Edit…', null]);
        line('p-roots').onClick();
        assert.deepEqual([editor.contentWindow.id, editor.contentWindow.title, win('content-text').text, Core.focus], ['content', 'Content of ' + tree.id, 'One\n  Two\nThree', win('content-text')]);
        assert.match(win('content-help').text, /Two spaces/);
        win('content-text').setText('Alone');
        win('content-apply').onClick();
        assert.deepEqual([tree.roots, editor.contentWindow, Core.focus, Core.selection], [[{ text: 'Alone' }], null, null, tree]);
        assert.equal(Core.controls.some(control => control.id === 'content'), false);
        editor.undo();
        assert.deepEqual(editor.screen.find(tree.id).roots.length, 2);
    });
    it('Cancel changes nothing; selecting another control, undo or a new screen close the window', () => {
        scene();
        const tree = editor.add('tree');
        editor.editContent();
        win('content-text').setText('Alone');
        win('content-cancel').onClick();
        assert.deepEqual([tree.roots.length, editor.contentWindow, editor.canUndo], [2, null, true]);
        editor.editContent();
        select('play');
        assert.equal(editor.contentWindow, null);
        editor.editContent(tree);
        editor.undo();
        assert.equal(editor.contentWindow, null);
        editor.add('tree');
        editor.editContent();
        editor.newScreen();
        assert.equal(editor.contentWindow, null);
        editor.add('tabs');
        editor.editContent();
        editor.dispose();
        assert.equal(Core.controls.length, 0);
    });
    it('a control without content has no button, and says so', () => {
        scene();
        select('play');
        assert.deepEqual([editor.contentText(), editor.setContentText('x'), editor.editContent(), editor.contentWindow], [null, false, null, null]);
        Core.selection = null;
        assert.deepEqual([editor.contentText(), editor.editContent()], [null, null]);
    });
    it('a menu drawn in the editor calls its actions once the screen is read by a program', () => {
        scene();
        const told = [];
        Actions.register('start', (control, value, item) => told.push([control.id, item.text]));
        const bar = editor.add('menuBar');
        editor.setContentText('Game\n  Play = start');
        const json = JSON.parse(JSON.stringify(editor.written()));
        editor.dispose();
        const copy = Controls.fromJSON(json).find(bar.id);
        assert.deepEqual(copy.menus, [{ text: 'Game', items: [{ text: 'Play', action: 'start' }] }]);
        runItem(copy.menus[0].items[0], copy);
        assert.deepEqual(told, [[bar.id, 'Play']]);
    });
});

describe('ScreenEditor: the screens of a project', () => {
    const list = () => editor.tools.find('screens');
    /** Lets the promises of a dialogue box go on. */
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    it('a project starts with one screen, "main"; a screen is added empty, named, and shown to be designed', () => {
        scene();
        assert.deepEqual([editor.screens, editor.currentScreen, list().items, list().selectedIndex], [['main'], 'main', ['main'], 0]);
        assert.equal(editor.addScreen(), true);
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), editor.screen.selecting, editor.canUndo], [['main', 'screen2'], 'screen2', [], true, true]);
        assert.deepEqual([list().items, list().selectedIndex, status()], [['main', 'screen2'], 1, 'Added the screen\n"screen2".']);
        assert.equal(editor.addScreen(' options '), true);
        assert.deepEqual([editor.screens, editor.currentScreen], [['main', 'screen2', 'options'], 'options']);
        assert.equal(Core.controls.filter(control => control.id === 'screen').length, 1, 'one screen is shown at a time');
        assert.deepEqual([editor.addScreen('options'), status()], [false, 'A screen is already named\n"options".']);
        assert.deepEqual([editor.addScreen('  '), status()], [false, 'A screen needs a name.']);
        assert.deepEqual(editor.screens, ['main', 'screen2', 'options']);
    });
    it('each screen keeps what was drawn in it, and its own states to undo', () => {
        scene();
        editor.add('gauge');
        editor.addScreen('options');
        editor.add('label');
        editor.add('button');
        assert.deepEqual(ids(), ['label1', 'button1']);
        assert.equal(editor.showScreen('main'), true);
        assert.deepEqual([ids(), editor.currentScreen, list().selectedIndex, status()], [['play', 'sound', 'gauge1'], 'main', 0, 'Showing "main".']);
        editor.undo();
        assert.deepEqual([ids(), editor.canUndo, editor.canRedo], [['play', 'sound'], false, true]);
        editor.showScreen('options');
        assert.deepEqual([ids(), editor.canUndo], [['label1', 'button1'], true]);
        editor.undo();
        editor.showScreen('main');
        editor.redo();
        editor.showScreen('options');
        assert.deepEqual([ids(), editor.canRedo], [['label1'], true]);
        assert.deepEqual([editor.showScreen('nowhere'), status(), editor.currentScreen], [false, 'No screen is named\n"nowhere".', 'options']);
    });
    it('a gesture that was not noted yet is noted when the screen goes away', () => {
        scene();
        const play = select('play');
        dispatcher.keyDown(keys('ArrowRight'));
        editor.addScreen('options');
        editor.showScreen('main');
        assert.deepEqual([editor.screen.find('play').inside.x, editor.canUndo], [play.inside.x, true]);
        editor.undo();
        assert.equal(editor.screen.find('play').inside.x, 20);
    });
    it('the list of the tools chooses the screen being designed', () => {
        scene();
        editor.addScreen('options');
        list().selectedIndex = 0;
        list().onChange();
        assert.deepEqual([editor.currentScreen, ids()], ['main', ['play', 'sound']]);
        editor.tools.find('screen-add').onClick();
        assert.deepEqual([editor.screens, editor.currentScreen], [['main', 'options', 'screen2'], 'screen2']);
    });
    it('a screen is renamed and removed; a project keeps one screen', () => {
        scene();
        editor.addScreen('options');
        editor.addScreen('credits');
        assert.equal(editor.renameScreen(' about '), true);
        assert.deepEqual([editor.screens, editor.currentScreen, list().items, status()], [['main', 'options', 'about'], 'about', ['main', 'options', 'about'], 'Renamed as\n"about".']);
        assert.deepEqual([editor.renameScreen('main'), status()], [false, 'A screen is already named\n"main".']);
        assert.deepEqual([editor.renameScreen('about'), editor.renameScreen('menu', 'main'), editor.renameScreen('x', 'nowhere')], [true, true, false]);
        assert.deepEqual([editor.screens, editor.currentScreen], [['menu', 'options', 'about'], 'about']);
        editor.add('label');
        // Removing another screen keeps the one being designed; removing that one shows the next, or the last.
        assert.equal(editor.removeScreen('menu'), true);
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), list().selectedIndex], [['options', 'about'], 'about', ['label1'], 1]);
        assert.equal(editor.removeScreen(), true);
        assert.deepEqual([editor.screens, editor.currentScreen, ids()], [['options'], 'options', []]);
        assert.deepEqual([editor.removeScreen(), status(), editor.removeScreen('nowhere')], [false, 'A project keeps one screen.', false]);
        assert.equal(Core.controls.filter(control => control.id === 'screen').length, 1);
    });
    it('the buttons Rename and Remove ask in a box: the name, and before removing', async () => {
        scene();
        editor.addScreen('options');
        editor.tools.find('screen-rename').onClick();
        assert.deepEqual([Core.modal.prompt, Core.modal.value], [true, 'options']);
        Core.modal.answer('settings');
        await settle();
        assert.deepEqual([editor.screens, Core.modal], [['main', 'settings'], null]);
        editor.tools.find('screen-rename').onClick();
        Core.modal.answer(null);
        await settle();
        assert.deepEqual(editor.screens, ['main', 'settings']);
        editor.tools.find('screen-remove').onClick();
        assert.equal(Core.modal.text, 'Remove the screen "settings"?\n"Undo" brings it back.');
        Core.modal.answer(false);
        await settle();
        assert.deepEqual(editor.screens, ['main', 'settings']);
        editor.tools.find('screen-remove').onClick();
        Core.modal.answer(true);
        await settle();
        assert.deepEqual([editor.screens, editor.currentScreen], [['main'], 'main']);
        editor.tools.find('screen-remove').onClick();
        assert.deepEqual([Core.modal, status()], [null, 'A project keeps one screen.']);
    });
    it('the project is saved and opened with all its screens; a new editor shows the first one', () => {
        scene();
        editor.addScreen('options');
        editor.add('gauge').value = 60;
        editor.save();
        const project = store.get('test');
        assert.deepEqual(project.screens.map(entry => [entry.name, (entry.screen.control.children ?? []).map(child => child.id)]), [['main', ['play', 'sound']], ['options', ['gauge1']]]);
        assert.deepEqual(project, editor.writtenProject());
        assert.ok(!JSON.stringify(project).includes('canMove'));
        scene({ storage: store });
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), editor.canUndo], [['main', 'options'], 'main', ['play', 'sound'], false]);
        editor.showScreen('options');
        assert.deepEqual([editor.screen.find('gauge1').value, editor.screen.find('gauge1').canMove, editor.canUndo], [60, true, false]);
    });
    it('opening a project: a screen of the same name gets a state that is undone; the others are added or removed', () => {
        scene();
        editor.addScreen('options');
        editor.save();
        editor.add('label');
        editor.addScreen('credits');
        editor.showScreen('main');
        editor.add('gauge');
        assert.equal(editor.open(), true);
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), status()], [['main', 'options'], 'main', ['play', 'sound'], 'Opened.']);
        editor.undo();
        assert.deepEqual(ids(), ['play', 'sound', 'gauge1']);
        editor.showScreen('options');
        assert.deepEqual(ids(), []);
        editor.undo();
        assert.deepEqual(ids(), ['label1']);
        // Read again without a change: no state is added.
        editor.save();
        editor.open();
        editor.undo();
        assert.deepEqual([ids(), editor.canUndo], [[], false]);
    });
    it('load takes a project given by the program, and writtenProject gives it back', () => {
        scene();
        const screen = editor.written();
        const project = { project: Screens.version, screens: [{ name: 'menu', screen }, { name: 'credits', screen }] };
        assert.equal(editor.load(project), true);
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), list().items], [['menu', 'credits'], 'menu', ['play', 'sound'], ['menu', 'credits']]);
        assert.deepEqual(editor.writtenProject(), project);
        assert.deepEqual([editor.load({ project: Screens.version, screens: [] }), editor.screens], [false, ['menu', 'credits']]);
        assert.match(status(), /at least one screen/);
    });
    it('tried, an action opens another screen to be tried too; the end of the trial comes back to the screen being designed', () => {
        scene();
        Actions.register('openScreen', (control, value) => editor.openScreen(value));
        editor.screen.find('play').actions = { click: { action: 'openScreen', value: 'options' } };
        editor.addScreen('options');
        const back = editor.add('button');
        back.actions = { click: { action: 'openScreen', value: 'main' } };
        editor.add('checkBox', 20, 100);
        editor.showScreen('main');
        editor.trying = true;
        const click = id => {
            const control = editor.screen.find(id);
            const x = control.form.inside.x + control.absolute.x + 5, y = control.form.inside.y + control.absolute.y + 5;
            dispatcher.pointerMove(x, y);
            dispatcher.pointerDown('left', x, y);
            dispatcher.pointerUp('left', x, y);
            dispatcher.frame();
        };
        click('play');
        assert.deepEqual([editor.currentScreen, ids(), editor.trying, Core.editing], ['options', ['button1', 'checkBox1'], true, false]);
        click('checkBox1');
        assert.equal(editor.screen.find('checkBox1').checked, true);
        click('button1');
        assert.deepEqual([editor.currentScreen, ids()], ['main', ['play', 'sound']]);
        click('play');
        assert.equal(editor.screen.find('checkBox1').checked, false, 'a screen opens as it was drawn');
        // The trial ends on "options": the screen that was designed, "main", comes back; "options" stays as drawn.
        click('checkBox1');
        editor.trying = false;
        assert.deepEqual([editor.currentScreen, ids(), Core.editing, list().selectedIndex], ['main', ['play', 'sound'], true, 0]);
        assert.equal(Core.controls.filter(control => control.id === 'screen').length, 1);
        editor.showScreen('options');
        assert.equal(editor.screen.find('checkBox1').checked, false);
        editor.showScreen('main');
        // Edited, the same action shows the screen to be designed, and stays there.
        assert.equal(editor.openScreen('options'), true);
        editor.trying = true;
        editor.trying = false;
        assert.equal(editor.currentScreen, 'options');
        assert.deepEqual([editor.openScreen('nowhere'), status()], [false, 'No screen is named\n"nowhere".']);
    });
    it('New empties the screen being designed only', () => {
        scene();
        editor.addScreen('options');
        editor.add('label');
        editor.newScreen();
        assert.deepEqual([ids(), editor.screens], [[], ['main', 'options']]);
        editor.undo();
        assert.deepEqual(ids(), ['label1']);
        editor.showScreen('main');
        assert.deepEqual(ids(), ['play', 'sound']);
        editor.dispose();
        assert.equal(Core.controls.length, 0);
    });
    it('renaming a screen rewrites the actions that open it, in every screen, in the menus and in the states to undo', () => {
        scene();
        Actions.register('openScreen', () => {});
        const play = editor.screen.find('play');
        play.actions = { click: { action: 'openScreen', value: 'options' }, move: { action: 'start', value: 'options' } };
        editor.record();
        const bar = editor.add('menuBar');
        editor.setContentText('Go\n  Options = openOver : options\n  Other = openScreen : main\n  Say = start : options');
        editor.addScreen('options');
        const back = editor.add('button');
        back.actions = { click: { action: 'openScreen', value: 'options' } };
        editor.record();
        select('button1');
        assert.equal(editor.renameScreen('settings'), true);
        assert.equal(status(), 'Renamed as "settings".\n3 actions follow.');
        const again = editor.screen.find('button1');
        assert.deepEqual(again.actions, { click: { action: 'openScreen', value: 'settings' } });
        assert.equal(editor.selection, again, 'the selected control stays selected');
        editor.showScreen('main');
        assert.deepEqual(editor.screen.find('play').actions, { click: { action: 'openScreen', value: 'settings' }, move: { action: 'start', value: 'options' } });
        assert.deepEqual(editor.screen.find(bar.id).menus[0].items.map(item => item.value), ['settings', 'main', 'options']);
        // A state before the renaming names the screen as it is called now.
        editor.undo();
        assert.deepEqual([editor.screen.find(bar.id).menus[0].items.length, editor.screen.find('play').actions.click.value], [2, 'settings']);
        assert.deepEqual([editor.renameScreen('settings', 'settings'), status()], [true, 'Renamed as\n"settings".']);
        // Undone, the renaming gives the old name back to the actions too.
        editor.showScreen('settings');
        editor.undo();
        assert.deepEqual([editor.screens, status(), editor.screen.find('button1').actions.click.value], [['main', 'options'], 'Undone: renaming "options".', 'options']);
        editor.showScreen('main');
        assert.equal(editor.screen.find('play').actions.click.value, 'options');
    });
    it('the option screenActions names the actions whose value is a screen', () => {
        scene({ screenActions: ['goTo'] });
        editor.screen.find('play').actions = { click: { action: 'goTo', value: 'main' } };
        editor.screen.find('sound').actions = { change: { action: 'openScreen', value: 'main' } };
        editor.renameScreen('menu');
        assert.deepEqual([editor.screen.find('play').actions.click.value, editor.screen.find('sound').actions.change.value], ['menu', 'main']);
    });
    it('the value of an action that opens a screen is chosen among the screens; one that is not found is shown as such', () => {
        scene();
        Actions.register('openScreen', () => {});
        editor.addScreen('options');
        editor.showScreen('main');
        const play = select('play');
        assert.equal(line('p-on-click-value').items, undefined, 'a text for the other actions');
        // The action is chosen: at the next frame, the line under it lists the screens.
        const actions = line('p-on-click');
        actions.selectedIndex = actions.items.indexOf('openScreen');
        actions.onChange();
        dispatcher.frame();
        const screens = () => line('p-on-click-value');
        assert.deepEqual([screens().items, screens().selectedIndex, play.actions], [['(none)', 'main', 'options'], 0, { click: 'openScreen' }]);
        screens().selectedIndex = 2;
        screens().onChange();
        assert.deepEqual(play.actions, { click: { action: 'openScreen', value: 'options' } });
        // The list follows the project: a screen added, renamed, removed.
        editor.addScreen('credits');
        editor.showScreen('main');
        select('play');
        assert.deepEqual([screens().items, screens().selectedIndex], [['(none)', 'main', 'options', 'credits'], 2]);
        editor.removeScreen('options');
        assert.deepEqual([screens().items, screens().selectedIndex], [['(none)', 'main', 'credits', 'options (not found)'], 3]);
        screens().onChange();
        assert.equal(editor.screen.find('play').actions.click.value, 'options', 'kept until another is chosen');
        screens().selectedIndex = 0;
        screens().onChange();
        assert.deepEqual(editor.screen.find('play').actions, { click: 'openScreen' });
        editor.undo();
        assert.equal(editor.screen.find('play').actions.click.value, 'options');
        // Another action: the line is a text again.
        select('play');
        line('p-on-click').selectedIndex = 1;
        line('p-on-click').onChange();
        dispatcher.frame();
        assert.deepEqual([line('p-on-click-value').items, line('p-on-click-value').text], [undefined, 'options']);
    });
    it('tried, a screen is shown over another, which waits behind it; it is closed, and the end of the trial closes them all', () => {
        scene();
        Actions.register('openOver', (control, value) => editor.openOver(value));
        Actions.register('closeScreen', () => editor.closeScreen());
        Actions.register('openScreen', (control, value) => editor.openScreen(value));
        editor.screen.find('play').actions = { click: { action: 'openOver', value: 'quit' } };
        editor.addScreen('quit');
        editor.screen.move.to(300, 380);
        editor.add('button', 20, 20).actions = { click: 'closeScreen' };
        editor.add('button', 20, 80).actions = { click: { action: 'openScreen', value: 'main' } };
        editor.add('button', 20, 140).actions = { click: { action: 'openOver', value: 'quit' } };
        editor.showScreen('main');
        const click = (window, id) => {
            const control = window.find(id);
            const x = control.form.inside.x + control.absolute.x + 5, y = control.form.inside.y + control.absolute.y + 5;
            dispatcher.pointerMove(x, y);
            dispatcher.pointerDown('left', x, y);
            dispatcher.pointerUp('left', x, y);
            dispatcher.frame();
        };
        const overs = () => Core.controls.filter(control => control.id === 'over');
        // Edited, the action shows the screen to be designed.
        assert.deepEqual([editor.closeScreen(), status()], [false, 'No screen is shown\nover another.']);
        assert.deepEqual([editor.openOver('quit'), editor.currentScreen, overs().length], [true, 'quit', 0]);
        editor.showScreen('main');
        const main = editor.screen, written = JSON.stringify(editor.written());
        editor.trying = true;
        click(main, 'play');
        assert.deepEqual([overs().length, editor.currentScreen, editor.screen, status()], [1, 'main', main, '"quit" is shown\nover the screen.']);
        assert.deepEqual([overs()[0].children.map(child => child.id), overs()[0].selecting, Core.modal], [['button1', 'button2', 'button3'], false, null]);
        // The screen behind waits: its check box is not reached, and a click does not bring it in front.
        click(main, 'sound');
        assert.deepEqual([main.find('sound').checked, Core.controls.at(-1)], [false, overs()[0]]);
        // Over the screen in front, another; each is closed in its turn.
        click(overs()[0], 'button3');
        assert.equal(overs().length, 2);
        overs()[1].move.to(800, 380);
        dispatcher.frame();
        click(overs()[0], 'button1');
        assert.equal(overs().length, 2, 'the one behind waits too');
        click(overs()[1], 'button1');
        click(overs()[0], 'button1');
        assert.deepEqual([overs().length, status()], [0, 'Closed "quit".']);
        click(main, 'sound');
        assert.equal(main.find('sound').checked, true, 'the screen behind is used again');
        main.find('sound').checked = false;
        assert.equal(JSON.stringify(editor.written()), written, 'nothing is left in the screen');
        // An action that opens a screen closes what was over; the end of the trial too.
        click(main, 'play');
        click(overs()[0], 'button2');
        assert.deepEqual([overs().length, editor.currentScreen], [0, 'main']);
        click(editor.screen, 'play');
        editor.trying = false;
        assert.deepEqual([overs().length, editor.currentScreen, JSON.stringify(editor.written()), editor.screen.raise], [0, 'main', written, true]);
        assert.deepEqual([editor.trying = true, editor.openOver('nowhere'), status()], [true, false, 'No screen is named\n"nowhere".']);
        editor.openOver('quit');
        editor.dispose();
        assert.equal(Core.controls.length, 0);
    });
    it('a screen is moved earlier or later in the project; the first one is the one a program opens first', () => {
        scene();
        editor.addScreen('options');
        editor.addScreen('credits');
        assert.equal(editor.moveScreen(-1), true);
        assert.deepEqual([editor.screens, editor.currentScreen, list().items, list().selectedIndex, status()], [['main', 'credits', 'options'], 'credits', ['main', 'credits', 'options'], 1, '"credits" is the screen\nnumber 2.']);
        assert.equal(editor.moveScreen(1, 'main'), true);
        assert.deepEqual([editor.screens, editor.currentScreen, list().selectedIndex], [['credits', 'main', 'options'], 'credits', 0]);
        assert.deepEqual([editor.moveScreen(-1), status(), editor.moveScreen(1, 'options'), editor.moveScreen(1, 'nowhere')], [false, '"credits" is already\nthe first.', false, false]);
        assert.deepEqual(editor.writtenProject().screens.map(entry => entry.name), ['credits', 'main', 'options']);
        editor.tools.find('screen-down').onClick();
        editor.tools.find('screen-up').onClick();
        editor.tools.find('screen-down').onClick();
        assert.deepEqual(editor.screens, ['main', 'credits', 'options']);
    });
    it('adding, renaming, moving and removing a screen are undone and redone, in order with what is drawn in it', () => {
        scene();
        editor.add('gauge');
        editor.addScreen('options');
        editor.add('label');
        // In "options", the label goes first, then the screen itself; "main" is shown again.
        editor.undo();
        assert.deepEqual([ids(), editor.canUndo], [[], true]);
        assert.equal(editor.undo(), true);
        assert.deepEqual([editor.screens, editor.currentScreen, list().items, status(), ids()], [['main'], 'main', ['main'], 'Undone: adding "options".', ['play', 'sound', 'gauge1']]);
        assert.equal(editor.canRedo, true);
        assert.equal(editor.redo(), true);
        assert.deepEqual([editor.screens, editor.currentScreen, status(), ids()], [['main', 'options'], 'options', 'Redone: adding "options".', []]);
        editor.redo();
        assert.deepEqual(ids(), ['label1']);
        editor.renameScreen('settings');
        editor.moveScreen(-1);
        // Removed, it comes back where it was, with what was drawn in it.
        editor.removeScreen();
        assert.deepEqual([editor.screens, editor.currentScreen], [['main'], 'main']);
        editor.undo();
        assert.deepEqual([editor.screens, editor.currentScreen, ids(), status()], [['settings', 'main'], 'settings', ['label1'], 'Undone: removing "settings".']);
        editor.undo();
        assert.deepEqual([editor.screens, status()], [['main', 'settings'], 'Undone: moving "settings".']);
        editor.undo();
        assert.deepEqual([editor.screens, editor.currentScreen, ids()], [['main', 'options'], 'options', ['label1']]);
        editor.undo();
        assert.deepEqual([editor.screens, ids()], [['main', 'options'], []]);
        // Redone in the same order: the label, the name, the place, the removal.
        editor.redo();
        assert.deepEqual([ids(), editor.screens], [['label1'], ['main', 'options']]);
        editor.redo();
        editor.redo();
        assert.deepEqual([editor.screens, editor.currentScreen], [['settings', 'main'], 'settings']);
        assert.deepEqual([editor.redo(), status()], [true, 'Redone: removing "settings".']);
        assert.deepEqual([editor.screens, editor.currentScreen, editor.canRedo], [['main'], 'main', false]);
    });
    it('a change of the list is undone on the screen it showed only; a new change forgets what could be redone', () => {
        scene();
        editor.add('gauge');
        editor.addScreen('options');
        // Back in "main", Ctrl+Z goes back in "main": "options" stays.
        editor.showScreen('main');
        editor.undo();
        assert.deepEqual([editor.screens, ids(), editor.canUndo], [['main', 'options'], ['play', 'sound'], false]);
        editor.redo();
        editor.showScreen('options');
        editor.undo();
        assert.deepEqual([editor.screens, editor.currentScreen], [['main'], 'main']);
        editor.add('label');
        assert.deepEqual([editor.canRedo, editor.redo(), status(), editor.screens], [false, false, 'Nothing to redo.', ['main']]);
        // Removing another screen than the one shown: undone where it was done, and the screen comes back, shown.
        editor.addScreen('credits');
        editor.showScreen('main');
        editor.removeScreen('credits');
        editor.undo();
        assert.deepEqual([editor.screens, editor.currentScreen], [['main', 'credits'], 'credits']);
        // A gesture not noted yet comes back with the screen removed.
        const close = editor.add('button'), x = close.inside.x;
        dispatcher.keyDown(keys('ArrowRight'));
        editor.removeScreen();
        editor.undo();
        assert.deepEqual([editor.currentScreen, editor.screen.find(close.id).inside.x], ['credits', x + 1]);
        editor.undo();
        assert.equal(editor.screen.find(close.id).inside.x, x);
        // During a trial, nothing of the list is undone.
        editor.addScreen('help');
        editor.trying = true;
        assert.deepEqual([editor.canUndo, editor.undo(), editor.screens], [false, false, ['main', 'credits', 'help']]);
        editor.trying = false;
        assert.equal(editor.canUndo, true);
        // Opening a project starts again: the list is the one of the project.
        editor.load(editor.writtenProject());
        assert.deepEqual([editor.screens, editor.canUndo], [['main', 'credits', 'help'], false]);
    });
    it('the last 50 changes of the list are kept', () => {
        scene();
        for(let n = 0; n < 55; n++) editor.addScreen();
        while(editor.canUndo) editor.undo();
        assert.deepEqual([editor.screens.length, editor.currentScreen], [6, 'screen6']);
    });
});

/**
 * In the line "shows" of the panel: chooses this name in its list if it is there, otherwise "Type a name…" and the
 * name typed in the box.
 */
async function showName(name){
    const list = line('p-shows');
    const index = list.items.indexOf(name, 1);
    if(index > 0 && index < list.items.length - 1){ list.selectedIndex = index; list.notify('change'); return; }
    list.selectedIndex = list.items.length - 1;
    list.notify('change');
    Core.modal.answer(name);
    await new Promise(resolve => setTimeout(resolve, 0));
}

describe('ScreenEditor: the value of the program a control shows', () => {
    it('a line "shows" for the controls that can show a value, after the place; typed, saved, undone', async () => {
        scene();
        const sound = select('sound');
        const names = () => editor.panel.find('sheet').children.filter(child => child.type === 'label').map(label => label.text);
        assert.deepEqual([names().slice(0, 6), line('p-shows').items, line('p-shows').selectedIndex], [['id', 'x', 'y', 'width', 'height', 'shows'], ['(none)', 'Type a name…'], 0]);
        await showName('music');
        assert.deepEqual([sound.shows, editor.written().control.children[1].shows], ['music', 'music']);
        editor.undo();
        assert.equal(editor.screen.find('sound').shows, '');
        // A button shows no value: no line. A gauge of the program says it shows one: a line.
        select('play');
        assert.deepEqual([line('p-shows'), names().includes('shows')], [null, false]);
        editor.add('gauge');
        assert.equal(line('p-shows'), null, 'this gauge does not say in which property');
        editor.add('label');
        assert.equal(line('p-shows').selectedIndex, 0);
    });
    it('the line "shows" lists the names known: shown by the controls of every screen, or given by the program', async () => {
        scene();
        Core.values.set('volume', 60);
        const sound = select('sound');
        assert.deepEqual([editor.valueNames, line('p-shows').items], [['volume'], ['(none)', 'volume', 'Type a name…']]);
        // A new name, typed: spaces around it are taken away; the box can be cancelled.
        line('p-shows').selectedIndex = 2;
        line('p-shows').notify('change');
        assert.deepEqual([Core.modal.prompt, Core.modal.title], [true, 'Shows']);
        Core.modal.answer(null);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(sound.shows, '');
        await showName('  music ');
        assert.deepEqual([sound.shows, line('p-shows').items, line('p-shows').selectedIndex], ['music', ['(none)', 'music', 'volume', 'Type a name…'], 1]);
        // In another screen, a label: the names of the first screen are offered; one click links it.
        editor.addScreen('scores');
        editor.add('label');
        assert.deepEqual(line('p-shows').items, ['(none)', 'music', 'volume', 'Type a name…']);
        await showName('volume');
        assert.deepEqual([editor.screen.children.at(-1).shows, editor.valueNames], ['volume', ['music', 'volume']]);
        // Undone: the label shows none, and the list follows.
        editor.undo();
        assert.deepEqual([Core.selection.shows, line('p-shows').selectedIndex], ['', 0]);
        // A name the control has, unknown elsewhere (written by the program): it is in the list, and chosen.
        Core.values.clear();
        Core.selection.shows = 'lives';
        editor.record();
        Core.selection = null;
        Core.selection = editor.screen.children.at(-1);
        assert.deepEqual([line('p-shows').items.includes('lives'), line('p-shows').items[line('p-shows').selectedIndex]], [true, 'lives']);
    });
    it('designed, a control keeps what was drawn; tried, it follows its value; the end of the trial shows the screen as it was drawn', async () => {
        scene();
        Core.values.set('music', true);
        Core.values.set('kept', 5);
        const sound = select('sound');
        await showName('music');
        const score = editor.add('label', 20, 200);
        await showName('score');
        dispatcher.frame();
        assert.deepEqual([sound.checked, score.text, Core.values.toJSON()], [false, 'Label', { music: true, kept: 5 }], 'nothing follows while it is designed');
        const written = JSON.stringify(editor.written());
        // The trial starts from what was drawn: the values the program had are put aside.
        editor.trying = true;
        dispatcher.frame();
        assert.deepEqual(Core.values.toJSON(), { music: false });
        sound.click();
        Core.values.set('score', 120);
        dispatcher.frame();
        assert.deepEqual([Core.values.get('music'), score.text], [true, '120']);
        // The end of the trial: the screen as it was drawn, and the values of before.
        editor.trying = false;
        dispatcher.frame();
        assert.deepEqual([JSON.stringify(editor.written()), editor.screen.find('sound').checked, editor.screen.find(score.id).text], [written, false, 'Label']);
        assert.deepEqual([Core.values.toJSON(), editor.canUndo, editor.screen.selecting], [{ music: true, kept: 5 }, true, true]);
        editor.undo();
        assert.equal(editor.screen.find('sound').shows, 'music', 'the trial is not a state to undo');
    });
    it('tried, a value set in a screen is found again in another, and when the screen is opened again', () => {
        scene();
        Actions.register('openScreen', (control, value) => editor.openScreen(value));
        editor.screen.find('sound').shows = 'music';
        editor.screen.find('play').actions = { click: { action: 'openScreen', value: 'options' } };
        editor.addScreen('options');
        Object.assign(editor.add('checkBox', 20, 20), { shows: 'music' });
        Object.assign(editor.add('button', 20, 80), { actions: { click: { action: 'openScreen', value: 'main' } } });
        editor.showScreen('main');
        editor.trying = true;
        const click = id => {
            const control = editor.screen.find(id);
            const x = control.form.inside.x + control.absolute.x + 5, y = control.form.inside.y + control.absolute.y + 5;
            dispatcher.pointerMove(x, y);
            dispatcher.pointerDown('left', x, y);
            dispatcher.pointerUp('left', x, y);
            dispatcher.frame();
            dispatcher.frame();
        };
        click('sound');
        click('play');
        assert.deepEqual([editor.currentScreen, editor.screen.find('checkBox1').checked], ['options', true]);
        click('checkBox1');
        click('button1');
        assert.deepEqual([editor.currentScreen, editor.screen.find('sound').checked], ['main', false]);
        editor.trying = false;
        dispatcher.frame();
        assert.deepEqual([editor.screen.find('sound').checked, Core.values.names], [false, []]);
    });
});

describe('ScreenEditor: the status line, and a label that wraps', () => {
    it('the status line has three lines and wraps its messages; a label offers wrap in the panel', () => {
        scene();
        const status = editor.tools.find('status');
        assert.deepEqual([status.wrap, status.size.height], [true, 66]);
        const label = editor.add('label', 200, 150);
        assert.deepEqual([line('p-wrap').type, line('p-wrap').checked], ['checkBox', false]);
        line('p-wrap').onClick();
        assert.deepEqual([label.wrap, line('p-wrap').checked, editor.written().control.children.at(-1).wrap], [true, true, true]);
        editor.undo();
        assert.equal(Core.selection.wrap, false);
    });
});

describe('ScreenEditor: the image, and what is chosen in a list', () => {
    /** In the line "image" of the panel: the choice "Type an address…", then the address typed in the box. */
    async function address(text){
        const list = line('p-image');
        list.selectedIndex = list.items.length - 1;
        list.notify('change');
        Core.modal.answer(text);
        await new Promise(resolve => setTimeout(resolve, 0));
    }
    it('the palette has the image; its panel has a list for its image and a list for the way it is placed', async () => {
        scene();
        assert.ok(editor.types.includes('image'));
        const image = editor.add('image', 200, 150);
        assert.deepEqual([image.type, image.size.width, image.size.height, Core.selection], ['image', 120, 90, image]);
        assert.deepEqual([line('p-image').items, line('p-image').selectedIndex], [['(none)', 'Choose a file…', 'Type an address…'], 0]);
        assert.deepEqual(['', line('p-imageMode').type, line('p-imageMode').items, line('p-imageMode').selectedIndex],
            ['', 'dropDown', ['contain', 'cover', 'stretch', 'none'], 0]);
        await address('images/logo.png');
        assert.deepEqual([line('p-image').items, line('p-image').selectedIndex], [['(none)', 'images/logo.png', 'Choose a file…', 'Type an address…'], 1]);
        line('p-imageMode').selectedIndex = 1;
        line('p-imageMode').notify('change');
        assert.deepEqual([image.image, image.imageMode], ['images/logo.png', 'cover']);
        const written = editor.written().control.children.at(-1);
        assert.deepEqual([written.type, written.image, written.imageMode], ['image', 'images/logo.png', 'cover']);
        // Undone: the list of the panel follows.
        editor.undo();
        assert.deepEqual([Core.selection.imageMode, line('p-imageMode').selectedIndex], ['contain', 0]);
    });
    it('a control of the program says what is chosen in a list: the panel offers it', () => {
        scene();
        const gauge = editor.add('gauge');
        assert.deepEqual([line('p-shape').type, line('p-shape').items, line('p-shape').selectedIndex], ['dropDown', ['round', 'square'], 0]);
        line('p-shape').selectedIndex = 1;
        line('p-shape').notify('change');
        assert.deepEqual([gauge.shape, editor.written().control.children.at(-1).shape], ['square', 'square']);
    });
    it('a button and the screen itself have the same two lines', async () => {
        scene();
        const play = select('play');
        await address('play.png');
        line('p-imageMode').selectedIndex = 2;
        line('p-imageMode').notify('change');
        assert.deepEqual([play.image, play.imageMode], ['play.png', 'stretch']);
        select('screen');
        assert.deepEqual([line('p-image').selectedIndex, line('p-imageMode').selectedIndex], [0, 2]);
        await address('menu.png');
        assert.equal(editor.written().control.image, 'menu.png');
        // A check box has no image.
        select('sound');
        assert.deepEqual([line('p-image'), line('p-imageMode')], [null, null]);
    });
});

describe('ScreenEditor: a control that is moved sticks to its neighbours', () => {
    it('the editor sets a snap on its desktop; the box "Snap" of the tools switches it off and on; it leaves with the editor', () => {
        scene();
        const box = editor.tools.find('snap');
        assert.deepEqual([Core.snap, editor.snap.enabled, box.checked, editor.tools.find('try').checked], [editor.snap, true, true, false]);
        box.click();
        assert.deepEqual([editor.snap.enabled, status()], [false, "A control that is moved\nsticks to nothing."]);
        box.click();
        assert.equal(editor.snap.enabled, true);
        editor.dispose();
        assert.equal(Core.snap, null);
    });
    it('a control of the screen dragged near another one takes its place along it', () => {
        scene();
        const sound = editor.screen.find('sound');
        const play = editor.screen.find('play');
        // sound is at (20, 110), under play at (20, 60): dragged 5 pixels to the right, its left edge takes the place of that of play.
        const from = [editor.screen.inside.x + sound.absolute.x + 60, editor.screen.inside.y + sound.absolute.y + 12];
        dispatcher.pointerMove(...from, 0);
        dispatcher.pointerDown('right');
        dispatcher.pointerMove(from[0] + 5, from[1] + 30, 2);
        assert.equal(sound.inside.x, play.inside.x);
        assert.equal(editor.snap.guides(editor.screen).length >= 1, true);
        dispatcher.pointerUp('right');
        assert.deepEqual([sound.inside.x, editor.snap.guides(editor.screen)], [20, []]);
    });
});

describe('ScreenEditor: tried, a screen gives its values as soon as it is shown', () => {
    it('at the start of the trial and when the trial goes to another screen, without a frame; nothing while it is designed', async () => {
        scene();
        select('sound');
        await showName('sound');
        assert.deepEqual(Core.values.toJSON(), {});
        editor.addScreen('second');
        editor.add('checkBox');
        await showName('music');
        editor.showScreen('main');
        assert.deepEqual(Core.values.toJSON(), {}, 'designed: nothing follows');
        editor.trying = true;
        assert.deepEqual(Core.values.toJSON(), { sound: false });
        editor.openScreen('second');
        assert.deepEqual(Core.values.toJSON(), { sound: false, music: false });
        editor.trying = false;
        assert.deepEqual([Core.values.toJSON(), editor.currentScreen], [{}, 'main']);
    });
});

describe('ScreenEditor: the images of the project', () => {
    const PNG = 'data:image/png;base64,AAAA', OTHER = 'data:image/png;base64,BBBB';
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    /** Files that give this one when an image is asked; asked notes what was asked. */
    function picking(file){
        const asked = [];
        return { asked, files: { save: () => true, open: (accept, options) => { asked.push([accept, options]); return Promise.resolve(file); } } };
    }
    it('addImage puts an image in the project under its name; it is written with the project, and comes back with it', async () => {
        const { ThemeImages } = await import('../theme.js');
        scene();
        assert.deepEqual([editor.images, 'images' in editor.writtenProject()], [[], false]);
        assert.deepEqual([editor.addImage('logo.png', PNG), status()], ['logo.png', 'Added the image\n"logo.png".']);
        assert.deepEqual([editor.images, editor.writtenProject().images, ThemeImages.defined('logo.png')], [['logo.png'], { 'logo.png': PNG }, PNG]);
        // The same name again: replaced.
        assert.deepEqual([editor.addImage(' logo.png ', OTHER), status(), editor.writtenProject().images], ['logo.png', 'Replaced the image\n"logo.png".', { 'logo.png': OTHER }]);
        editor.save();
        assert.deepEqual(store.get('test').images, { 'logo.png': OTHER });
        // Another editor on what was saved: the image is there.
        const kept = store;
        editor.dispose();
        assert.equal(ThemeImages.defined('logo.png'), null, 'an editor that leaves takes the names it gave');
        scene({ storage: kept });
        editor.open();
        assert.deepEqual([editor.images, ThemeImages.defined('logo.png')], [['logo.png'], OTHER]);
    });
    it('what is not an image, has no name or is too heavy is refused, and says why', () => {
        scene({ maxImageSize: 2000 });
        assert.deepEqual([editor.addImage('', PNG), status()], [null, 'An image needs a name.']);
        assert.deepEqual([editor.addImage('notes.txt', 'data:text/plain;base64,AAAA'), status()], [null, '"notes.txt"\nis not an image.']);
        assert.deepEqual([editor.addImage('logo.png', null), editor.addImage('logo.png', 'images/logo.png')], [null, null]);
        assert.deepEqual([editor.addImage('big.png', PNG, 2500), status()], [null, 'The image is too large:\n3 KB, 2 KB at most.']);
        assert.deepEqual([editor.addImage('fits.png', PNG, 2000), editor.images], ['fits.png', ['fits.png']]);
    });
    it('the line "image" lists the images of the project; choosing one gives it to the control', () => {
        scene();
        editor.addImage('logo.png', PNG);
        editor.addImage('play.png', OTHER);
        const play = select('play');
        assert.deepEqual([line('p-image').items, line('p-image').selectedIndex], [['(none)', 'logo.png', 'play.png', 'Choose a file…', 'Type an address…'], 0]);
        line('p-image').selectedIndex = 2;
        line('p-image').notify('change');
        assert.deepEqual([play.image, editor.written().control.children[0].image, line('p-image').selectedIndex], ['play.png', 'play.png', 2]);
        // An image added meanwhile enters the list; (none) takes the image away; undone, it is back.
        editor.addImage('menu.png', PNG);
        assert.deepEqual([line('p-image').items.slice(0, 4), line('p-image').selectedIndex], [['(none)', 'logo.png', 'play.png', 'menu.png'], 2]);
        line('p-image').selectedIndex = 0;
        line('p-image').notify('change');
        assert.equal(play.image, '');
        editor.undo();
        assert.deepEqual([Core.selection.image, line('p-image').selectedIndex], ['play.png', 2]);
    });
    it('"Choose a file…" asks for an image on the computer, puts it in the project and gives it to the control', async () => {
        const { asked, files } = picking({ name: 'hero.png', url: PNG, size: 1200 });
        scene({ files });
        const play = select('play');
        line('p-image').selectedIndex = line('p-image').items.indexOf('Choose a file…');
        line('p-image').notify('change');
        await settle();
        assert.deepEqual(asked, [['image/*', { dataURL: true }]]);
        assert.deepEqual([play.image, editor.images, editor.writtenProject().images], ['hero.png', ['hero.png'], { 'hero.png': PNG }]);
        assert.deepEqual([line('p-image').items, line('p-image').selectedIndex], [['(none)', 'hero.png', 'Choose a file…', 'Type an address…', 'Remove the image…'], 1]);
        // It is one step to undo for the control; the image stays in the project.
        editor.undo();
        assert.deepEqual([Core.selection.image, editor.images], ['', ['hero.png']]);
    });
    it('no file chosen, or a file refused: the control keeps what it had', async () => {
        let picked = picking(null);
        scene({ files: picked.files });
        const play = select('play');
        assert.deepEqual([await editor.chooseImage(), status(), play.image], [null, 'No file was chosen.', '']);
        picked = picking({ name: 'huge.png', url: PNG, size: 900000 });
        scene({ files: picked.files });
        select('play');
        assert.deepEqual([await editor.chooseImage(), status(), Core.selection.image, editor.images], [null, 'The image is too large:\n900 KB, 500 KB at most.', '', []]);
        // Nothing selected: the image enters the project all the same.
        picked = picking({ name: 'logo.png', url: PNG, size: 100 });
        scene({ files: picked.files });
        assert.deepEqual([await editor.chooseImage(), editor.images], ['logo.png', ['logo.png']]);
    });
    it('removeImage takes it out of the project; the control that showed it shows none, which can be undone', () => {
        scene();
        editor.addImage('logo.png', PNG);
        const play = select('play');
        line('p-image').selectedIndex = 1;
        line('p-image').notify('change');
        assert.deepEqual([editor.removeImage('logo.png'), status(), editor.images, 'images' in editor.writtenProject()], [true, 'Removed the image\n"logo.png".', [], false]);
        // The screen is shown again from its new state: the button is a new one, still selected.
        assert.deepEqual([Core.selection.id, Core.selection === play, Core.selection.image, line('p-image').items, line('p-image').selectedIndex], ['play', false, '', ['(none)', 'Choose a file…', 'Type an address…'], 0]);
        assert.equal(editor.written().control.children[0].image, undefined);
        // Undone: the control names it again, as an address, since the project has it no more.
        editor.undo();
        assert.deepEqual([Core.selection.id, Core.selection.image, line('p-image').items], ['play', 'logo.png', ['(none)', 'logo.png', 'Choose a file…', 'Type an address…']]);
        assert.deepEqual([editor.removeImage('logo.png'), status()], [false, 'No image is named\n"logo.png".']);
    });
    it('imageUses counts the controls that show an image of the project, in every screen', () => {
        scene();
        editor.addImage('logo.png', PNG);
        assert.deepEqual(editor.imageUses('logo.png'), { controls: 0, screens: 0 });
        select('play');
        line('p-image').selectedIndex = 1;
        line('p-image').notify('change');
        editor.add('image', 200, 150).image = 'logo.png';
        editor.record();
        // Another screen: its window shows it as background.
        editor.addScreen('options');
        editor.screen.image = 'logo.png';
        editor.record();
        assert.deepEqual([editor.imageUses('logo.png'), editor.imageUses('other.png')], [{ controls: 3, screens: 2 }, { controls: 0, screens: 0 }]);
        // Removed: none shows it, in both screens; each can undo it.
        editor.removeImage('logo.png');
        assert.deepEqual([editor.imageUses('logo.png'), editor.screen.image, editor.currentScreen], [{ controls: 0, screens: 0 }, '', 'options']);
        editor.showScreen('main');
        assert.deepEqual([editor.screen.find('play').image, editor.screen.children.at(-1).image], ['', '']);
        editor.undo();
        assert.deepEqual(editor.imageUses('logo.png'), { controls: 2, screens: 1 });
    });
    it('"Remove the image…" is offered for an image of the project; it asks first, then takes it out', async () => {
        scene();
        editor.addImage('logo.png', PNG);
        const play = select('play');
        assert.ok(!line('p-image').items.includes('Remove the image…'), 'not offered while the control shows no image of the project');
        line('p-image').selectedIndex = 1;
        line('p-image').notify('change');
        assert.deepEqual(line('p-image').items, ['(none)', 'logo.png', 'Choose a file…', 'Type an address…', 'Remove the image…']);
        const remove = () => { line('p-image').selectedIndex = 4; line('p-image').notify('change'); };
        // Cancelled: nothing changes, and the list shows the image again.
        remove();
        assert.equal(Core.modal.text, 'Remove the image "logo.png"?\n1 control in 1 screen will show none.\nThis cannot be undone.');
        Core.modal.answer(false);
        await settle();
        assert.deepEqual([editor.images, play.image, line('p-image').selectedIndex], [['logo.png'], 'logo.png', 1]);
        // Accepted: out of the project, and the control shows none; it stays selected.
        remove();
        Core.modal.answer(true);
        await settle();
        assert.deepEqual([editor.images, status(), Core.selection.id, Core.selection.image, line('p-image').items, line('p-image').selectedIndex],
            [[], 'Removed the image\n"logo.png".', 'play', '', ['(none)', 'Choose a file…', 'Type an address…'], 0]);
    });
    it('a project that is opened brings its images in place of those there were; one that cannot be read changes nothing', () => {
        scene();
        editor.addImage('old.png', PNG);
        const project = editor.writtenProject();
        assert.equal(editor.load({ ...project, images: { 'new.png': OTHER } }), true);
        assert.deepEqual([editor.images, editor.writtenProject().images], [['new.png'], { 'new.png': OTHER }]);
        assert.equal(editor.load({ ...project, images: ['x'] }), false);
        assert.match(status(), /Cannot open: .*"images" must be an object/);
        assert.deepEqual(editor.images, ['new.png']);
        // A project without images has none.
        const { images, ...bare } = project;
        editor.load(bare);
        assert.deepEqual(editor.images, []);
    });
    it('the file given by Export carries the images; a place that refuses the project says to export it', () => {
        let written = null;
        scene({ files: { save: (name, text) => { written = JSON.parse(text); return true; }, open: () => Promise.resolve(null) } });
        editor.addImage('logo.png', PNG);
        editor.exportFile();
        assert.deepEqual(written.images, { 'logo.png': PNG });
        scene({ storage: { get: () => null, set: () => false } });
        assert.deepEqual([editor.save(), status()], [false, 'The project could not be saved.']);
        editor.addImage('logo.png', PNG);
        assert.deepEqual([editor.save(), status()], [false, 'Not saved: no room left?\nExport keeps it in a file.']);
    });
});
