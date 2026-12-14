import { ControlList, MouseList, DrawList, FactoryList, BAR, MARGIN } from './controllist.js';
import { FactoryScrollBar } from './controlscrollbar.js';

const COLUMN_MIN = 24;  // the smallest width of a column, in pixels
const COLUMN_WIDTH = 100;
const BORDER_GRIP = 4;  // how close to the edge of a column header the mouse grabs it

/** Is this row an ordinary object of texts, numbers and booleans? The table can then write it. */
const isRecord = item => item !== null && typeof item === 'object' && Object.getPrototypeOf(item) === Object.prototype
    && Object.values(item).every(value => value === null || ['string', 'number', 'boolean'].includes(typeof value));

/**
 * ControlTable: a list with columns and a row of headers. It is a list (ControlList): items, choice, scrolling,
 * keys and events are those of the list.
 *   - columns ([])     : [{ title, width, key, text, align }]. The text of a cell is column.text(item) if it is given,
 *                        otherwise item[column.key]. width: 100 by default; align: 'left', 'center' or 'right'.
 *   - onSort(column)   : to override; called when the user clicks a header. The table does not sort the items itself:
 *                        it does not know what they are. Sort them there, with sortDescending.
 *   - sortColumn (null), sortDescending (false): the column whose header shows the sort sign, set before onSort().
 *                        A column with sortable: false is not sorted.
 *   - horizontalBar (read-only): the bar shown when the columns are wider than the table; its unit is the pixel.
 * With the mouse: drag the right edge of a header to resize its column.
 */
