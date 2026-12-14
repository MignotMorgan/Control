/** Writing controls in JSON and creating them again (control.toJSON, Controls in serialize.js). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Controls } from '../serialize.js';
import { Control } from '../control.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { Theme, Themes } from '../theme.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryTree } from '../Controls/controltree.js';
import { FactoryTable } from '../Controls/controltable.js';
import { FactorySplitter } from '../Controls/controlsplitter.js';
import { FactoryDropDown } from '../Controls/controldropdown.js';
import { FactoryTabs } from '../Controls/controltabs.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';
import { FactoryMenu, FactoryMenuBar } from '../Controls/controlmenu.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryDialog } from '../Controls/controldialog.js';
import { PaintRecorder, createForm, createControl, ids } from './helpers.js';

// Without a browser, the windows are created with a painter that records.
class FactoryFormRecorder extends FactoryForm { createPaint(){ return new PaintRecorder(); } }
class FactoryWindowRecorder extends FactoryWindow { createPaint(){ return new PaintRecorder(); } }
class FactoryMenuRecorder extends FactoryMenu { createPaint(){ return new PaintRecorder(); } }
class FactoryDialogRecorder extends FactoryDialog { createPaint(){ return new PaintRecorder(); } }
Controls.register(FactoryFormRecorder);
Controls.register(FactoryWindowRecorder);

/** Through a real text, as a file would: what comes back holds only JSON values. */
const through = json => JSON.parse(JSON.stringify(json));
/** Writes the control, creates it again, and checks that the copy writes the same JSON. Returns the copy. */
function again(control){
    const json = through(Controls.toJSON(control));
    const copy = Controls.fromJSON(json);
    assert.deepEqual(through(Controls.toJSON(copy)), json);
    return copy;
}
function make(factory, place, properties = {}){ return Object.assign(factory.create(...place), properties); }

describe('A control in JSON', () => {
    it('writes its type, its place, its size, its borders, and only what changed since its creation', () => {
        Core.reset();
        const button = make(new FactoryButton(), [8, 6, 90, 32], { text: 'New file' });
        assert.deepEqual(button.toJSON(), { type: 'button', x: 8, y: 6, width: 90, height: 32, border: [4, 4, 4, 4], text: 'New file' });
        Object.assign(button, { id: 'add', enabled: false, dock: 'top', minWidth: 20, maxWidth: 300, canMove: true, align: 'left' });
        assert.deepEqual(button.toJSON(), { type: 'button', x: 8, y: 6, width: 90, height: 32, border: [4, 4, 4, 4],
            id: 'add', enabled: false, dock: 'top', minWidth: 20, maxWidth: 300, canMove: true, text: 'New file', align: 'left' });
        assert.equal(JSON.stringify(button), JSON.stringify(button.toJSON()), 'JSON.stringify writes it by itself');
    });
    it('what a class sets in its constructor is its default: it is not written', () => {
        Core.reset();
        // A button stops Tab and a label does not take the focus: neither says so.
        assert.deepEqual(Object.keys(new FactoryButton().create(0, 0, 10).toJSON()), ['type', 'x', 'y', 'width', 'height', 'border']);
        assert.deepEqual(Object.keys(new FactoryLabel().create(0, 0, 10).toJSON()), ['type', 'x', 'y', 'width', 'height', 'border']);
        const label = make(new FactoryLabel(), [0, 0, 10], { canFocus: true });
        assert.equal(label.toJSON().canFocus, true);
    });
    it('writes its children, in their order, and is created again with them', () => {
        const form = createForm();
        const panel = createControl(form, 'panel', 20, 20, 300, 200, { clip: true });
        createControl(panel, 'a', 5, 5, 50, 20);
        const b = createControl(panel, 'b', 60, 5, 50, 20, { visible: false });
        const json = panel.toJSON();
        assert.deepEqual([json.type, json.clip, json.children.map(child => child.id)], ['control', true, ['a', 'b']]);
        const copy = again(panel);
        assert.deepEqual([copy.parent, ids(copy.children), copy.children[1].visible, copy.children[1].parent], [null, ['a', 'b'], false, copy]);
        assert.deepEqual([copy.find('b'), copy.find('panel'), copy.find('nothing')], [copy.children[1], copy, null]);
        assert.notEqual(copy.find('b'), b);
        form.add(copy);
        assert.deepEqual([copy.children[0].absolute.x, copy.children[0].absolute.y], [20 + 10 + 5 + 10, 20 + 10 + 5 + 10], 'placed in its new parent');
    });
    it('no limit is written null, and read back as no limit', () => {
        Core.reset();
        const control = make(new Factory(), [0, 0, 10], { maxWidth: 200 });
        control.maxWidth = Infinity;
        assert.equal('maxWidth' in control.toJSON(), false);
        const splitter = make(new FactorySplitter(), [], { max: 300 });
        const copy = again(splitter);
        assert.equal(copy.max, 300);
        copy.max = Infinity;
        assert.equal('max' in copy.toJSON(), false);
        assert.equal(Controls.fromJSON({ ...through(copy.toJSON()), max: null, maxHeight: null }).max, Infinity);
    });
    it('a theme of its own, or a shared one, is written and read', () => {
        Core.reset();
        const label = new FactoryLabel().create(0, 0, 100, 20);
        label.customTheme().background.color = '#123456';
        const copy = again(label);
        assert.deepEqual([copy.theme.customized, copy.theme.background.color], [true, '#123456']);
        const night = new Theme('night-test');
        night.background.color = '#000011';
        Themes.add(night);
        try{
            const other = new FactoryLabel().create(0, 0, 100, 20);
            other.setTheme(night);
            assert.equal(other.toJSON().themeName, 'night-test');
            assert.equal(again(other).theme, night);
        } finally { Themes.remove('night-test'); }
    });
    it('functions and listeners are not written', () => {
        Core.reset();
        const button = make(new FactoryButton(), [0, 0, 90, 30], { text: 'Go', onClick: () => {} });
        button.events.on('click', () => {});
        const copy = again(button);
        assert.deepEqual([Object.hasOwn(copy, 'onClick'), copy.events.count('click')], [false, 0]);
    });
});

