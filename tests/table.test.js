/** The table (ControlTable): a list with columns, a row of headers and a horizontal bar. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../dispatcher.js';
import { FactoryTable } from '../Controls/controltable.js';
import { createForm, box } from './helpers.js';

// The table is at (110, 60) in the page, 300 × 124, borders of 2: its inside is 296 × 120, from (112, 62).
// The headers are 28 high; the rows, 20: row i is at y = 100 + 20 i. The columns: 100, 60, then 100 by default.
let form, dispatcher, table, sorts;
function scene(flags = {}){
    form = createForm();
    dispatcher = new Dispatcher();
    const columns = [{ title: 'Name', key: 'name', width: 100 }, { title: 'Size', text: item => item.size + ' KB', width: 60, align: 'right' }, { title: 'Kind', key: 'kind' }];
    const items = [{ name: 'a.txt', size: 3, kind: 'text' }, { name: 'b.png', size: 20 }, { name: 'c.txt', size: 1, kind: null }];
    table = Object.assign(new FactoryTable().create(0, 0, 300, 124), { rowHeight: 20, columns, items, ...flags });
    sorts = [];
    table.onSort = column => sorts.push([column.title, table.sortDescending]);
    form.add(table);
    dispatcher.frame();
}
function click(x, y){ dispatcher.pointerDown('left', x, y); dispatcher.pointerUp('left', x, y); }
function drawn(){
    form.paint.calls = [];
    dispatcher.frame();
    return form.paint;
}
const HEADER = 76;
const keys = key => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false });

describe('ControlTable: columns and cells', () => {
    it('a cell shows the text of its column: a key of the item, or a function; nothing for a missing value', () => {
        scene();
        assert.deepEqual(table.items.map(item => table.columns.map(column => table.cellText(item, column))),
            [['a.txt', '3 KB', 'text'], ['b.png', '20 KB', ''], ['c.txt', '1 KB', '']]);
    });
    it('the rows come under the headers; each cell is written in its column, aligned', () => {
        scene();
        const texts = drawn().named('drawText').map(call => [call[2], call[0]]);
        // 'Size' is aligned on the right of its column, which ends at 12 + 100 + 60, less the margin of 6.
        assert.deepEqual(texts, [['a.txt', 18], ['3 KB', 134], ['text', 178], ['b.png', 18], ['20 KB', 126], ['c.txt', 18], ['1 KB', 134],
            ['Name', 18], ['Size', 134], ['Kind', 178]]);
        assert.deepEqual([table.headerHeight(), table.visibleRows()], [28, 4.6]);
        assert.deepEqual(table.rowsRectangle(), { x: 12, y: 40, width: 296, height: 92 });
    });
    it('a click on a row chooses it; the keys of the list still work', () => {
        scene();
        click(150, 120);
        assert.equal(table.selectedItem.name, 'b.png');
        dispatcher.keyDown(keys('ArrowDown'));
        assert.equal(table.selectedItem.name, 'c.txt');
        assert.deepEqual(sorts, []);
    });
});

describe('ControlTable: the headers', () => {
    it('a click on a header gives it the sort sign, turns it over the second time, and calls onSort', () => {
        scene();
        click(150, HEADER);
        assert.deepEqual([table.sortColumn.title, table.sortDescending], ['Name', false]);
        click(150, HEADER);
        assert.equal(table.sortDescending, true);
        click(230, HEADER);
        assert.deepEqual(sorts, [['Name', false], ['Name', true], ['Size', false]]);
        assert.equal(table.selectedIndex, -1, 'a header is not a row');
        assert.equal(drawn().named('drawLine').length, 2, 'the sort sign');
        table.columns[2].sortable = false;
        click(300, HEADER);
        click(400, HEADER);
        assert.equal(sorts.length, 3, 'a column that is not sorted, then the empty part of the headers');
    });
    it('released away from the headers before any frame, the column still takes the last move', () => {
        scene();
        dispatcher.pointerDown('left', 214, HEADER);
        dispatcher.pointerMove(264, 300, 1);
        dispatcher.pointerUp('left', 264, 300);
        assert.equal(table.columns[0].width, 150);
    });
    it('the right edge of a header is dragged to resize its column, down to a minimum', () => {
        scene();
        assert.equal(dispatcher.pointerMove(214, HEADER, 0), 'ew-resize');
        assert.equal(dispatcher.pointerMove(150, HEADER, 0), 'default');
        assert.equal(dispatcher.pointerMove(214, 130, 0), 'default', 'not in the rows');
        dispatcher.pointerDown('left', 214, HEADER);
        // Away from the table, the column follows the mouse at each frame.
        dispatcher.pointerMove(264, 300, 1);
        dispatcher.frame();
        assert.equal(table.columns[0].width, 150);
        dispatcher.pointerMove(0, HEADER, 1);
        dispatcher.frame();
        assert.equal(table.columns[0].width, 24);
        dispatcher.pointerMove(164, HEADER, 1);
        dispatcher.pointerUp('left', 164, HEADER);
        dispatcher.pointerMove(300, HEADER, 0);
        assert.equal(table.columns[0].width, 50);
        assert.deepEqual(sorts, [], 'the end of a resize is not a click on the header');
        click(270, HEADER);
        assert.deepEqual(sorts, [['Kind', false]], 'the columns after it have moved');
    });
    it('an abandoned press stops the resize', () => {
        scene();
        dispatcher.pointerDown('left', 214, HEADER);
        dispatcher.pointerCancel();
        dispatcher.pointerMove(300, HEADER, 0);
        assert.equal(table.columns[0].width, 100);
    });
});

describe('ControlTable: the horizontal bar', () => {
    it('only exists when the columns are wider than the table, and takes room from the rows', () => {
        scene();
        assert.deepEqual([table.horizontalBar.visible, table.footerHeight()], [false, 0]);
        table.columns[2].width = 200;
        dispatcher.frame();
        const bar = table.horizontalBar;
        assert.deepEqual([bar.visible, bar.max, bar.page, table.footerHeight()], [true, 64, 296, 14]);
        assert.deepEqual(box(bar), [12, 118, 296, 14]);
        assert.deepEqual(table.rowsRectangle(), { x: 12, y: 40, width: 296, height: 78 });
    });
    it('both bars together: each leaves its room to the other', () => {
        scene();
        table.columns[2].width = 150;   // 310: wider than 296
        for(let i = 0; i < 20; i++) table.items.push({ name: 'x' + i, size: i });
        dispatcher.frame();
        assert.deepEqual([table.scrollBar.visible, table.horizontalBar.visible], [true, true]);
        assert.deepEqual(box(table.scrollBar), [294, 40, 14, 78]);
        assert.deepEqual(box(table.horizontalBar), [12, 118, 282, 14]);
        assert.deepEqual([table.horizontalBar.max, table.scrollBar.max], [28, 23 - 3.9]);
    });
    it('scrolls the cells and the headers, sideways with the wheel; the columns out of view are not written', () => {
        scene();
        table.columns[0].width = 300;
        dispatcher.frame();
        dispatcher.pointerMove(200, 130, 0);
        assert.equal(dispatcher.wheel(100, 0), true);
        assert.equal(table.horizontalBar.value, 60);
        const texts = drawn().named('drawText').filter(call => call[2] === 'a.txt' || call[2] === 'Name').map(call => call[0]);
        assert.deepEqual(texts, [18 - 60, 18 - 60]);
        table.horizontalBar.value = 164;
        assert.deepEqual(drawn().named('drawText').map(call => call[2]).filter(text => text === 'Name' || text === 'a.txt'), ['a.txt', 'Name']);
        table.columns[0].width = 400;
        table.horizontalBar.value = 264;
        dispatcher.pointerMove(200, HEADER, 0);
        click(200, HEADER);
        assert.deepEqual(sorts, [['Name', false]], 'the mouse counts the scrolling');
        assert.equal(dispatcher.wheel(0, 100), false, 'three rows: nothing to scroll down');
    });
});
