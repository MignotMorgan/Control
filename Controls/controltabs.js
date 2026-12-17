import { Control } from '../control.js';
import { Draw } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse, Keyboard } from '../input.js';

const PADDING = 14; // on each side of the title of a tab

/**
 * ControlTabs: tabs. A bar of titles at the top and, below it, the page of the chosen tab.
 *   - addPage(title, control) : adds a tab; control is its page, an ordinary control that then fills the room
 *                               below the bar. Returns the page: { title, control }. The first one is chosen.
 *   - removePage(index)       : removes the tab and gives its control back, out of the tabs; it is not destroyed.
 *   - pages (read-only)       : the pages, in order. Changing a title is enough: page.title = "…".
 *   - selectedIndex (-1)      : the chosen tab. Writing it does not call onChange().
 *   - selectedPage (read-only): its page, or null.
 *   - select(index)           : chooses it as the user would.
 *   - onChange()              : to override; called when the user chooses another tab.
 * The bar is the top border of the control: its height is given at creation (30 by default).
 * With the mouse: a press on a title. With the keyboard, when the bar has the focus: Left, Right, Home and End.
 * While the tabs are designed in an editor, a press on a title shows its page without calling onChange().
 * Only the chosen page is shown and can be used: the tabs set the visible, enabled and dock of their pages.
 * Too many tabs for the width: they share it, and their titles are cut.
 */
