import { Control } from '../control.js';
import { Draw } from '../draw.js';
import { Factory } from '../factory.js';
import { DrawForm, FactoryForm } from '../form.js';
import { ControlPopup } from './controlpopup.js';
import { Mouse, Keyboard } from '../input.js';
import { Actions } from '../actions.js';

const PADDING = 14;    // on each side of the text of a menu item
const SEPARATOR = 9;   // the height of a separator
const TITLE = 10;      // on each side of a title of the menu bar
const WIDTH_MIN = 120; // the smallest width of a menu
const GAP = 24;        // between the text of an item and its shortcut
const ARROW = 14;      // the room of the arrow of a sub-menu
const OVERLAP = 2;     // how far a sub-menu covers the menu it opens from

const ALIASES = { del: 'delete', esc: 'escape', ins: 'insert', space: ' ', spacebar: ' ', plus: '+', control: 'ctrl', cmd: 'meta', command: 'meta', option: 'alt' };
/**
 * Is this key the shortcut written in a menu? shortcut: "Ctrl+S", "Ctrl+Shift+N", "F2", "Del"…, whatever the case;
 * keys: { key, shift, ctrl, alt, meta }.
 */
export function matchesShortcut(shortcut, keys){
    if(typeof shortcut !== 'string' || shortcut === '' || typeof keys.key !== 'string') return false;
    // "Ctrl++" is Ctrl with the plus key.
    const parts = shortcut.replace(/\+\+$/, '+plus').split('+').map(part => part.trim().toLowerCase()).map(part => ALIASES[part] ?? part);
    const key = parts.pop();
    for(const modifier of ['ctrl', 'shift', 'alt', 'meta'])
        if(parts.includes(modifier) !== (keys[modifier] === true)) return false;
    return key === keys.key.toLowerCase();
}
/**
 * The item of these menu items, or of their sub-menus, whose shortcut is this key and which can be chosen; or null.
 */
export function findShortcut(items, keys){
    for(const item of items ?? []){
        if(item.separator === true || item.enabled === false) continue;
        if(Array.isArray(item.items)){
            const found = findShortcut(item.items, keys);
            if(found !== null) return found;
        }
        else if(matchesShortcut(item.shortcut, keys)) return item;
    }
    return null;
}

/**
 * What choosing a menu item does: its onClick is called, then the action it names (actions.js), with the control
 * the menu was opened for, the value the item gives (item.value, undefined if none) and the item.
 */
export function runItem(item, control){
    if(typeof item.onClick === 'function') item.onClick(item);
    if(typeof item.action === 'string' && item.action !== '') Actions.run(item.action, control, typeof item.value === 'string' && item.value !== '' ? item.value : undefined, item);
}

/**
 * ControlMenu: a menu that opens over everything, at a point of the page. It is a small window of its own: it can
 * go past the window that opens it. A press elsewhere, Escape, or the choice of an item close it.
 *   - items ([])   : [{ text, onClick, action, value, enabled, separator, shortcut, items }]. onClick(item) is
 *                    called when the item is chosen; enabled: false fades it; separator: true draws a line instead.
 *                    action ("save"): the name of an action (actions.js), called after onClick with owner,
 *                    value (a text the item gives it: "options"; undefined if none) and the item. A function is
 *                    not written in JSON; a name and a text are.
 *                    shortcut ("Ctrl+S"): written on the right of the item. The menu only shows it: a menu bar
 *                    makes the shortcuts of its menus work; elsewhere, see findShortcut().
 *                    items: the item opens a sub-menu with them, beside it, instead of being chosen.
 *   - show(x, y)   : opens it at this point, moved if needed to stay in the area given by the host. It takes the
 *                    focus, and gives it back when it closes.
 *   - close()      : closes it. onHide(): to override; called once it is closed.
 *   - index (-1)   : the highlighted item.
 *   - owner (null) : the control the menu is opened for: the menu bar, or the control of a right click. The
 *                    actions of its items are called with it; with the menu itself when there is none.
 * With the keyboard: Up, Down, Home, End, then Enter or Space; Escape closes. Right opens the sub-menu of the item,
 * Left or Escape closes it. With the mouse, a sub-menu opens when the mouse comes over its item, or on a click.
 * Create it with new FactoryMenu(desktop).create(): it is created closed. For the menu of a right click:
 * control.contextMenu = menu, on a desktop in use (desktop.editing = false).
 */