describe('The ready-made controls in JSON', () => {
    it('label, button, check box, scroll bar, splitter', () => {
        Core.reset();
        assert.deepEqual([again(make(new FactoryLabel(), [1, 2, 100, 20], { text: 'Name', align: 'right' }))].map(c => [c.text, c.align]), [['Name', 'right']]);
        assert.equal(again(make(new FactoryCheckBox(), [1, 2, 100, 20], { text: 'Sound', checked: true })).checked, true);
        const bar = again(make(new FactoryScrollBar(), [0, 0, 200, 14], { horizontal: true, max: 50, page: 5, step: 2, value: 12.5 }));
        assert.deepEqual([bar.horizontal, bar.max, bar.page, bar.step, bar.value], [true, 50, 5, 2, 12.5]);
        const splitter = again(make(new FactorySplitter(), [], { dock: 'left', min: 80 }));
        assert.deepEqual([splitter.dock, splitter.min, splitter.max, splitter.canFocus], ['left', 80, Infinity, false]);
    });
    it('a list of plain texts keeps its items and its chosen row; its scroll bar is not written', () => {
        Core.reset();
        const list = make(new FactoryList(), [0, 0, 150, 100], { items: ['One', 'Two', 'Three'], rowHeight: 20, dragRows: true });
        list.selectedIndex = 1;
        const json = list.toJSON();
        assert.deepEqual([json.items, json.selectedIndex, json.children], [['One', 'Two', 'Three'], 1, undefined]);
        const copy = again(list);
        assert.deepEqual([copy.items, copy.selectedIndex, copy.rowHeight, copy.dragRows, copy.children.length], [['One', 'Two', 'Three'], 1, 20, true, 1]);
        assert.notEqual(copy.items, list.items, 'its own array');
    });
    it('items that are objects are the data of the program: not written', () => {
        Core.reset();
        const list = make(new FactoryList(), [0, 0, 150, 100], { items: [{ name: 'Ann' }] });
        list.selectedIndex = 0;
        const json = list.toJSON();
        assert.deepEqual(['items' in json, 'selectedIndex' in json], [false, false]);
        assert.deepEqual(again(list).items, []);
    });
    it('a drop-down list', () => {
        Core.reset();
        const drop = make(new FactoryDropDown(), [0, 0, 130], { items: ['All', 'TXT', 'PDF'], maxRows: 5 });
        drop.selectedIndex = 2;
        const copy = again(drop);
        assert.deepEqual([copy.items, copy.selectedItem, copy.maxRows, copy.size.height], [['All', 'TXT', 'PDF'], 'PDF', 5, 30]);
    });
    it('a tree keeps its settings, and its nodes when they are nothing but texts, children and the open sign', () => {
        Core.reset();
        const roots = [{ text: 'Root', expanded: true, children: [{ text: 'Leaf' }, { text: 7, children: [] }] }, { text: 'Other' }];
        const tree = make(new FactoryTree(), [0, 0, 150, 100], { roots, indent: 24 });
        const json = tree.toJSON();
        assert.deepEqual([json.indent, 'items' in json, json.roots], [24, false, roots]);
        assert.notEqual(json.roots[0], roots[0], 'a copy: the JSON does not share the nodes');
        const copy = again(tree);
        copy.layout();
        assert.deepEqual([copy.indent, copy.roots, copy.items.map(node => node.text)], [24, roots, ['Root', 'Leaf', 7, 'Other']]);
    });
    it('the nodes of the program, which hold something else, are not written', () => {
        Core.reset();
        for(const roots of [[{ text: 'Folder', files: [] }], [{ text: 'A', children: [{ text: 'B', path: '/a/b' }] }], [{ text: 'A', expanded: 'yes' }], [{ text: {} }], ['A']]){
            const tree = make(new FactoryTree(), [0, 0, 150, 100], { roots });
            assert.equal('roots' in tree.toJSON(), false, JSON.stringify(roots));
            assert.deepEqual(again(tree).roots, []);
        }
    });
    it('a table keeps its columns without their functions, the sorted column, and its rows of plain values', () => {
        Core.reset();
        const table = make(new FactoryTable(), [0, 0, 300, 100], { columns: [{ title: 'Name', key: 'name', width: 120 },
            { title: 'Size', key: 'size', width: 60, align: 'right', text: item => item.size + ' KB' }, { title: 'Note', key: 'note', sortable: false }] });
        table.items = [{ name: 'a', size: 1 }];
        table.sortColumn = table.columns[1];
        table.sortDescending = true;
        const copy = again(table);
        assert.deepEqual(copy.columns, [{ title: 'Name', key: 'name', width: 120 }, { title: 'Size', key: 'size', width: 60, align: 'right' }, { title: 'Note', key: 'note', sortable: false }]);
        assert.deepEqual([copy.sortColumn, copy.sortDescending, copy.items, copy.children.length], [copy.columns[1], true, [{ name: 'a', size: 1 }], 2]);
        assert.notEqual(table.toJSON().items[0], table.items[0], 'a copy: the JSON does not share the rows');
        table.items.push({ name: 'b', size: 2, note: null });
        table.selectedIndex = 1;
        assert.deepEqual([again(table).selectedIndex, again(table).selectedItem], [1, { name: 'b', size: 2, note: null }]);
    });
    it('the rows of the program, which are not plain values, are not written with the table', () => {
        Core.reset();
        class File { name = 'a'; }
        for(const items of [[new File()], [{ name: 'a', tags: ['x'] }], [{ name: 'a', owner: { id: 1 } }], [{ name: 'a' }, null], [['a', 1]]]){
            const table = make(new FactoryTable(), [0, 0, 300, 100], { columns: [{ title: 'Name', key: 'name' }], items });
            table.selectedIndex = 0;
            const json = table.toJSON();
            assert.deepEqual(['items' in json, 'selectedIndex' in json], [false, false]);
            assert.deepEqual(again(table).items, []);
        }
    });
    it('a text field keeps its text and its settings', () => {
        Core.reset();
        const form = new FactoryFormRecorder().create(0, 0, 400, 300);
        const field = make(new FactoryText(), [10, 10, 200, 80], { multiline: false, readonly: true, placeholder: 'Your name', maxLength: 20 });
        form.add(field);
        field.setText('Hello\nworld');
        const copy = again(field);
        assert.deepEqual([copy.text, copy.multiline, copy.readonly, copy.placeholder, copy.maxLength], [field.text, false, true, 'Your name', 20]);
    });
    it('a rich text keeps its document and its settings; its own toJSON still gives the document alone', () => {
        Core.reset();
        const form = new FactoryFormRecorder().create(0, 0, 500, 400);
        const editor = make(new FactoryRichText(), [10, 10, 300, 200], { id: 'editor', readonly: true, placeholder: 'Write here' });
        form.add(editor);
        editor.setText('Hello\nworld');
        const document = through(editor.toJSON());
        assert.equal('type' in document, false, 'the document, not the control');
        const json = through(form.write());
        assert.deepEqual([json.children[0].type, json.children[0].document], ['richText', document]);
        const copy = again(form).find('editor');
        assert.deepEqual([copy.text, copy.readonly, copy.placeholder, through(copy.toJSON())], [editor.text, true, 'Write here', document]);
    });
    it('tabs keep their pages, their titles and the chosen one', () => {
        const form = createForm();
        const tabs = make(new FactoryTabs(), [0, 0, 300, 200], { id: 'tabs' });
        form.add(tabs);
        tabs.addPage('Notes', make(new FactoryLabel(), [0, 0, 10, 10], { id: 'notes', text: 'First' }));
        const second = make(new Factory(), [0, 0, 10, 10], { id: 'second' });
        second.add(make(new FactoryButton(), [5, 5, 60, 24], { id: 'inside', text: 'Go' }));
        tabs.addPage('More', second);
        tabs.select(1);
        const json = tabs.toJSON();
        assert.deepEqual([json.children, json.pages.map(page => page.title), json.selectedIndex], [undefined, ['Notes', 'More'], 1]);
        const copy = again(tabs);
        assert.deepEqual([copy.pages.map(page => page.title), copy.selectedIndex, ids(copy.children), copy.find('inside').text], [['Notes', 'More'], 1, ['notes', 'second'], 'Go']);
        assert.deepEqual(copy.pages.map(page => [page.control.visible, page.control.dock]), [[false, 'none'], [true, 'fill']]);
    });
    it('a menu bar keeps its menus, their shortcuts and their sub-menus, without their functions', () => {
        Core.reset();
        const bar = make(new FactoryMenuBar(), [], { dock: 'top' });
        bar.menus = [{ text: 'File', items: [{ text: 'Save', shortcut: 'Ctrl+S', onClick: () => {} }, { separator: true },
            { text: 'Export', items: [{ text: 'As text', enabled: false, onClick: () => {} }] }] }];
        const copy = again(bar);
        assert.deepEqual(copy.menus, [{ text: 'File', items: [{ text: 'Save', shortcut: 'Ctrl+S' }, { separator: true }, { text: 'Export', items: [{ text: 'As text', enabled: false }] }] }]);
        assert.equal(typeof bar.menus[0].items[0].onClick, 'function', 'the menus of the bar are untouched');
    });
});

