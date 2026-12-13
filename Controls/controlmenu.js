import { Control } from '../control.js';
import { Draw } from '../draw.js';
import { Factory } from '../factory.js';
import { Form, DrawForm, FactoryForm } from '../form.js';
import { Mouse, Keyboard } from '../input.js';

const PADDING = 14;    // on each side of the text of a menu item
const SEPARATOR = 9;   // the height of a separator
const TITLE = 10;      // on each side of a title of the menu bar
const WIDTH_MIN = 120; // the smallest width of a menu

/**
 * ControlMenu: a menu that opens over everything, at a point of the page. It is a small window of its own: it can
 * go past the window that opens it. A press elsewhere, Escape, or the choice of an item close it.
 *   - items ([])   : [{ text, onClick, enabled, separator }]. onClick(item) is called when the item is chosen;
 *                    enabled: false fades it; separator: true draws a line instead.
 *   - show(x, y)   : opens it at this point, moved if needed to stay in the area given by the host. It takes the
 *                    focus, and gives it back when it closes.
 *   - close()      : closes it. onHide(): to override; called once it is closed.
 *   - index (-1)   : the highlighted item.
 * With the keyboard: Up, Down, Home, End, then Enter or Space; Escape closes.
 * Create it with new FactoryMenu(desktop).create(): it is created closed. For the menu of a right click:
 * control.mouse.rightUp = () => menu.show(control.desktop.mouse.x, control.desktop.mouse.y).
 */
export class ControlMenu extends Form {
    #previous = null; // the control that had the focus before the menu opened
    #mouseX = -1;
    #mouseY = -1;
    constructor(desktop){
        super(desktop);
        this.items = [];
        this.index = -1;
    }
    /** To override. */
    onHide(){}
    /** Called by Left (-1) and Right (1): a menu bar goes to the menu beside. */
    onSide(direction){}
    get shown(){ return this.desktop.popup === this; }

    rowHeight(){ return Math.round(this.theme.text.font.size * 1.75); }
    itemHeight(item){ return item.separator === true ? SEPARATOR : this.rowHeight(); }
    canChoose(item){ return item !== undefined && item.separator !== true && item.enabled !== false; }