export class ControlTabs extends Control {
    #pages = [];
    #selected = -1;
    constructor(){
        super();
        this.tabStop = true;
        this.valueKey = 'selectedIndex';
    }
    /** To override. */
    onChange(){}
    /** The pages are written with their titles, in their order: [{ title, control }]; they are its only children. */
    writeState(){
        return { ...super.writeState(), pages: this.#pages.map(page => ({ title: page.title, control: page.control.write() })), selectedIndex: this.selectedIndex };
    }
    writeChildren(){ return []; }
    readState(state, create){
        const { pages, ...rest } = state;
        if(pages !== undefined){
            if(!Array.isArray(pages)) throw new TypeError('ControlTabs.readState: "pages" must be an array');
            while(this.#pages.length > 0) this.removePage(0).dispose();
            for(const page of pages) this.addPage(String(page.title ?? ""), create(page.control));
        }
        super.readState(rest, create);
    }
    get pages(){ return this.#pages.slice(); }
    get selectedIndex(){ return this.#selected < this.#pages.length ? this.#selected : -1; }
    set selectedIndex(index){
        if(!this.#valid(index)) index = -1;
        if(index === this.#selected) return;
        // A control of the page that goes away no longer has the focus: the bar takes it.
        const desktop = this.desktop;
        const before = this.selectedPage;
        if(desktop !== null && before !== null && this.#holds(before.control, desktop.focus)) desktop.focus = this;
        this.#selected = index;
        this.layout();
    }
    get selectedPage(){
        const index = this.selectedIndex;
        return index === -1 ? null : this.#pages[index];
    }
    select(index){
        if(!this.#valid(index) || index === this.selectedIndex) return;
        this.selectedIndex = index;
        this.notify('change');
    }
    #valid(index){ return Number.isInteger(index) && index >= 0 && index < this.#pages.length; }
    #holds(ancestor, control){
        for(let current = control ?? null; current !== null; current = current.parent)
            if(current === ancestor) return true;
        return false;
    }

    addPage(title, control){
        const page = { title, control };
        this.#pages.push(page);
        this.add(control);
        if(this.#selected === -1) this.#selected = 0;
        this.layout();
        return page;
    }
    removePage(index){
        if(!this.#valid(index)) return null;
        const chosen = this.selectedPage;
        const [page] = this.#pages.splice(index, 1);
        // The chosen page stays chosen; if it is the one removed, the next one is, or the last.
        if(page === chosen) this.#selected = Math.min(index, this.#pages.length - 1);
        else this.#selected = this.#pages.indexOf(chosen);
        const desktop = this.desktop;
        if(desktop !== null && this.#holds(page.control, desktop.focus)) desktop.focus = this;
        this.remove(page.control);
        Object.assign(page.control, { visible: true, enabled: true, dock: 'none' });
        this.layout();
        return page.control;
    }
    /** Shows the chosen page alone, filling the room below the bar. A hidden page keeps its size. */
    layout(){
        // A page removed or destroyed from outside is no longer a tab.
        if(this.#pages.some(page => page.control.parent !== this)){
            const chosen = this.selectedPage;
            this.#pages = this.#pages.filter(page => page.control.parent === this);
            this.#selected = this.#pages.includes(chosen) ? this.#pages.indexOf(chosen) : Math.min(this.#selected, this.#pages.length - 1);
        }
        const selected = this.selectedIndex;
        this.#pages.forEach((page, i) => {
            const control = page.control;
            const shown = i === selected;
            if(control.visible !== shown) control.visible = shown;
            if(control.enabled !== shown) control.enabled = shown;
            const dock = shown ? 'fill' : 'none';
            if(control.dock !== dock) control.dock = dock;
        });
    }
    tick(){
        super.tick();
        this.layout();
    }

    /** The place of each title in the bar: [{ x, width }], x from the left of the control. */
    titles(){
        const font = this.theme.text.font;
        const paint = this.paint;
        const widths = this.#pages.map(page => (paint === null ? 0 : Math.ceil(paint.measureText(String(page.title), font).width)) + 2 * PADDING);
        const total = widths.reduce((sum, width) => sum + width, 0);
        const room = Math.max(0, this.size.width);
        const ratio = total > room && total > 0 ? room / total : 1;
        let x = 0;
        return widths.map(width => {
            const title = { x: Math.floor(x), width: Math.floor(width * ratio) };
            x += width * ratio;
            return title;
        });
    }
    /** The tab under the mouse, or -1. */
    tabAtMouse(){
        const position = this.mouse.position();
        if(position.y < 0 || position.y >= this.border.top) return -1;
        return this.titles().findIndex(title => position.x >= title.x && position.x < title.x + title.width);
    }
}

export class MouseTabs extends Mouse {
    leftDown(){
        const index = this.control.tabAtMouse();
        if(index !== -1) this.control.select(index);
    }
    /** Their bar chooses a page: a rectangle is drawn on the page itself (Mouse.selectsInside). */
    selectsInside(){ return false; }
    /** While the tabs are designed, a press on a title shows its page, to fill it: onChange() is not called. */
    designDown(){
        const index = this.control.tabAtMouse();
        if(index !== -1) this.control.selectedIndex = index;
    }
}

export class KeyboardTabs extends Keyboard {
    /** The tab this key leads to, or null if the tabs do not use it. */
    #target(keys){
        if(keys.ctrl || keys.alt || keys.meta) return null;
        const control = this.control;
        const index = control.selectedIndex;
        const last = control.pages.length - 1;
        if(last < 0) return null;
        switch(keys.key){
            case 'ArrowLeft': return Math.max(0, index - 1);
            case 'ArrowRight': return Math.min(last, index + 1);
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

export class DrawTabs extends Draw {
    draw(){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.control;
        const border = control.border;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        const line = theme.rectangle.color;
        const bar = border.top;
        // The page area, with a line around it; the bar above it.
        paint.fillRectangle(x, y + bar, width, height - bar, theme.field);
        paint.fillRectangle(x, y + bar - 1, width, 1, line);
        paint.fillRectangle(x, y + bar, border.left, height - bar, line);
        paint.fillRectangle(x + width - border.right, y + bar, border.right, height - bar, line);
        paint.fillRectangle(x, y + height - border.bottom, width, border.bottom, line);

        const selected = control.selectedIndex;
        const usable = control.usable;
        const hovered = usable && control.desktop.mousehover.control === control ? control.tabAtMouse() : -1;
        const pages = control.pages;
        const titles = () => control.titles().forEach((title, i) => {
            const left = x + title.x;
            if(i === selected){
                // The chosen tab is joined to its page: same colour, no line below it.
                paint.fillRectangle(left, y, title.width, bar, theme.field);
                paint.fillRectangle(left, y, title.width, 1, line);
                paint.fillRectangle(left, y, 1, bar, line);
                paint.fillRectangle(left + title.width - 1, y, 1, bar, line);
                paint.fillRectangle(left, y, title.width, 2, theme.accent);
            } else {
                paint.fillRectangle(left, y, title.width, bar - 1, theme.color);
                if(i === hovered) this.drawTint(left, y, title.width, bar - 1);
            }
            this.drawLabel(pages[i].title, left + 4, y, title.width - 8, bar, 'center');
        });
        if(usable) titles();
        else paint.withAlpha(theme.disabled.alpha, titles);
        // The focus: around the chosen tab.
        if(usable && control.desktop.focus === control && selected !== -1){
            const title = control.titles()[selected];
            const { color, lineWidth } = theme.focus;
            if(lineWidth > 0) paint.strokeRectangle(x + title.x + lineWidth / 2 + 2, y + lineWidth / 2 + 4, title.width - lineWidth - 4, bar - lineWidth - 7, color, lineWidth);
        }
        this.drawInside();
    }
}

export class FactoryTabs extends Factory {
    static type = 'tabs';
    /** top: the height of the bar of tabs. The other borders are lines. */
    create(x, y, width, height = width, top = 30, right = 1, bottom = right, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlTabs(); }
    createMouse(control){ return new MouseTabs(control); }
    createKeyboard(control){ return new KeyboardTabs(control); }
    createDraw(control){ return new DrawTabs(control); }
}
