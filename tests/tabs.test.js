/** The tabs (ControlTabs): a bar of titles, and the page of the chosen one. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryTabs } from '../Controls/controltabs.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { createForm, createControl, box } from './helpers.js';

// The window is at (100, 50), borders of 10. The tabs are at (110, 60) in the page, 400 × 300; their bar is 30 high.
// The fake painter measures 8 pixels per character, and a title has 14 on each side: 'One' is 52 wide, from x = 0;
// 'Second' 76, from 52; 'Third' 68, from 128.
let form, dispatcher, tabs, a, b, c, log;
function scene(width = 400){
    form = createForm();
    dispatcher = new Dispatcher();
    tabs = Object.assign(new FactoryTabs().create(0, 0, width, 300), { id: 'tabs' });
    form.add(tabs);
    [a, b, c] = ['a', 'b', 'c'].map(id => createControl(null, id, 0, 0, 50, 50));
    tabs.addPage('One', a);
    tabs.addPage('Second', b);
    tabs.addPage('Third', c);
    log = [];
    tabs.onChange = () => log.push(tabs.selectedIndex);
    dispatcher.frame();
}
const keys = (key, ctrl = false) => ({ key, keyCode: 0, shift: false, ctrl, alt: false, meta: false, capslock: null, repeat: false });
const press = (...list) => list.map(key => dispatcher.keyDown(keys(key)));
const down = (x, y) => { dispatcher.pointerDown('left', x, y); dispatcher.pointerUp('left', x, y); };
const shown = () => [a, b, c].map(page => [page.visible, page.enabled, page.dock]);
const ONE = [130, 75], SECOND = [200, 75], THIRD = [270, 75];

describe('ControlTabs: the pages', () => {
    it('the first page added is chosen; it alone is shown, and fills the room below the bar', () => {
        scene();
        assert.deepEqual([tabs.selectedIndex, tabs.selectedPage.control, tabs.pages.map(page => page.title)], [0, a, ['One', 'Second', 'Third']]);
        assert.deepEqual(shown(), [[true, true, 'fill'], [false, false, 'none'], [false, false, 'none']]);
        assert.deepEqual([box(a), box(b)], [[11, 40, 398, 269], [11, 40, 50, 50]], 'a hidden page keeps its size');
        assert.deepEqual(tabs.titles(), [{ x: 0, width: 52 }, { x: 52, width: 76 }, { x: 128, width: 68 }]);
    });
    it('a press on a title chooses its tab and calls onChange; the same again, or beside the titles: nothing', () => {
        scene();
        dispatcher.pointerDown('left', ...SECOND);
        assert.deepEqual([tabs.selectedIndex, log], [1, [1]], 'at the press, without waiting for the release');
        dispatcher.pointerUp('left', ...SECOND);
        down(...SECOND);
        down(450, 75);
        down(200, 200);
        assert.deepEqual([tabs.selectedIndex, log, shown()[1]], [1, [1], [true, true, 'fill']]);
        dispatcher.frame();
        assert.deepEqual(box(b), [11, 40, 398, 269]);
        down(...THIRD);
        down(...ONE);
        assert.deepEqual(log, [1, 2, 0]);
    });
    it('writing selectedIndex does not call onChange; select does; a wrong index chooses none', () => {
        scene();
        tabs.selectedIndex = 2;
        assert.deepEqual([tabs.selectedPage.control, log, shown()[2][0], shown()[0][0]], [c, [], true, false]);
        tabs.select(1);
        tabs.select(1);
        tabs.select(7);
        assert.deepEqual(log, [1]);
        tabs.selectedIndex = 99;
        assert.deepEqual([tabs.selectedIndex, tabs.selectedPage, shown().map(page => page[0])], [-1, null, [false, false, false]]);
    });
    it('listeners hear change; the title of a page can be changed', () => {
        scene();
        const heard = [];
        tabs.events.on('change', control => heard.push(control.selectedPage.title));
        tabs.pages[1].title = 'Renamed';
        down(...SECOND);
        assert.deepEqual([heard, tabs.titles()[1]], [['Renamed'], { x: 52, width: 84 }]);
    });
    it('removePage gives the control back, shown and usable; the chosen page stays chosen', () => {
        scene();
        tabs.selectedIndex = 1;
        assert.equal(tabs.removePage(0), a);
        assert.deepEqual([a.parent, a.visible, a.enabled, a.dock, tabs.selectedIndex, tabs.selectedPage.control], [null, true, true, 'none', 0, b]);
        assert.equal(tabs.removePage(0), b);
        assert.deepEqual([tabs.selectedPage.control, c.visible, log], [c, true, []], 'the chosen one removed: the next takes its place');
        assert.equal(tabs.removePage(5), null);
        tabs.removePage(0);
        assert.deepEqual([tabs.selectedIndex, tabs.pages], [-1, []]);
        const again = tabs.addPage('Again', a);
        assert.deepEqual([tabs.selectedIndex, again.control, a.dock], [0, a, 'fill']);
    });
    it('a page destroyed from outside is no longer a tab', () => {
        scene();
        tabs.selectedIndex = 2;
        a.dispose();
        dispatcher.frame();
        assert.deepEqual([tabs.pages.map(page => page.title), tabs.selectedPage.control], [['Second', 'Third'], c]);
        c.dispose();
        dispatcher.frame();
        assert.deepEqual([tabs.pages.map(page => page.title), tabs.selectedPage.control, b.visible], [['Second'], b, true]);
    });
});

describe('ControlTabs: the keyboard and the focus', () => {
    it('Left, Right, Home and End choose, without going round; other keys are not used', () => {
        scene();
        tabs.focus();
        assert.deepEqual(press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'ArrowLeft', 'End', 'x'), [true, true, true, true, true, true, true, false]);
        assert.deepEqual(log, [1, 2, 1, 0, 2]);
        assert.equal(dispatcher.keyDown(keys('ArrowLeft', true)), false);
        assert.deepEqual(log, [1, 2, 1, 0, 2]);
    });
    it('Tab goes through the bar and the chosen page only', () => {
        scene();
        const inA = new FactoryButton().create(10, 10, 80, 30), inB = new FactoryButton().create(10, 10, 80, 30);
        a.add(inA);
        b.add(inB);
        dispatcher.frame();
        assert.deepEqual(form.lineage.tabStops(), [tabs, inA]);
        tabs.selectedIndex = 1;
        assert.deepEqual(form.lineage.tabStops(), [tabs, inB]);
    });
    it('the focus does not stay in a page that goes away: the bar takes it', () => {
        scene();
        const inA = new FactoryButton().create(10, 10, 80, 30);
        a.add(inA);
        inA.focus();
        tabs.select(1);
        assert.equal(Core.focus, tabs);
        tabs.select(0);
        inA.focus();
        tabs.removePage(0);
        assert.equal(Core.focus, tabs);
    });
    it('a hidden page receives neither the mouse nor a click meant for the chosen one', () => {
        scene();
        const calls = [];
        a.mouse.leftDown = () => calls.push('a');
        b.mouse.leftDown = () => calls.push('b');
        down(300, 200);
        tabs.selectedIndex = 1;
        dispatcher.frame();
        down(300, 200);
        assert.deepEqual(calls, ['a', 'b']);
    });
});

describe('ControlTabs: the bar', () => {
    it('too many tabs for the width: they share it', () => {
        scene(98);
        const titles = tabs.titles();
        assert.deepEqual(titles, [{ x: 0, width: 26 }, { x: 26, width: 38 }, { x: 64, width: 34 }]);
        down(110 + 70, 75);
        assert.equal(tabs.selectedIndex, 2);
    });
    it('draws every title, the chosen one joined to its page, and only the chosen page', () => {
        scene();
        a.customTheme().background.color = 'pageA';
        b.customTheme().background.color = 'pageB';
        form.paint.calls = [];
        dispatcher.frame();
        const paint = form.paint;
        assert.deepEqual(paint.named('drawText').map(call => call[2]), ['One', 'Second', 'Third']);
        const colours = paint.named('fillRectangle').map(call => call[4]);
        assert.deepEqual([colours.includes('pageA'), colours.includes('pageB')], [true, false]);
        assert.ok(paint.named('fillRectangle').some(call => call.join() === [10, 10, 52, 2, '#1a66d6'].join()), 'the accent line over the chosen tab');
        assert.deepEqual(paint.named('strokeRectangle').filter(call => call[4] === '#1a66d6'), [], 'no focus yet');
        tabs.focus();
        paint.calls = [];
        dispatcher.frame();
        assert.equal(paint.named('strokeRectangle').filter(call => call[4] === '#1a66d6').length, 1);
    });
    it('disabled, the titles fade and a press chooses nothing', () => {
        scene();
        tabs.enabled = false;
        down(...SECOND);
        form.paint.calls = [];
        dispatcher.frame();
        assert.deepEqual([tabs.selectedIndex, form.paint.named('withAlpha')[0]], [0, [0.4]]);
    });
});

describe('ControlTabs: designed', () => {
    it('a drag on the bar draws no rectangle (Mouse.selectsInside); a drag on the chosen page selects what is placed on it', () => {
        scene();
        const button = createControl(a, 'button', 20, 20, 80, 30);
        Core.editing = true;
        form.selecting = true;
        const drag = (from, to) => { dispatcher.pointerDown('left', ...from); dispatcher.pointerMove(...to, 1); dispatcher.pointerUp('left', ...to); };
        drag([450, 75], [130, 200]);
        assert.deepEqual([Core.selected, tabs.mouse.selectsInside(), Core.marquee], [[tabs], false, null]);
        drag([450, 300], [130, 120]);
        assert.deepEqual(Core.selected, [button]);
        drag([450, 300], [400, 280]);
        assert.deepEqual(Core.selected, [a]);
        Core.editing = false;
        Core.selection = null;
    });
});