describe('Windows in JSON', () => {
    it('a window opens again at its place, with its title, its settings and its controls', () => {
        Core.reset();
        const window = make(new FactoryWindowRecorder(), [40, 50, 400, 300], { id: 'explorer', title: 'Explorer', maximizable: false, minWidth: 200 });
        window.add(make(new FactoryButton(), [10, 10, 80, 30], { id: 'ok', text: 'OK', dock: 'bottom' }));
        const copy = again(window);
        assert.deepEqual(ids(Core.controls), ['explorer', 'explorer']);
        assert.deepEqual([copy.inside.x, copy.inside.y, copy.size.width, copy.title, copy.maximizable, copy.closable, copy.minWidth, copy.canMove, copy.raise],
            [40, 50, 400, 'Explorer', false, true, 200, true, true]);
        assert.deepEqual([copy.find('ok').text, copy.find('ok').form], ['OK', copy]);
    });
    it('a closed window is created closed; a modal one stays modal', () => {
        Core.reset();
        const form = make(new FactoryFormRecorder(), [10, 10, 200, 100], { id: 'tools', modal: true });
        form.close();
        const copy = again(form);
        assert.deepEqual([Core.controls.length, copy.modal, copy.toJSON().closed], [0, true, true]);
        copy.open();
        assert.equal('closed' in copy.toJSON(), false);
    });
    it('a maximised window is written with the place it will take back', () => {
        Core.reset();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        try{
            const window = make(new FactoryWindowRecorder(), [40, 50, 400, 300], { title: 'Big' });
            window.maximize();
            const json = window.toJSON();
            assert.deepEqual([json.x, json.y, json.width, json.height, json.maximized, 'canMove' in json], [40, 50, 400, 300, true, false]);
            const copy = again(window);
            assert.deepEqual([copy.maximized, copy.size.width, copy.canMove], [true, 800, false]);
            copy.restore();
            assert.deepEqual([copy.inside.x, copy.inside.y, copy.size.width, copy.size.height, copy.canMove], [40, 50, 400, 300, true]);
        } finally { delete Core.area; }
    });
    it('a window is created in the desktop that is given', () => {
        Core.reset();
        const json = Controls.toJSON(make(new FactoryFormRecorder(), [10, 10, 200, 100], { id: 'one' }));
        const dispatcher = new Dispatcher();
        dispatcher.frame();
        assert.equal(Controls.fromJSON(json, Core).desktop, Core);
        assert.equal(Core.controls.length, 2);
    });
});