export class ControlTable extends ControlList {
    #bar = null;
    #resizing = null; // the column being resized: { column, start, width }
    #resized = false; // the last press resized a column: its release is not a click on the header
    constructor(){
        super();
        this.columns = [];
        this.sortColumn = null;
        this.sortDescending = false;
    }
    initialize(){
        super.initialize();
        const bar = new FactoryScrollBar().create(0, 0, BAR);
        bar.horizontal = true;
        bar.step = 20;
        bar.canFocus = false;
        bar.owned = true;
        this.add(bar);
        this.#bar = bar;
    }
    /**
     * The columns are written without their functions (text): the program gives those again. The sorted column is
     * written by its place in the columns. The rows are written, with the chosen one, when each is an ordinary
     * object of texts, numbers and booleans ({ name: "Sword", price: 12 }); otherwise they are the data of the
     * program, which gives them again after reading: see ControlList.
     */
    writeState(){
        const columns = this.columns.map(column => Object.fromEntries(Object.entries(column).filter(([, value]) => typeof value !== 'function')));
        const sorted = this.columns.indexOf(this.sortColumn);
        const state = super.writeState();
        if(state.items === undefined && Array.isArray(this.items) && this.items.every(isRecord)){
            state.items = this.items.map(item => ({ ...item }));
            state.selectedIndex = this.selectedIndex;
        }
        return { ...state, columns, sortIndex: sorted, sortDescending: this.sortDescending };
    }
    readState(state, create){
        const { sortIndex, columns, ...rest } = state;
        // The columns first: the chosen row and the sorted column are read against them.
        if(columns !== undefined){
            if(!Array.isArray(columns)) throw new TypeError('ControlTable.readState: "columns" must be an array');
            this.columns = columns.map(column => ({ ...column }));
        }
        super.readState(rest, create);
        if(sortIndex !== undefined) this.sortColumn = this.columns[sortIndex] ?? null;
    }
    get sortIndex(){ return this.columns.indexOf(this.sortColumn); }
    get horizontalBar(){ return this.#bar; }
    /** To override. */
    onSort(column){}
    /** The label of a dragged row: its first cell. */
    dragText(index){ return this.columns.length === 0 ? "" : String(this.cellText(this.items[index], this.columns[0])); }
    cellText(item, column){
        const value = typeof column.text === 'function' ? column.text(item) : item[column.key];
        return value == null ? '' : String(value);
    }
    columnWidth(column){ return Number.isFinite(column.width) ? Math.max(COLUMN_MIN, column.width) : COLUMN_WIDTH; }
    headerHeight(){ return Math.round(this.theme.text.font.size * 1.75); }
    footerHeight(){ return this.#bar !== null && this.#bar.visible ? BAR : 0; }

    /** The click on a header: the sort sign goes to this column, or turns over, then onSort() is called. */
    sort(column){
        if(column.sortable === false) return;
        this.sortDescending = this.sortColumn === column ? !this.sortDescending : false;
        this.sortColumn = column;
        this.notify('sort', column);
    }
    /** The two bars depend on each other: one takes room from the other. */
    layout(){
        super.layout();
        const bar = this.#bar;
        const shown = bar.visible;
        this.#measure();
        if(bar.visible !== shown){
            super.layout();
            this.#measure();
        }
        const inner = this.rectangle.rectangleBackground();
        const width = this.rowsRectangle().width;
        bar.drawing.theme = this.theme;
        if(bar.size.width !== width || bar.size.height !== BAR) bar.resize.to(width, BAR);
        const y = inner.y + inner.height - BAR;
        if(bar.absolute.x !== inner.x || bar.absolute.y !== y) bar.move.to(inner.x, y);
    }
    #measure(){
        const bar = this.#bar;
        const width = this.rowsRectangle().width;
        const total = this.columns.reduce((sum, column) => sum + this.columnWidth(column), 0);
        bar.max = Math.max(0, total - width);
        bar.page = width;
        bar.visible = bar.enabled = bar.max > 0;
    }

    /** The mouse in the table, from the corner of its inside: { x, y }; x counts the scrolling. */
    #mouse(){
        const inner = this.rectangle.rectangleBackground();
        const position = this.mouse.position();
        return { x: position.x + this.absolute.x - inner.x, y: position.y + this.absolute.y - inner.y, width: inner.width };
    }
    /** Is the mouse on the row of headers? */
    headerAtMouse(){
        const mouse = this.#mouse();
        return mouse.x >= 0 && mouse.x < mouse.width && mouse.y >= 0 && mouse.y < this.headerHeight();
    }
    /** The column under the mouse, or null. */
    columnAtMouse(){
        let x = this.#mouse().x + this.#bar.value;
        if(x < 0) return null;
        for(const column of this.columns){
            x -= this.columnWidth(column);
            if(x < 0) return column;
        }
        return null;
    }
    /** The column whose right edge is under the mouse, in the row of headers, or null. */
    edgeAtMouse(){
        if(!this.headerAtMouse()) return null;
        const x = this.#mouse().x + this.#bar.value;
        let edge = 0;
        for(const column of this.columns){
            edge += this.columnWidth(column);
            if(Math.abs(x - edge) <= BORDER_GRIP) return column;
        }
        return null;
    }
    /** The cursor of the mouse: the double arrow on the edge of a header. */
    mouseCursor(){ return this.#resizing !== null || this.edgeAtMouse() !== null ? 'ew-resize' : 'default'; }

    /** The press: on the edge of a header, the column is grabbed. */
    mouseDown(){
        const column = this.edgeAtMouse();
        this.#resized = column !== null;
        if(column !== null) this.#resizing = { column, start: this.desktop.mouse.x, width: this.columnWidth(column) };
    }
    /** The grabbed column follows the mouse for as long as the press lasts. Called on every move and on every frame. */
    mouseDrag(){
        const resizing = this.#resizing;
        if(resizing === null) return;
        if(!this.usable || this.desktop === null || this.desktop.mouse.leftControl !== this){ this.#resizing = null; return; }
        resizing.column.width = Math.max(COLUMN_MIN, resizing.width + this.desktop.mouse.x - resizing.start);
    }
    /** The click: on a header, it sorts; on a row, it chooses it. The end of a column resize is not a click. */
    mouseClick(){
        const resized = this.#resized;
        this.#resized = false;
        if(resized) return;
        if(!this.headerAtMouse()){ this.select(this.rowAtMouse()); return; }
        const column = this.columnAtMouse();
        if(column !== null) this.sort(column);
    }
    tick(){
        super.tick();
        this.mouseDrag();
    }
}

export class MouseTable extends MouseList {
    leftDown(){ super.leftDown(); this.control.mouseDown(); }
    leftUp(){ this.control.mouseDrag(); }
    leftUpOutside(){ this.control.mouseDrag(); }
    hover(){
        super.hover();
        this.control.mouseDrag();
    }
    click(){ this.control.mouseClick(); }
    /** A sideways wheel scrolls the columns. */
    wheel(deltaX, deltaY){
        if(deltaX !== 0 && Math.abs(deltaX) > Math.abs(deltaY)) return this.control.horizontalBar.mouse.wheel(deltaX, 0);
        return super.wheel(deltaX, deltaY);
    }
}

export class DrawTable extends DrawList {
    drawContent(){
        super.drawContent();
        this.drawHeader();
    }
    drawRow(item, index, x, y, width, height, color){
        const control = this.control;
        let left = x - control.horizontalBar.value;
        for(const column of control.columns){
            const columnWidth = control.columnWidth(column);
            // Only the columns in view are written.
            if(left + columnWidth > x && left < x + width)
                this.drawLabel(control.cellText(item, column), left + MARGIN, y, columnWidth - 2 * MARGIN, height, column.align ?? 'left', color);
            left += columnWidth;
        }
    }
    drawHeader(){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.control;
        const inner = control.rectangle.rectangleBackground();
        const height = control.headerHeight();
        const color = this.theme.text.font.color;
        const hovered = control.usable && control.desktop.mousehover.control === control && control.headerAtMouse() ? control.columnAtMouse() : null;
        paint.clipRectangle(inner.x, inner.y, inner.width, height, () => {
            paint.fillRectangle(inner.x, inner.y, inner.width, height, theme.color);
            let left = inner.x - control.horizontalBar.value;
            for(const column of control.columns){
                const width = control.columnWidth(column);
                if(left + width > inner.x && left < inner.x + inner.width){
                    if(column === hovered && column.sortable !== false) this.drawTint(left, inner.y, width, height);
                    const sorted = column === control.sortColumn;
                    this.drawLabel(column.title ?? '', left + MARGIN, inner.y, width - 2 * MARGIN - (sorted ? 12 : 0), height, column.align ?? 'left', color);
                    if(sorted){
                        // The sort sign: a small arrow, up for ascending.
                        const cx = left + width - MARGIN - 5, cy = inner.y + Math.round(height / 2);
                        const tip = control.sortDescending ? 2 : -2;
                        paint.drawLine(cx - 4, cy - tip, cx, cy + tip, color, 1);
                        paint.drawLine(cx, cy + tip, cx + 4, cy - tip, color, 1);
                    }
                    paint.fillRectangle(left + width - 1, inner.y, 1, height, theme.rectangle.color);
                }
                left += width;
            }
            paint.fillRectangle(inner.x, inner.y + height - 1, inner.width, 1, theme.rectangle.color);
        });
    }
}

export class FactoryTable extends FactoryList {
    static type = 'table';
    createControl(){ return new ControlTable(); }
    createMouse(control){ return new MouseTable(control); }
    createDraw(control){ return new DrawTable(control); }
}
