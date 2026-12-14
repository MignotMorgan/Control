/** The menu (ControlMenu), which opens over everything, and the menu bar (ControlMenuBar). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryMenu, FactoryMenuBar, matchesShortcut, findShortcut } from '../Controls/controlmenu.js';
import { Actions } from '../actions.js';
import { Controls } from '../serialize.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { PaintRecorder, createForm, createControl, ids } from './helpers.js';

class FactoryMenuRecorder extends FactoryMenu {
    createPaint(){ return new PaintRecorder(); }
}
class FactoryWindowRecorder extends FactoryWindow {
    createPaint(){ return new PaintRecorder(); }
}

// The window is at (100, 50), 600 × 400, borders of 10. The fake painter measures 8 pixels per character.
// A menu row is 28 high, a separator 9; the menu has a border of 1.
let form, dispatcher, menu, chosen, under;
function scene(){
    form = createForm();
    delete Core.area;
    dispatcher = new Dispatcher();
    under = createControl(form, 'under', 0, 0, 580, 380);
    under.calls = [];
    for(const name of ['leftDown', 'leftUp', 'click', 'rightDown']) under.mouse[name] = () => under.calls.push(name);
    chosen = [];
    menu = new FactoryMenuRecorder().create();
    menu.id = 'menu';
    menu.items = [{ text: 'Open', onClick: item => chosen.push(item.text) }, { text: 'Save', enabled: false, onClick: () => chosen.push('Save') },
        { separator: true }, { text: 'Close the window', onClick: () => chosen.push('Close') }];
}
const keys = key => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false });
const press = (...list) => list.map(key => dispatcher.keyDown(keys(key)));
function click(x, y){ dispatcher.pointerDown('left', x, y); dispatcher.pointerUp('left', x, y); }
const place = control => [control.inside.x, control.inside.y, control.size.width, control.size.height];

describe('ControlMenu: opening and closing', () => {
    it('is created closed; show opens it in front, sized for its items, with the focus', () => {
        scene();
        assert.deepEqual([ids(Core.controls), menu.shown], [['form'], false]);
        under.focus();
        menu.show(300, 200);
        // 'Close the window': 16 characters of 8, 14 on each side, a border of 1 on each side.
        assert.deepEqual(place(menu), [300, 200, 128 + 28 + 2, 3 * 28 + 9 + 2]);
        assert.deepEqual([ids(Core.controls), menu.shown, Core.popup, Core.focus], [['form', 'menu'], true, menu, menu]);
        menu.items = [{ text: 'A' }];
        menu.show(10, 20);
        assert.deepEqual(place(menu), [10, 20, 122, 30], 'never narrower than 120');
        menu.close();
        assert.deepEqual([ids(Core.controls), menu.shown, Core.popup, Core.focus], [['form'], false, null, under]);
    });
    it('stays in the area given by the host', () => {
        scene();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        menu.show(790, 590);
        assert.deepEqual(place(menu), [800 - 158, 600 - 95, 158, 95]);
        menu.show(-50, -50);
        assert.deepEqual(place(menu).slice(0, 2), [0, 0]);
        delete Core.area;
    });
    it('a click on an item closes the menu, then calls onClick; a faded item or a separator: nothing', () => {
        scene();
        under.focus();
        menu.show(300, 200);
        click(320, 201 + 28 + 14);
        click(320, 201 + 56 + 4);
        assert.deepEqual([chosen, menu.shown], [[], true]);
        click(320, 215);
        assert.deepEqual([chosen, menu.shown, Core.focus], [['Open'], false, under]);
        assert.deepEqual(under.calls, [], 'the control under the menu received nothing');
    });
    it('a press elsewhere closes it, and goes no further; the next one is an ordinary press', () => {
        for(const button of ['left', 'right']){
            scene();
            menu.show(300, 200);
            dispatcher.pointerDown(button, 150, 100);
            assert.equal(menu.shown, false);
            dispatcher.pointerUp(button, 150, 100);
            assert.deepEqual(under.calls.filter(name => name !== 'leftUp'), [], 'neither press nor click');
            assert.equal(Core.transformation.control, null);
        }
        click(150, 100);
        assert.deepEqual(under.calls.slice(-3), ['leftDown', 'leftUp', 'click']);
        scene();
        menu.show(300, 200);
        dispatcher.pointerDown('left', 5, 5);
        assert.equal(menu.shown, false, 'outside every window too');
    });
    it('the loss of the focus of the host closes it; a second menu closes the first', () => {
        scene();
        menu.show(300, 200);
        dispatcher.blur();
        assert.equal(menu.shown, false);
        const other = new FactoryMenuRecorder().create();
        menu.show(300, 200);
        other.show(100, 100);
        assert.deepEqual([menu.shown, other.shown, Core.controls.includes(menu)], [false, true, false]);
        other.close();
    });
    it('onHide is called once the menu is closed; the focus does not go back to a control that is gone', () => {
        scene();
        let hidden = 0;
        menu.onHide = () => hidden++;
        under.focus();
        menu.show(300, 200);
        under.dispose();
        menu.close();
        menu.close();
        assert.deepEqual([hidden, Core.focus], [1, null]);
    });
});

describe('ControlMenu: the keyboard and the highlight', () => {
    it('Down, Up, Home and End skip what cannot be chosen; Enter chooses; Escape and Tab close', () => {
        scene();
        menu.show(300, 200);
        assert.equal(menu.index, -1);
        assert.deepEqual(press('ArrowDown'), [true]);
        assert.equal(menu.index, 0);
        press('ArrowDown');
        assert.equal(menu.index, 3, 'the faded item and the separator are skipped');
        press('ArrowDown');
        assert.equal(menu.index, 0, 'after the last comes the first');
        press('ArrowUp');
        assert.equal(menu.index, 3);
        press('Home'); assert.equal(menu.index, 0);
        press('End'); assert.equal(menu.index, 3);
        press('Enter');
        assert.deepEqual([chosen, menu.shown], [['Close'], false]);
        for(const key of ['Escape', 'Tab']){
            menu.show(300, 200);
            assert.deepEqual(press(key), [true]);
            assert.equal(menu.shown, false);
        }
        menu.show(300, 200);
        press('ArrowUp');
        assert.equal(menu.index, 3, 'Up from nothing goes to the last');
        press(' ');
        assert.deepEqual(chosen, ['Close', 'Close']);
        menu.show(300, 200);
        press('Enter');
        assert.equal(menu.shown, true, 'nothing highlighted: nothing chosen');
        assert.deepEqual(press('a', 'F5'), [false, false]);
    });
    it('the mouse highlights the item it moves over, and leaves the keyboard alone while it is still', () => {
        scene();
        menu.show(300, 200);
        dispatcher.pointerMove(320, 215, 0);
        dispatcher.frame();
        assert.equal(menu.index, 0);
        press('End');
        dispatcher.frame();
        assert.equal(menu.index, 3, 'the still mouse does not take the highlight back');
        dispatcher.pointerMove(320, 240, 0);
        dispatcher.frame();
        assert.equal(menu.index, -1, 'over a faded item');
    });
    it('the highlighted item is filled, a faded one is faded, a separator is a line', () => {
        scene();
        menu.show(300, 200);
        menu.index = 0;
        menu.paint.calls = [];
        dispatcher.frame();
        const paint = menu.paint;
        assert.deepEqual(paint.named('drawText').map(call => call[2]), ['Open', 'Save', 'Close the window']);
        assert.deepEqual(paint.named('fillRectangle').slice(1), [[1, 1, 156, 28, '#1a66d6'], [7, 61, 144, 1, '#8a8a8a']]);
        assert.deepEqual(paint.named('withAlpha'), [[0.4]]);
    });
});

describe('ControlMenuBar', () => {
    // The bar is docked at the top of the window: at (110, 60) in the page, 580 × 28. 'File' and 'Edit' are 52 wide.
    let bar, button;
    function barScene(){
        scene();
        form.remove(under);
        bar = Object.assign(new FactoryMenuBar().create(), { id: 'bar', dock: 'top' });
        bar.createMenu = () => Object.assign(new FactoryMenuRecorder().create(), { id: 'popup' });
        bar.menus = [{ text: 'File', items: [{ text: 'New', onClick: () => chosen.push('New') }, { text: 'Quit', onClick: () => chosen.push('Quit') }] },
            { text: 'Edit', items: [{ text: 'Copy', onClick: () => chosen.push('Copy') }] }, { text: 'Empty' }];
        form.add(bar);
        button = new FactoryButton().create(20, 60, 100, 30);
        form.add(button);
        dispatcher.frame();
        button.focus();
    }
    const FILE = [130, 74], EDIT = [180, 74];
    it('a press on a title opens its menu just below it, and leaves the focus where it was', () => {
        barScene();
        assert.deepEqual(bar.titles(), [{ x: 0, width: 52 }, { x: 52, width: 52 }, { x: 104, width: 60 }]);
        dispatcher.pointerDown('left', ...EDIT);
        assert.deepEqual([bar.openIndex, bar.menu.shown, place(bar.menu).slice(0, 2)], [1, true, [162, 88]]);
        dispatcher.pointerUp('left', ...EDIT);
        assert.equal(bar.menu.shown, true);
        click(170, 100);
        assert.deepEqual([chosen, bar.openIndex, Core.focus], [['Copy'], -1, button]);
    });
    it('a second press on the title closes the menu', () => {
        barScene();
        click(...FILE);
        click(...FILE);
        assert.equal(bar.openIndex, -1);
        click(...FILE);
        assert.equal(bar.openIndex, 0);
        bar.close();
        assert.equal(bar.openIndex, -1);
    });
    it('while a menu is open, the mouse over another title opens that one; closed, it opens nothing', () => {
        barScene();
        dispatcher.pointerMove(...EDIT, 0);
        dispatcher.frame();
        assert.equal(bar.openIndex, -1);
        click(...FILE);
        dispatcher.pointerMove(...EDIT, 0);
        dispatcher.frame();
        assert.deepEqual([bar.openIndex, bar.menu.items.map(item => item.text), bar.menu.inside.x], [1, ['Copy'], 162]);
        dispatcher.pointerMove(400, 74, 0);
        dispatcher.frame();
        assert.equal(bar.openIndex, 1, 'past the titles, the menu stays');
    });
    it('Left and Right go to the menu beside, round the bar', () => {
        barScene();
        click(...FILE);
        press('ArrowRight');
        assert.deepEqual([bar.openIndex, bar.menu.index], [1, 0]);
        press('ArrowLeft', 'ArrowLeft');
        assert.equal(bar.openIndex, 2);
        press('ArrowRight', 'ArrowDown', 'Enter');
        assert.deepEqual([chosen, bar.openIndex, Core.focus], [['Quit'], -1, button]);
    });
    it('the bar draws its titles, the open one darker; its menu is destroyed with it', () => {
        barScene();
        click(...FILE);
        form.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual(form.paint.named('drawText').map(call => call[2]).slice(0, 3), ['File', 'Edit', 'Empty']);
        assert.deepEqual(form.paint.named('withAlpha')[0], [0.2]);
        const popup = bar.menu;
        bar.dispose();
        assert.deepEqual([popup.paint.named('dispose').length, bar.menu, Core.popup], [1, null, null]);
    });
    it('under an open menu, the standard window keeps its plain title', () => {
        Core.reset();
        dispatcher = new Dispatcher();
        const w = new FactoryWindowRecorder().create(100, 50, 400, 300);
        w.title = 'Title';
        const popup = new FactoryMenuRecorder().create();
        popup.items = [{ text: 'A' }];
        popup.show(150, 100);
        w.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual(w.paint.named('withAlpha'), []);
        assert.deepEqual(ids(Core.controls.slice(-1)), ['']);
        popup.close();
    });
});

describe('The menus and the actions', () => {
    // A function is not written in JSON; the name of an action is: a menu that was saved still works.
    let bar, told;
    function actionScene(){
        scene();
        form.remove(under);
        Actions.clear();
        told = [];
        Actions.register('save', (control, value, item) => told.push(['save', control.id, item.text]));
        Actions.register('deep', (control, value, item) => told.push(['deep', control.id, item.text]));
        bar = Object.assign(new FactoryMenuBar().create(), { id: 'bar', dock: 'top' });
        bar.createMenu = () => Object.assign(new FactoryMenuRecorder().create(), { id: 'popup', createSubMenu: () => new FactoryMenuRecorder().create() });
        bar.menus = [{ text: 'File', items: [{ text: 'Save', action: 'save', shortcut: 'Ctrl+S', onClick: () => told.push(['onClick']) },
            { text: 'Unknown', action: 'nobody' }, { text: 'More', items: [{ text: 'Deep', action: 'deep' }] }] }];
        form.add(bar);
        dispatcher.frame();
    }
    it('an item of a menu bar calls its onClick, then its action with the bar and the item', () => {
        actionScene();
        bar.open(0);
        bar.menu.choose(0);
        assert.deepEqual([told, bar.openIndex], [[['onClick'], ['save', 'bar', 'Save']], -1]);
    });
    it('an action that is not declared does nothing; an item of a sub-menu calls its own with the bar too', () => {
        actionScene();
        bar.open(0);
        bar.menu.choose(1);
        assert.deepEqual(told, []);
        bar.open(0);
        bar.menu.choose(2);
        bar.menu.subMenu.choose(0);
        assert.deepEqual(told, [['deep', 'bar', 'Deep']]);
    });
    it('the shortcut of an item calls its action', () => {
        actionScene();
        dispatcher.keyDown({ ...keys('s'), ctrl: true });
        assert.deepEqual(told, [['onClick'], ['save', 'bar', 'Save']]);
    });
    it('an item gives its value to its action, after the bar and before the item; it is written in JSON', () => {
        actionScene();
        Actions.register('open', (control, value, item) => told.push([control.id, value, item.text]));
        bar.menus = [{ text: 'Go', items: [{ text: 'Options', action: 'open', value: 'options', shortcut: 'Ctrl+O' }, { text: 'Plain', action: 'open' }, { text: 'Empty', action: 'open', value: '' }] }];
        bar.open(0);
        bar.menu.choose(0);
        bar.open(0);
        bar.menu.choose(1);
        bar.open(0);
        bar.menu.choose(2);
        dispatcher.keyDown({ ...keys('o'), ctrl: true });
        assert.deepEqual(told, [['bar', 'options', 'Options'], ['bar', undefined, 'Plain'], ['bar', undefined, 'Empty'], ['bar', 'options', 'Options']]);
        assert.deepEqual(JSON.parse(JSON.stringify(bar.write())).menus[0].items[0], { text: 'Options', action: 'open', value: 'options', shortcut: 'Ctrl+O' });
    });
    it('a menu bar read from its JSON has lost its functions, and still calls its actions', () => {
        actionScene();
        const copy = Controls.fromJSON(JSON.parse(JSON.stringify(bar.write())));
        copy.createMenu = () => Object.assign(new FactoryMenuRecorder().create(), { id: 'popup' });
        form.remove(bar);
        form.add(copy);
        dispatcher.frame();
        assert.deepEqual(copy.menus[0].items[0], { text: 'Save', action: 'save', shortcut: 'Ctrl+S' });
        copy.open(0);
        copy.menu.choose(0);
        assert.deepEqual(told, [['save', 'bar', 'Save']]);
    });
    it('a menu opened alone calls the actions with itself', () => {
        actionScene();
        menu.items = [{ text: 'Save', action: 'save' }];
        menu.show(300, 200);
        menu.choose(0);
        assert.deepEqual(told, [['save', 'menu', 'Save']]);
    });
});

describe('ControlMenu: sub-menus', () => {
    // The menu is at (300, 200): 'Open', 'Recent' (a sub-menu), a separator, 'Close'. Rows of 28, a border of 1.
    // 'Recent' is the longest text: 6 characters of 8, 14 on each side and 14 for the arrow: under 120, so 122 wide.
    let sub;
    function subScene(){
        scene();
        menu.createSubMenu = () => Object.assign(new FactoryMenuRecorder().create(), { id: 'sub' });
        menu.items = [{ text: 'Open', onClick: () => chosen.push('Open') },
            { text: 'Recent', items: [{ text: 'a.txt', onClick: () => chosen.push('a.txt') }, { text: 'More', items: [{ text: 'b.txt', onClick: () => chosen.push('b.txt') }] }] },
            { separator: true }, { text: 'Close', onClick: () => chosen.push('Close') }];
        under.focus();
        menu.show(300, 200);
        sub = () => menu.subMenu;
    }
    const RECENT = [320, 201 + 28 + 14], OPEN = [320, 201 + 14];
    function over(x, y){ dispatcher.pointerMove(x, y, 0); dispatcher.frame(); }
    it('the mouse over an item opens its sub-menu beside it; over another item, it closes', () => {
        subScene();
        assert.deepEqual([menu.subMenu, menu.subIndex], [null, -1]);
        over(...RECENT);
        assert.deepEqual([menu.subIndex, sub().shown, menu.shown, Core.popup, Core.focus], [1, true, true, sub(), sub()]);
        // On the right of the menu, covering it by 2, at the height of its item.
        assert.deepEqual(place(sub()).slice(0, 2), [300 + 122 - 2, 200 + 28]);
        assert.deepEqual(ids(Core.controls), ['form', 'menu', 'sub']);
        over(...OPEN);
        assert.deepEqual([menu.subIndex, sub().shown, menu.shown, Core.popup, Core.focus], [-1, false, true, menu, menu]);
    });
    it('an item of the sub-menu is chosen: every menu closes, and the focus goes back', () => {
        subScene();
        over(...RECENT);
        click(440, 229 + 14);
        assert.deepEqual([chosen, menu.shown, sub().shown, Core.popup, Core.focus, ids(Core.controls)], [['a.txt'], false, false, null, under, ['form']]);
    });
    it('a click on the item of a sub-menu opens it and chooses nothing; a press in the first menu is not a press outside', () => {
        subScene();
        click(...RECENT);
        assert.deepEqual([chosen, menu.subIndex, menu.shown], [[], 1, true]);
        over(440, 229 + 14);
        click(...OPEN);
        assert.deepEqual([chosen, Core.popup], [['Open'], null]);
    });
    it('a press outside closes them all, and goes no further', () => {
        subScene();
        over(...RECENT);
        click(150, 300);
        assert.deepEqual([menu.shown, sub().shown, Core.popup, under.calls.filter(name => name !== 'leftUp'), ids(Core.controls)], [false, false, null, [], ['form']]);
    });
    it('with the keyboard: Right opens the sub-menu on its first item, Left and Escape close it alone', () => {
        subScene();
        press('ArrowDown', 'ArrowDown', 'ArrowRight');
        assert.deepEqual([menu.index, menu.subIndex, sub().index, Core.focus], [1, 1, 0, sub()]);
        press('ArrowLeft');
        assert.deepEqual([menu.subIndex, menu.shown, Core.focus, menu.index], [-1, true, menu, 1]);
        press('Enter');
        assert.deepEqual([menu.subIndex, sub().index], [1, 0]);
        press('Escape');
        assert.deepEqual([menu.subIndex, menu.shown, Core.focus], [-1, true, menu]);
        press('ArrowRight', 'Enter');
        assert.deepEqual([chosen, Core.popup, Core.focus], [['a.txt'], null, under]);
    });
    it('a sub-menu has its own sub-menus', () => {
        subScene();
        press('ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowRight');
        const deep = sub().subMenu;
        assert.deepEqual([sub().subIndex, deep.shown, Core.popup, deep.items.map(item => item.text), menu.shown], [1, true, deep, ['b.txt'], true]);
        assert.deepEqual([deep.root, deep.holds(menu), menu.holds(deep)], [menu, true, false]);
        press('Enter');
        assert.deepEqual([chosen, Core.popup, ids(Core.controls)], [['b.txt'], null, ['form']]);
    });
    it('without room on the right, the sub-menu opens on the left', () => {
        subScene();
        menu.close();
        Core.area = () => ({ x: 0, y: 0, width: 800, height: 600 });
        menu.show(700, 200);
        assert.equal(menu.inside.x, 800 - 122);
        press('ArrowDown', 'ArrowDown', 'ArrowRight');
        assert.equal(sub().inside.x, 678 - sub().size.width + 2);
    });
    it('showing the menu again, closing it or destroying it takes its sub-menu along', () => {
        subScene();
        over(...RECENT);
        menu.show(100, 100);
        assert.deepEqual([sub().shown, menu.shown, Core.popup], [false, true, menu]);
        press('ArrowDown', 'ArrowDown', 'ArrowRight');
        menu.close();
        assert.deepEqual([sub().shown, Core.popup, Core.focus], [false, null, under]);
        const child = sub();
        menu.dispose();
        assert.deepEqual([child.paint.named('dispose').length, menu.subMenu], [1, null]);
    });
    it('the item whose sub-menu is open stays highlighted, and has an arrow instead of a shortcut', () => {
        subScene();
        over(...RECENT);
        over(440, 229 + 14);
        menu.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual(menu.paint.named('fillRectangle')[1], [1, 29, 120, 28, '#1a66d6']);
        assert.equal(menu.paint.named('drawLine').length, 2);
    });
    it('a window keeps its plain title under a menu and its sub-menu', () => {
        subScene();
        const w = new FactoryWindowRecorder().create(100, 50, 400, 300);
        w.title = 'Title';
        menu.show(300, 200);
        press('ArrowDown', 'ArrowDown', 'ArrowRight');
        w.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual([sub().shown, w.paint.named('withAlpha')], [true, []]);
    });
});

describe('ControlMenu: shortcuts', () => {
    const k = (key, more = {}) => ({ ...keys(key), ...more });
    it('matchesShortcut reads "Ctrl+S", whatever the case, with the usual short names', () => {
        assert.equal(matchesShortcut('Ctrl+S', k('s', { ctrl: true })), true);
        assert.equal(matchesShortcut('ctrl+shift+n', k('N', { ctrl: true, shift: true })), true);
        assert.equal(matchesShortcut('Ctrl+S', k('s')), false);
        assert.equal(matchesShortcut('Ctrl+S', k('s', { ctrl: true, shift: true })), false);
        assert.equal(matchesShortcut('Del', k('Delete')), true);
        assert.equal(matchesShortcut('F2', k('F2')), true);
        assert.equal(matchesShortcut('Esc', k('Escape')), true);
        assert.equal(matchesShortcut('Ctrl++', k('+', { ctrl: true })), true);
        assert.equal(matchesShortcut('Alt+Space', k(' ', { alt: true })), true);
        assert.deepEqual([matchesShortcut('', k('a')), matchesShortcut(undefined, k('a'))], [false, false]);
    });
    it('findShortcut looks in the sub-menus, and leaves out what cannot be chosen', () => {
        const save = { text: 'Save', shortcut: 'Ctrl+S' }, deep = { text: 'Deep', shortcut: 'F5' };
        const items = [{ text: 'Off', shortcut: 'F2', enabled: false }, { separator: true }, save, { text: 'More', shortcut: 'F9', items: [deep] },
            { text: 'Closed', enabled: false, items: [{ text: 'Hidden', shortcut: 'F6' }] }];
        assert.equal(findShortcut(items, k('s', { ctrl: true })), save);
        assert.equal(findShortcut(items, k('F5')), deep);
        assert.deepEqual([findShortcut(items, k('F2')), findShortcut(items, k('F6')), findShortcut(items, k('F9')), findShortcut(undefined, k('a'))], [null, null, null, null]);
    });
    it('the shortcut is written on the right of its item, and widens the menu', () => {
        scene();
        menu.items = [{ text: 'Save', shortcut: 'Ctrl+S' }, { text: 'Save everything' }];
        menu.show(300, 200);
        // 'Save everything': 15 characters of 8; 'Ctrl+S': 6; 24 between them, 14 on each side, a border of 1.
        assert.equal(menu.size.width, 120 + 24 + 48 + 28 + 2);
        menu.paint.calls = [];
        dispatcher.frame();
        const texts = menu.paint.named('drawText');
        assert.deepEqual(texts.map(call => call[2]), ['Save', 'Ctrl+S', 'Save everything']);
        assert.equal(texts[1][0], 1 + 14 + (222 - 2 - 28) - 48, 'against the right edge');
    });

    let bar, button, field;
    function barScene(){
        scene();
        form.remove(under);
        bar = Object.assign(new FactoryMenuBar().create(), { id: 'bar', dock: 'top' });
        bar.createMenu = () => Object.assign(new FactoryMenuRecorder().create(), { id: 'popup' });
        bar.menus = [{ text: 'File', items: [{ text: 'Save', shortcut: 'Ctrl+S', onClick: () => chosen.push('Save') },
            { text: 'Delete', shortcut: 'Del', onClick: () => chosen.push('Delete') },
            { text: 'Export', items: [{ text: 'As text', shortcut: 'Ctrl+Shift+T', onClick: () => chosen.push('Text') }] }] }];
        form.add(bar);
        button = new FactoryButton().create(20, 60, 100, 30);
        form.add(button);
        field = new FactoryText().create(20, 120, 200, 30);
        form.add(field);
        dispatcher.frame();
        button.focus();
    }
    it('the shortcuts of a menu bar work while its window has the focus', () => {
        barScene();
        const save = k('s', { ctrl: true });
        assert.equal(dispatcher.acceptsKey(save), true);
        assert.deepEqual([dispatcher.keyDown(save), chosen], [true, ['Save']]);
        assert.deepEqual([dispatcher.keyDown(k('T', { ctrl: true, shift: true })), chosen], [true, ['Save', 'Text']], 'in a sub-menu');
        assert.deepEqual([dispatcher.keyDown(k('x', { ctrl: true })), dispatcher.acceptsKey(k('x', { ctrl: true }))], [false, false]);
        bar.menus[0].items[0].enabled = false;
        assert.deepEqual([dispatcher.keyDown(save), chosen.length], [false, 2], 'a faded item has no shortcut');
    });
    it('the control that has the focus keeps the keys it uses', () => {
        barScene();
        field.focus();
        field.setText('abc');
        assert.deepEqual([dispatcher.keyDown(k('Delete')), chosen], [true, []], 'Delete is for the text field');
        assert.deepEqual([dispatcher.keyDown(k('s', { ctrl: true })), chosen], [true, ['Save']]);
        button.focus();
        assert.deepEqual([dispatcher.keyDown(k('Delete')), chosen], [true, ['Save', 'Delete']]);
    });
    it('without a focus, the window in front answers; a disabled bar and a window behind a modal one do not', () => {
        barScene();
        Core.focus = null;
        assert.deepEqual([dispatcher.keyDown(k('s', { ctrl: true })), chosen], [true, ['Save']]);
        bar.enabled = false;
        assert.equal(dispatcher.keyDown(k('s', { ctrl: true })), false);
        bar.enabled = true;
        button.focus();
        const modal = Object.assign(new FactoryWindowRecorder().create(300, 150, 200, 150), { modal: true });
        assert.deepEqual([dispatcher.keyDown(k('s', { ctrl: true })), chosen], [false, ['Save']]);
        modal.close();
    });
    it('an open menu is closed by the shortcut', () => {
        barScene();
        bar.open(0);
        assert.equal(bar.openIndex, 0);
        dispatcher.keyDown(k('s', { ctrl: true }));
        assert.deepEqual([chosen, Core.popup], [[], bar.menu], 'the open menu has the focus: it is not the window of the bar');
    });
});
