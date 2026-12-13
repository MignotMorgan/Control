/** The menu (ControlMenu), which opens over everything, and the menu bar (ControlMenuBar). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryMenu, FactoryMenuBar } from '../Controls/controlmenu.js';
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