export class ControlMenu extends ControlPopup {
    #mouseX = -1;
    #mouseY = -1;
    #sub = null;      // the sub-menu, created the first time one opens
    #subIndex = -1;   // the item whose sub-menu is open
    constructor(desktop){
        super(desktop);
        this.items = [];
        this.index = -1;
        this.owner = null;
    }
    /** The sub-menu this menu opens, created the first time it is needed. To override for another kind of menu. */
    createSubMenu(){ return new FactoryMenu(this.desktop).create(); }
    get subMenu(){ return this.#sub; }
    /** The item whose sub-menu is open, or -1. */
    get subIndex(){ return this.#sub !== null && this.#sub.shown ? this.#subIndex : -1; }
    hasSubMenu(item){ return item !== undefined && Array.isArray(item.items); }
    /** The size the menu takes for its items: { width, height }. */
    measure(){
        const font = this.theme.text.font;
        const border = this.border;
        const measure = text => text === undefined || text === null || text === '' ? 0 : Math.ceil(this.paint.measureText(String(text), font).width);
        const items = this.items.filter(item => item.separator !== true);
        const text = Math.max(0, ...items.map(item => measure(item.text)));
        const shortcut = Math.max(0, ...items.map(item => measure(item.shortcut)));
        const arrow = items.some(item => this.hasSubMenu(item)) ? ARROW : 0;
        return {
            width: Math.max(WIDTH_MIN, text + (shortcut > 0 ? GAP + shortcut : 0) + arrow + 2 * PADDING) + border.left + border.right,
            height: this.items.reduce((sum, item) => sum + this.itemHeight(item), 0) + border.top + border.bottom
        };
    }
    /** Opens the sub-menu of this item beside it: on its right, or on its left when the area of the host has no room. */
    openSubMenu(index){
        const item = this.items[index];
        if(!this.shown || !this.canChoose(item) || !this.hasSubMenu(item)) return;
        if(this.subIndex === index) return;
        if(this.#sub === null){
            this.#sub = this.createSubMenu();
            // Its own sub-menus are created the same way.
            if(Object.hasOwn(this, 'createSubMenu')) this.#sub.createSubMenu = this.createSubMenu;
        }
        const sub = this.#sub;
        sub.drawing.theme = this.theme;
        sub.items = item.items;
        sub.parentPopup = this;
        let top = this.inside.y;
        for(let i = 0; i < index; i++) top += this.itemHeight(this.items[i]);
        let x = this.inside.x + this.size.width - OVERLAP;
        const area = this.desktop.area();
        const width = sub.measure().width;
        if(area !== null && x + width > area.x + area.width && this.inside.x - width + OVERLAP >= area.x) x = this.inside.x - width + OVERLAP;
        this.#subIndex = index;
        this.index = index;
        sub.show(x, top);
    }
    closeSubMenu(){
        if(this.#sub !== null && this.#sub.shown) this.#sub.close();
    }
    /** Its sub-menu is destroyed with it. */
    dispose(){
        if(this.#sub !== null) this.#sub.dispose();
        this.#sub = null;
        super.dispose();
    }
    /** Called by Left (-1) and Right (1): a menu bar goes to the menu beside. */
    onSide(direction){}

    rowHeight(){ return Math.round(this.theme.text.font.size * 1.75); }
    itemHeight(item){ return item.separator === true ? SEPARATOR : this.rowHeight(); }
    canChoose(item){ return item !== undefined && item.separator !== true && item.enabled !== false; }

    show(x, y){
        const desktop = this.desktop;
        this.closeSubMenu();
        const { width, height } = this.measure();
        super.show(x, y, width, height);
        desktop.focus = this;
        this.index = -1;
        this.#mouseX = desktop.mouse.x;
        this.#mouseY = desktop.mouse.y;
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
    /**
     * Chooses this item: the menus close, then onClick and the action it names are called (runItem). A separator
     * or a disabled item: nothing.
     * An item with a sub-menu opens it instead.
     */
    choose(index){
        const item = this.items[index];
        if(!this.canChoose(item)) return;
        if(this.hasSubMenu(item)){ this.openSubMenu(index); return; }
        const root = this.root;
        root.close();
        runItem(item, root.owner ?? root);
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
        // The mouse over an item opens its sub-menu, and closes the one of another item.
        if(this.index !== -1 && this.hasSubMenu(this.items[this.index])) this.openSubMenu(this.index);
        else if(this.subIndex !== -1){
            this.closeSubMenu();
            this.desktop.focus = this;
        }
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
            case 'ArrowLeft':
                // In a sub-menu, Left goes back to the menu it opened from.
                if(control.parentPopup instanceof ControlMenu && control.parentPopup.shown) control.close();
                else control.onSide(-1);
                break;
            case 'ArrowRight':
                if(control.canChoose(control.items[control.index]) && control.hasSubMenu(control.items[control.index])){
                    control.openSubMenu(control.index);
                    if(control.subIndex !== -1) control.subMenu.step(1, -1);
                }
                else control.root.onSide(1);
                break;
            case 'Enter': case ' ':
                control.choose(control.index);
                // Opened with the keyboard, a sub-menu has its first item highlighted.
                if(control.subIndex !== -1 && control.subIndex === control.index && control.subMenu.index === -1) control.subMenu.step(1, -1);
                break;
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
                // The item whose sub-menu is open stays highlighted while the mouse is in the sub-menu.
                const highlighted = i === control.index || i === control.subIndex;
                if(highlighted) paint.fillRectangle(border.left, y, inner, rowHeight, theme.accent);
                const color = highlighted ? theme.accentText : undefined;
                const sub = control.hasSubMenu(item);
                const label = () => {
                    this.drawLabel(item.text, border.left + PADDING, y, inner - 2 * PADDING, rowHeight, 'left', color);
                    if(sub){
                        // The arrow of a sub-menu.
                        const ax = border.left + inner - PADDING, ay = y + Math.floor(rowHeight / 2);
                        const line = color ?? this.theme.text.font.color;
                        paint.drawLine(ax - 4, ay - 4, ax, ay, line, 1);
                        paint.drawLine(ax, ay, ax - 4, ay + 4, line, 1);
                    }
                    else if(typeof item.shortcut === 'string' && item.shortcut !== '')
                        this.drawLabel(item.shortcut, border.left + PADDING, y, inner - 2 * PADDING, rowHeight, 'right', color);
                };
                if(item.enabled === false) paint.withAlpha(theme.disabled.alpha, label);
                else label();
            }
            y += rowHeight;
        });
    }
}

export class FactoryMenu extends FactoryForm {
    static type = null;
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
 *   - menus ([])  : [{ text, items }]; items: those of a menu (ControlMenu). An item that names an action
 *                   (action: "save") still works after the bar was saved in JSON and read again.
 *   - open(index), close(), openIndex (read-only, -1 if none).
 * A press on a title opens its menu; while one is open, the mouse over another title opens that one, and Left
 * and Right go to the menu beside. The bar does not take the focus: it goes back where it was when the menu closes.
 * The shortcuts written in its menus (shortcut: "Ctrl+S") work while its window is the one that has the focus,
 * for the keys the control that has the focus does not use itself.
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
    /** The menus are written without their functions (onClick): the program gives those again after reading. */
    writeState(){
        const plain = items => (items ?? []).map(item => {
            const copy = Object.fromEntries(Object.entries(item).filter(([, value]) => typeof value !== 'function'));
            if(Array.isArray(item.items)) copy.items = plain(item.items);
            return copy;
        });
        return { ...super.writeState(), menus: plain(this.menus) };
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
        menu.owner = this;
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

export class KeyboardMenuBar extends Keyboard {
    /** The shortcut of an item of its menus: choosing it calls its onClick and its action. */
    shortcut(keys){
        const bar = this.control;
        for(const menu of bar.menus){
            const item = findShortcut(menu.items, keys);
            if(item !== null) return () => { bar.close(); runItem(item, bar); };
        }
        return null;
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
    static type = 'menuBar';
    /** 28 pixels high by default; docked at the top, its width is given by its parent. */
    create(x = 0, y = 0, width = 100, height = 28, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlMenuBar(); }
    createMouse(control){ return new MouseMenuBar(control); }
    createKeyboard(control){ return new KeyboardMenuBar(control); }
    createDraw(control){ return new DrawMenuBar(control); }
}
