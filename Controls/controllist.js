import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse, Keyboard } from '../input.js';
import { FactoryScrollBar } from './controlscrollbar.js';

export const BAR = 14;    // the width of the scroll bar, in pixels
export const MARGIN = 6;  // between the edge of a row and its text
/** Are these items all plain texts, numbers or booleans: what a JSON can hold as it is? */
export const plainItems = items => Array.isArray(items) && items.every(item => ['string', 'number', 'boolean'].includes(typeof item));

/**
 * ControlList: rows, one of which can be chosen.
 *   - items ([])           : the items, in an ordinary array: changing it is enough, nothing has to be called.
 *   - itemText(item)       : the text of an item; to override if they are not texts: list.itemText = user => user.name.
 *   - selectedIndex (-1)   : the chosen row, -1 if none. Writing it brings it into view, without calling onChange().
 *   - selectedItem (read-only): its item, or null.
 *   - onChange()           : to override; called when the user chooses another row.
 *   - select(index)        : chooses it as the user would.
 *   - rowHeight (0)        : the height of a row; 0: from the font.
 *   - scrollBar (read-only): its scroll bar, hidden when everything fits; its unit is the row.
 *   - dragRows (false)     : can the user drag a row to another control? The item is carried as data: the target
 *                            reads it in the event drop (event.data), and the list tells dragStart and dragEnd.
 *   - dragText(index)      : the text of the label that follows the mouse; the text of the row by default.
 * With the mouse: click, wheel, bar. With the keyboard: arrows, Page Up/Down, Home and End.
 * Only the visible rows are drawn.
 * To build another control made of rows (ControlTree, ControlTable): extend it, override DrawList.drawRow(),
 * and headerHeight() or footerHeight() to keep room above or below the rows.
 */
