import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse, Keyboard } from '../input.js';
import { FactoryList, MARGIN, plainItems } from './controllist.js';
import { FactoryPopup } from './controlpopup.js';

const ARROW = 24; // the width kept for the arrow, on the right

/**
 * ControlDropDown: a drop-down list. Closed, it shows the chosen item; open, a list over everything, which can
 * go past its window.
 *   - items ([])            : the items, in an ordinary array.
 *   - itemText(item)        : the text of an item; to override if they are not texts.
 *   - selectedIndex (-1)    : the chosen item, -1 if none. Writing it does not call onChange().
 *   - selectedItem (read-only): its item, or null.
 *   - select(index)         : chooses it as the user would.
 *   - onChange()            : to override; called when the user chooses another item.
 *   - maxRows (8)           : the list shows that many rows at most, and scrolls beyond.
 *   - open(), close(), toggle(), opened (read-only).
 * With the mouse: a press opens it, a click on a row chooses it, a press elsewhere closes it.
 * With the keyboard: Up, Down, Home and End choose without opening; Enter, Space or Alt+Down open; in the list,
 * the arrows move, Enter or Space choose, Escape or Tab close.
 */
export class ControlDropDown extends Control {
    #selected = -1;
    #popup = null;
    #list = null;
    constructor(){
        super();
        this.tabStop = true;
        this.valueKey = 'selectedIndex';
        this.items = [];
        this.maxRows = 8;
    }
    /** To override. */
    onChange(){}
    itemText(item){ return String(item); }
    /** Like a list: the items are written only when they are plain texts, numbers or booleans. */
    writeState(){
        const plain = plainItems(this.items);
        return { ...super.writeState(), maxRows: this.maxRows, items: plain ? this.items.slice() : undefined, selectedIndex: plain ? this.selectedIndex : undefined };
    }

    get selectedIndex(){ return this.#selected < this.items.length ? this.#selected : -1; }
    set selectedIndex(index){ this.#selected = this.#valid(index) ? index : -1; }
    get selectedItem(){
        const index = this.selectedIndex;
        return index === -1 ? null : this.items[index];
    }
    select(index){
        if(!this.#valid(index) || index === this.selectedIndex) return;
        this.#selected = index;
        this.notify('change');
    }
    #valid(index){ return Number.isInteger(index) && index >= 0 && index < this.items.length; }

    get hovered(){ return this.desktop !== null && this.desktop.mousehover.control === this; }
    get opened(){ return this.#popup !== null && this.#popup.shown; }
    /** The window of the list, created the first time it is needed. To override for another kind of window. */
    createPopup(){ return new FactoryPopup(this.desktop).create(); }
    /** The list shown while it is open, or null before the first opening. */
    get list(){ return this.#list; }

    open(){
        if(this.desktop === null || !this.usable || this.items.length === 0) return;
        if(this.#popup === null) this.#create();
        const popup = this.#popup, list = this.#list;
        list.items = this.items;
        list.itemText = item => this.itemText(item);
        list.drawing.theme = this.theme;
        const rows = Math.min(this.items.length, Math.max(1, this.maxRows));
        const height = rows * list.lineHeight() + list.border.top + list.border.bottom + popup.border.top + popup.border.bottom;
        const x = this.form.inside.x + this.absolute.x;
        let y = this.form.inside.y + this.absolute.y + this.size.height;
        // Not enough room below: above, if there is more.
        const area = this.desktop.area();
        if(area !== null && y + height > area.y + area.height && y - this.size.height - height >= area.y) y -= this.size.height + height;
        this.focus();
        popup.show(x, y, this.size.width, height);
        // The list takes its place at once: a click may come before the next frame.
        popup.arrange();
        list.layout();
        list.selectedIndex = this.selectedIndex;
        this.desktop.focus = list;
    }
    close(){ if(this.opened) this.#popup.close(); }
    toggle(){
        if(this.opened) this.close();
        else this.open();
    }
    #create(){
        const popup = this.createPopup();
        const list = new FactoryList().create(0, 0, 10, 10);
        list.dock = 'fill';
        popup.add(list);
        // A click on a row, Enter or Space choose; Escape or Tab close without choosing.
        list.events.on('mouseClick', () => { if(list.rowAtMouse() !== -1) this.#choose(); });
        list.events.on('keyDown', (control, keys) => {
            if(keys.ctrl || keys.alt || keys.meta) return;
            if(keys.key === 'Enter' || keys.key === ' ') this.#choose();
            else if(keys.key === 'Escape' || keys.key === 'Tab') this.close();
        });
        this.#popup = popup;
        this.#list = list;
    }
    #choose(){
        const index = this.#list.selectedIndex;
        this.close();
        this.select(index);
    }
    dispose(){
        if(this.#popup !== null) this.#popup.dispose();
        this.#popup = null;
        this.#list = null;
        super.dispose();
    }
}

export class MouseDropDown extends Mouse {
    leftDown(){ this.control.toggle(); }
}

export class KeyboardDropDown extends Keyboard {
    /** The item this key leads to, 'open', or null if the control does not use it. */
    #target(keys){
        if(keys.ctrl || keys.meta) return null;
        const control = this.control;
        if(keys.alt) return keys.key === 'ArrowDown' ? 'open' : null;
        const index = control.selectedIndex;
        const last = control.items.length - 1;
        if(last < 0) return null;
        switch(keys.key){
            case 'ArrowUp': return Math.max(0, index - 1);
            case 'ArrowDown': return Math.min(last, index + 1);
            case 'Home': return 0;
            case 'End': return last;
            case 'Enter': case ' ': return 'open';
            default: return null;
        }
    }
    accepts(keys){ return this.#target(keys) !== null; }
    keyDown(){
        const modifiers = this.control.desktop.modifiers;
        const target = this.#target(modifiers);
        if(target === 'open'){ if(!modifiers.repeat) this.control.open(); }
        else if(target !== null) this.control.select(target);
    }
}

export class DrawDropDown extends DrawFlat {
    drawFace(){
        const control = this.control;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        this.drawPanel(x, y, width, height, this.theme.control.field);
        if(control.usable && (control.hovered || control.opened)) this.drawTint(x, y, width, height, control.opened);
    }
    drawContent(){
        const control = this.control;
        const paint = this.paint;
        const rect = control.rectangle.rectangleBackground();
        const item = control.selectedItem;
        if(item !== null) this.drawLabel(control.itemText(item), rect.x + MARGIN, rect.y, rect.width - MARGIN - ARROW, rect.height, 'left');
        // The arrow: a small chevron, pointing down.
        const color = this.theme.text.font.color;
        const cx = rect.x + rect.width - ARROW / 2, cy = rect.y + rect.height / 2;
        paint.drawLine(cx - 4, cy - 2, cx, cy + 2, color, 1);
        paint.drawLine(cx, cy + 2, cx + 4, cy - 2, color, 1);
    }
}

export class FactoryDropDown extends Factory {
    static type = 'dropDown';
    create(x, y, width, height = 30, top = 2, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlDropDown(); }
    createMouse(control){ return new MouseDropDown(control); }
    createKeyboard(control){ return new KeyboardDropDown(control); }
    createDraw(control){ return new DrawDropDown(control); }
}