describe('Controls: the types and the refusals', () => {
    it('the ready-made controls are registered; menus and dialogue boxes are not written', () => {
        for(const type of ['control', 'form', 'window', 'label', 'button', 'checkBox', 'scrollBar', 'list', 'tree', 'table', 'splitter', 'dropDown', 'tabs', 'text', 'richText', 'menuBar'])
            assert.equal(Controls.has(type), true, type);
        Core.reset();
        const menu = new FactoryMenuRecorder().create();
        assert.throws(() => menu.toJSON(), /has no type/);
        const dialog = new FactoryDialogRecorder().create(0, 0, 300, 150);
        assert.throws(() => Controls.toJSON(dialog), /has no type/);
        assert.throws(() => new Control().toJSON(), /has no type/);
    });
    it('a control of your own: a type on its factory, registered, and its state', () => {
        Core.reset();
        class Gauge extends Control {
            level = 0;
            writeState(){ return { ...super.writeState(), level: this.level }; }
        }
        class FactoryGauge extends Factory {
            static type = 'gaugeTest';
            createControl(){ return new Gauge(); }
        }
        const gauge = make(new FactoryGauge(), [0, 0, 100, 10], { level: 7 });
        assert.throws(() => Controls.toJSON(gauge), /unknown type "gaugeTest"/);
        Controls.register(FactoryGauge);
        const copy = again(gauge);
        assert.deepEqual([copy instanceof Gauge, copy.level, copy.type], [true, 7, 'gaugeTest']);
        assert.throws(() => Controls.register(class extends Factory { static type = ''; }), /needs a name/);
        assert.throws(() => Controls.register({}), /needs a name/);
    });
    it('a factory without a type of its own keeps the one it inherits', () => {
        Core.reset();
        class FactoryBig extends FactoryButton {}
        assert.equal(new FactoryBig().create(0, 0, 10).type, 'button');
    });
    it('a JSON that cannot be read is refused before anything is created', () => {
        Core.reset();
        const written = through(Controls.toJSON(make(new FactoryFormRecorder(), [10, 10, 200, 100], { id: 'good' })));
        const good = () => through(written);
        Core.reset();
        const refuse = (change, message) => {
            const json = good();
            change(json);
            assert.throws(() => Controls.fromJSON(json), message);
            assert.equal(Core.controls.length, 0, String(message));
        };
        refuse(json => { json.version = 2; }, /unknown version 2/);
        refuse(json => { json.control.type = 'rocket'; }, /unknown type "rocket"/);
        refuse(json => { delete json.control.type; }, /has no type/);
        refuse(json => { json.control.width = '200'; }, /control\.width must be a number/);
        refuse(json => { json.control.height = -1; }, /negative size/);
        refuse(json => { json.control.border = [1, 2, 3]; }, /four numbers/);
        refuse(json => { json.control.themeName = 'nowhere'; }, /unknown theme "nowhere"/);
        refuse(json => { json.control.children = [{ type: 'button', x: 0, y: 0, width: 10, height: 10 }, { type: 'rocket' }]; }, /children\[1\] has the unknown type/);
        assert.throws(() => Controls.fromJSON(null), /not an object/);
        assert.throws(() => Controls.fromJSON({}), /unknown version/);
    });
    it('a value of the wrong kind is refused, and what was created is destroyed', () => {
        Core.reset();
        const json = through(Controls.toJSON(make(new FactoryFormRecorder(), [10, 10, 200, 100], { id: 'good' })));
        json.control.children = [{ type: 'button', x: 0, y: 0, width: 10, height: 10, text: 'fine' }, { type: 'button', x: 0, y: 0, width: 10, height: 10, enabled: 'yes' }];
        Core.reset();
        assert.throws(() => Controls.fromJSON(json), /"enabled" must be a boolean, not string/);
        assert.equal(Core.controls.length, 0);
        const tabs = { type: 'tabs', x: 0, y: 0, width: 100, height: 100, pages: [{ title: 'A', control: { type: 'rocket', x: 0, y: 0, width: 1, height: 1 } }] };
        assert.throws(() => Controls.fromJSON(tabs), /unknown type "rocket"/);
    });
    it('reads the JSON of a control alone, and gives the borders of the factory when none is written', () => {
        Core.reset();
        const button = Controls.fromJSON({ type: 'button', x: 1, y: 2, width: 80, height: 30, text: 'Bare' });
        assert.deepEqual([button.text, button.border.top, button.inside.x], ['Bare', 4, 1]);
        assert.equal(Controls.version, 1);
    });
});