    show(x, y){
        const desktop = this.desktop;
        const font = this.theme.text.font;
        const border = this.border;
        const texts = this.items.filter(item => item.separator !== true).map(item => this.paint.measureText(String(item.text), font).width);
        const width = Math.max(WIDTH_MIN, Math.ceil(Math.max(0, ...texts)) + 2 * PADDING) + border.left + border.right;
        const height = this.items.reduce((sum, item) => sum + this.itemHeight(item), 0) + border.top + border.bottom;
        // Kept in what the host shows, when it tells.
        const area = desktop.area();
        if(area !== null){
            x = Math.max(area.x, Math.min(x, area.x + area.width - width));
            y = Math.max(area.y, Math.min(y, area.y + area.height - height));
        }
        if(desktop.popup !== null && desktop.popup !== this) desktop.popup.close();
        if(!this.shown) this.#previous = desktop.focus;
        this.move.to(x, y);
        this.resize.to(width, height);
        this.open();
        this.toFront();
        desktop.popup = this;
        desktop.focus = this;
        this.index = -1;
        this.#mouseX = desktop.mouse.x;
        this.#mouseY = desktop.mouse.y;
    }
    onClosed(){
        const desktop = this.desktop;
        const previous = this.#previous;
        this.#previous = null;
        if(desktop.popup === this) desktop.popup = null;
        // The focus goes back where it was, if that control is still shown.
        if(desktop.focus === null && previous !== null && previous.form !== null && desktop.controls.includes(previous.form)) desktop.focus = previous;
        this.notify('hide');
    }
    /** The item under the mouse, or -1. */
    itemAtMouse(){
        const mouse = this.desktop.mouse;
        const x = mouse.x - this.inside.x, y = mouse.y - this.inside.y - this.border.top;
        if(x < 0 || x >= this.size.width || y < 0) return -1;
        let bottom = 0;
        for(let i = 0; i < this.items.length; i++){
            bottom += this.itemHeight(this.items[i]);
            if(y < bottom) return i;
        }
        return -1;
    }
    /** Chooses this item: the menu closes, then onClick is called. A separator or a disabled item: nothing. */
    choose(index){
        const item = this.items[index];
        if(!this.canChoose(item)) return;
        this.close();
        if(typeof item.onClick === 'function') item.onClick(item);
    }
    /** Highlights the next item that can be chosen, forwards (1) or backwards (-1), from this one; the end leads to the start. */
    step(direction, from = this.index){
        const count = this.items.length;
        for(let i = 1; i <= count; i++){
            const index = ((from + direction * i) % count + count) % count;
            if(this.canChoose(this.items[index])){ this.index = index; return; }
        }
    }
    tick(){
        super.tick();
        // The mouse highlights the item it moves over; still, it leaves the keyboard alone.
        const mouse = this.desktop.mouse;
        if(mouse.x === this.#mouseX && mouse.y === this.#mouseY) return;
        this.#mouseX = mouse.x;
        this.#mouseY = mouse.y;
        if(this.desktop.mousehover.control !== this) return;
        const index = this.itemAtMouse();
        this.index = this.canChoose(this.items[index]) ? index : -1;
    }
}

export class MouseMenu extends Mouse {
    click(){ this.control.choose(this.control.itemAtMouse()); }
}

export class KeyboardMenu extends Keyboard {
    /** While it is open, the menu takes the keys that move in it, choose and close. */
    accepts(keys){
        return !keys.ctrl && !keys.alt && !keys.meta
            && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'].includes(keys.key);
    }
    keyDown(){
        const control = this.control;
        const keys = control.desktop.modifiers;
        if(!this.accepts(keys)) return;
        switch(keys.key){
            case 'ArrowUp': control.step(-1, control.index === -1 ? 0 : control.index); break;
            case 'ArrowDown': control.step(1); break;
            case 'Home': control.step(1, -1); break;
            case 'End': control.step(-1, 0); break;
            case 'ArrowLeft': control.onSide(-1); break;
            case 'ArrowRight': control.onSide(1); break;
            case 'Enter': case ' ': control.choose(control.index); break;
            default: control.close();
        }
    }
}

export class DrawMenu extends DrawForm {
    draw(){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.control;
        const border = control.border;
        const { width, height } = control.size;
        this.drawPanel(0, 0, width, height, theme.field);
        const inner = width - border.left - border.right;
        let y = border.top;
        control.items.forEach((item, i) => {
            const rowHeight = control.itemHeight(item);
            if(item.separator === true){
                paint.fillRectangle(border.left + 6, y + Math.floor(rowHeight / 2), inner - 12, 1, theme.rectangle.color);
            } else {
                const highlighted = i === control.index;
                if(highlighted) paint.fillRectangle(border.left, y, inner, rowHeight, theme.accent);
                const label = () => this.drawLabel(item.text, border.left + PADDING, y, inner - 2 * PADDING, rowHeight, 'left', highlighted ? theme.accentText : undefined);
                if(item.enabled === false) paint.withAlpha(theme.disabled.alpha, label);
                else label();
            }
            y += rowHeight;
        });
    }
}

export class FactoryMenu extends FactoryForm {
    /** The menu is created closed, with a line for border; show(x, y) places and sizes it. */
    create(){
        const control = super.create(0, 0, WIDTH_MIN, 10, 1);
        control.close();
        return control;
    }
    createControl(){ return new ControlMenu(this.desktop); }
    createMouse(control){ return new MouseMenu(control); }
    createKeyboard(control){ return new KeyboardMenu(control); }
    createDraw(control){ return new DrawMenu(control); }
}

/**
 * ControlMenuBar: a bar of titles, each of which opens a menu below it.
 *   - menus ([])  : [{ text, items }]; items: those of a menu (ControlMenu).
 *   - open(index), close(), openIndex (read-only, -1 if none).
 * A press on a title opens its menu; while one is open, the mouse over another title opens that one, and Left
 * and Right go to the menu beside. The bar does not take the focus: it goes back where it was when the menu closes.
 * Dock it at the top of its window: bar.dock = 'top'.
 */
export class ControlMenuBar extends Control {
    #menu = null;
    #open = -1;
    constructor(){
        super();
        this.canFocus = false;
        this.menus = [];
    }
    /** The menu the bar opens, created the first time it is needed. To override for another kind of menu. */
    createMenu(){ return new FactoryMenu(this.desktop).create(); }
    get menu(){ return this.#menu; }
    get openIndex(){ return this.#menu !== null && this.#menu.shown ? this.#open : -1; }
    /** A press on the bar keeps the focus where it is; its window still comes in front. */
    focus(){
        const form = this.form;
        if(form !== null && form.raise) form.toFront();
    }
    /** The place of each title in the bar: [{ x, width }], x from the left of the bar. */
    titles(){
        const font = this.theme.text.font;
        const paint = this.paint;
        let x = this.border.left;
        return this.menus.map(menu => {
            const width = (paint === null ? 0 : Math.ceil(paint.measureText(String(menu.text), font).width)) + 2 * TITLE;
            const title = { x, width };
            x += width;
            return title;
        });
    }
    /** The title under the mouse, or -1. */
    titleAtMouse(){
        const position = this.mouse.position();
        if(position.y < 0 || position.y >= this.size.height) return -1;
        return this.titles().findIndex(title => position.x >= title.x && position.x < title.x + title.width);
    }
    open(index){
        const entry = this.menus[index];
        const form = this.form;
        if(entry === undefined || form === null) return;
        if(this.#menu === null) this.#menu = this.createMenu();
        const menu = this.#menu;
        menu.drawing.theme = this.theme;
        menu.items = entry.items ?? [];
        menu.onSide = direction => {
            const count = this.menus.length;
            this.open(((this.#open + direction) % count + count) % count);
            this.#menu.step(1, -1);
        };
        this.#open = index;
        menu.show(form.inside.x + this.absolute.x + this.titles()[index].x, form.inside.y + this.absolute.y + this.size.height);
    }
    close(){
        if(this.#menu !== null) this.#menu.close();
    }
    /** Its menu is destroyed with it. */
    dispose(){
        if(this.#menu !== null) this.#menu.dispose();
        this.#menu = null;
        super.dispose();
    }
    tick(){
        super.tick();
        // While a menu is open, the mouse over another title opens that one.
        if(this.openIndex === -1 || this.desktop.mousehover.control !== this) return;
        const index = this.titleAtMouse();
        if(index !== -1 && index !== this.#open) this.open(index);
    }
}

export class MouseMenuBar extends Mouse {
    leftDown(){
        const index = this.control.titleAtMouse();
        if(index !== -1) this.control.open(index);
    }
}

export class DrawMenuBar extends Draw {
    draw(){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.control;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        paint.fillRectangle(x, y, width, height, theme.color);
        const hovered = control.usable && control.desktop.mousehover.control === control ? control.titleAtMouse() : -1;
        const open = control.openIndex;
        control.titles().forEach((title, i) => {
            if(i === open || i === hovered) this.drawTint(x + title.x, y, title.width, height, i === open);
            this.drawLabel(control.menus[i].text, x + title.x, y, title.width, height, 'center');
        });
        paint.fillRectangle(x, y + height - 1, width, 1, theme.rectangle.color);
        this.drawInside();
    }
}

export class FactoryMenuBar extends Factory {
    /** 28 pixels high by default; docked at the top, its width is given by its parent. */
    create(x = 0, y = 0, width = 100, height = 28, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlMenuBar(); }
    createMouse(control){ return new MouseMenuBar(control); }
    createDraw(control){ return new DrawMenuBar(control); }
}