export class ControlList extends Control {
    #selected = -1;
    #scrollBar = null;
    constructor(){
        super();
        this.tabStop = true;
        this.valueKey = 'selectedIndex';
        this.items = [];
        this.rowHeight = 0;
        this.dragRows = false;
    }
    dragText(index){ return String(this.itemText(this.items[index])); }
    /**
     * The items are written only when they are all plain texts, numbers or booleans: otherwise they are the data
     * of the program, which gives them again after reading. The chosen row is then not written either.
     */
    writeState(){
        const plain = plainItems(this.items);
        return { ...super.writeState(), rowHeight: this.rowHeight, dragRows: this.dragRows,
            items: plain ? this.items.slice() : undefined, selectedIndex: plain ? this.selectedIndex : undefined };
    }
    initialize(){
        super.initialize();
        const bar = new FactoryScrollBar().create(0, 0, BAR);
        // The bar is part of the list: the focus stays on the list.
        bar.canFocus = false;
        bar.owned = true;
        this.add(bar);
        this.#scrollBar = bar;
    }
    get scrollBar(){ return this.#scrollBar; }
    /** To override. */
    onChange(){}
    itemText(item){ return String(item); }

    get selectedIndex(){ return this.#selected < this.items.length ? this.#selected : -1; }
    set selectedIndex(index){
        this.#selected = this.#valid(index) ? index : -1;
        if(this.#selected !== -1) this.reveal(this.#selected);
    }
    get selectedItem(){
        const index = this.selectedIndex;
        return index === -1 ? null : this.items[index];
    }
    /** Chooses this row and brings it into view; onChange() is called if it was not already chosen. */
    select(index){
        if(!this.#valid(index)) return;
        const changed = index !== this.selectedIndex;
        this.selectedIndex = index;
        if(changed) this.notify('change');
    }
    #valid(index){ return Number.isInteger(index) && index >= 0 && index < this.items.length; }

    /** The height of a row, in pixels. */
    lineHeight(){ return this.rowHeight > 0 ? this.rowHeight : Math.round(this.theme.text.font.size * 1.5); }
    /** The room kept above and below the rows, in pixels: none for a list. */
    headerHeight(){ return 0; }
    footerHeight(){ return 0; }
    /** What is inside the borders, without the header and the footer. */
    #area(){
        const rect = this.rectangle.rectangleBackground();
        const header = this.headerHeight();
        rect.y += header;
        rect.height = Math.max(0, rect.height - header - this.footerHeight());
        return rect;
    }
    /** The number of visible rows, with the fraction of the last one. */
    visibleRows(){ return this.#area().height / this.lineHeight(); }
    /** The rectangle of the rows, in the window: the list without its bar. */
    rowsRectangle(){
        const rect = this.#area();
        if(this.#scrollBar.visible) rect.width -= BAR;
        return rect;
    }
    /** The row under the mouse, or -1. */
    rowAtMouse(){
        const rect = this.rowsRectangle();
        const position = this.mouse.position();
        const x = position.x + this.absolute.x - rect.x;
        const y = position.y + this.absolute.y - rect.y;
        if(x < 0 || x >= rect.width || y < 0 || y >= rect.height) return -1;
        const index = Math.floor(y / this.lineHeight() + this.#scrollBar.value);
        return this.#valid(index) ? index : -1;
    }
    /** Scrolls just enough for this row to be whole. */
    reveal(index){
        this.layout();
        const bar = this.#scrollBar;
        const last = index + 1 - this.visibleRows();
        if(bar.value > index) bar.value = index;
        else if(bar.value < last) bar.value = Math.min(last, index);
    }
    /** Sets the bar to the number of rows, the size and the theme of the list, which may have changed. */
    layout(){
        const bar = this.#scrollBar;
        const rect = this.#area();
        const rows = this.visibleRows();
        bar.max = Math.max(0, this.items.length - rows);
        bar.page = rows;
        bar.visible = bar.enabled = bar.max > 0;
        bar.drawing.theme = this.theme;
        if(bar.size.width !== BAR || bar.size.height !== rect.height) bar.resize.to(BAR, rect.height);
        const x = rect.x + rect.width - BAR;
        if(bar.absolute.x !== x || bar.absolute.y !== rect.y) bar.move.to(x, rect.y);
    }
    tick(){
        super.tick();
        this.layout();
    }
}

export class MouseList extends Mouse {
    #press = null; // where the left button was pressed, and on which row: { x, y, row }
    leftDown(){
        const mouse = this.control.desktop.mouse;
        this.#press = { x: mouse.x, y: mouse.y, row: this.control.rowAtMouse() };
    }
    /** The pressed row is carried once the mouse has moved enough (dragRows). */
    dragLeft(){
        const control = this.control;
        const desktop = control.desktop;
        const press = this.#press;
        if(press === null || !control.dragRows || press.row === -1 || !control.usable) return;
        if(Math.abs(desktop.mouse.x - press.x) + Math.abs(desktop.mouse.y - press.y) < desktop.DRAG_ACTIVATION) return;
        this.#press = null;
        if(press.row >= control.items.length) return;
        desktop.dragDropManager.carry(control, control.items[press.row], control.dragText(press.row));
    }
    click(){ this.control.select(this.control.rowAtMouse()); }
    /** At the end, the wheel is not taken: the page scrolls. */
    wheel(deltaX, deltaY){ return this.control.scrollBar.mouse.wheel(0, deltaY); }
}

export class KeyboardList extends Keyboard {
    /** The row this key leads to, or null if the list does not use it. */
    #target(keys){
        if(keys.ctrl || keys.alt || keys.meta) return null;
        const control = this.control;
        const index = control.selectedIndex;
        const last = control.items.length - 1;
        const page = Math.max(1, Math.floor(control.visibleRows()) - 1);
        switch(keys.key){
            case 'ArrowUp': return index === -1 ? last : Math.max(0, index - 1);
            case 'ArrowDown': return Math.min(last, index + 1);
            case 'PageUp': return Math.max(0, index - page);
            case 'PageDown': return Math.min(last, Math.max(0, index) + page);
            case 'Home': return 0;
            case 'End': return last;
            default: return null;
        }
    }
    accepts(keys){ return this.#target(keys) !== null; }
    keyDown(){
        const target = this.#target(this.control.desktop.modifiers);
        if(target !== null) this.control.select(target);
    }
}

export class DrawList extends DrawFlat {
    drawFace(){
        const { x, y } = this.control.absolute;
        const { width, height } = this.control.size;
        this.drawPanel(x, y, width, height, this.theme.control.field);
    }
    drawContent(){
        const control = this.control;
        // The items may have changed since tick().
        control.layout();
        const paint = this.paint;
        const theme = this.theme.control;
        const rect = control.rowsRectangle();
        const height = control.lineHeight();
        const scroll = control.scrollBar.value;
        const selected = control.selectedIndex;
        const hovered = control.usable && control.desktop.mousehover.control === control ? control.rowAtMouse() : -1;
        const end = Math.min(control.items.length, Math.ceil(scroll + rect.height / height));
        paint.clipRectangle(rect.x, rect.y, rect.width, rect.height, () => {
            for(let i = Math.floor(scroll); i < end; i++){
                const y = Math.round(rect.y + (i - scroll) * height);
                if(i === selected) paint.fillRectangle(rect.x, y, rect.width, height, theme.accent);
                else if(i === hovered) this.drawTint(rect.x, y, rect.width, height);
                this.drawRow(control.items[i], i, rect.x, y, rect.width, height, i === selected ? theme.accentText : this.theme.text.font.color);
            }
        });
    }
    /** What a row shows, over its background: here, the text of its item. color: the colour of the text. */
    drawRow(item, index, x, y, width, height, color){
        this.drawLabel(this.control.itemText(item), x + MARGIN, y, width - 2 * MARGIN, height, 'left', color);
    }
}

export class FactoryList extends Factory {
    static type = 'list';
    create(x, y, width, height = width, top = 2, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlList(); }
    createMouse(control){ return new MouseList(control); }
    createKeyboard(control){ return new KeyboardList(control); }
    createDraw(control){ return new DrawList(control); }
}
