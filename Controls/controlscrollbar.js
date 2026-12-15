import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse, Keyboard } from '../input.js';

const THUMB_MIN = 16;      // the minimum length of the thumb, in pixels
const WHEEL_STEPS = 3 / 100; // one wheel notch (100) moves by 3 steps

/** value brought between 0 and max; 0 if it is not a number. */
const within = (value, max) => Number.isFinite(value) ? Math.min(Math.max(value, 0), max) : 0;

/**
 * ControlScrollBar: a scroll bar, or a slider (volume, zoom…).
 *   - value (0)  : the position, from 0 to max. Writing it does not call onChange().
 *   - max (100)  : the largest value. To scroll some content: its size minus the visible part.
 *   - page (10)  : the visible part, in the same unit; it gives the length of the thumb, and the step of Page Up/Down.
 *   - step (1)   : the step of the arrows; one wheel notch makes three.
 *   - horizontal (false).
 *   - onChange() : to override; called when the user changes value.
 * value is not rounded: while dragging, it takes any value, such as 12.4. Round it if needed.
 * With the mouse: drag the thumb, or press elsewhere on the bar to bring it there; wheel.
 * With the keyboard, when it has the focus: arrows, Page Up/Down, Home and End.
 */
export class ControlScrollBar extends Control {
    #value = 0;
    #grab = 0; // where the thumb was grabbed, from its start
    #dragging = false;
    constructor(){
        super();
        this.tabStop = true;
        this.valueKey = 'value';
        this.max = 100;
        this.page = 10;
        this.step = 1;
        this.horizontal = false;
    }
    // The written value is kept as is and bounded when read: the order in which value and max are written does not matter.
    writeState(){ return { ...super.writeState(), max: this.max, page: this.page, step: this.step, horizontal: this.horizontal, value: this.value }; }
    get value(){ return within(this.#value, Math.max(0, this.max)); }
    set value(value){ this.#value = value; }
    /** To override. */
    onChange(){}

    /** Goes to value, as the user would: onChange() is called if the position changes. Returns true if it changed. */
    scrollTo(value){
        const before = this.value;
        this.#value = within(value, Math.max(0, this.max));
        if(this.#value === before) return false;
        this.notify('change');
        return true;
    }
    scrollBy(delta){ return this.scrollTo(this.value + delta); }

    /** The thumb: { start, length } along the bar, in pixels from its edge; null if there is nothing to scroll. */
    thumb(){
        if(!(this.max > 0)) return null;
        const track = this.#track();
        const page = Math.max(0, this.page);
        const length = Math.min(track, Math.max(THUMB_MIN, track * page / (this.max + page)));
        return { start: (track - length) * this.value / this.max, length };
    }
    #track(){ return this.horizontal ? this.size.width : this.size.height; }

    get dragging(){ return this.#dragging; }
    /** The press: grabs the thumb, or brings it under the mouse. */
    mouseDown(){
        const thumb = this.thumb();
        if(thumb === null) return;
        const at = this.#mouse();
        const onThumb = at >= thumb.start && at < thumb.start + thumb.length;
        this.#grab = onThumb ? at - thumb.start : thumb.length / 2;
        this.#dragging = true;
        this.mouseDrag();
    }
    /** Follows the mouse for as long as the press lasts, even if it leaves the bar. Called on every move and on every frame. */
    mouseDrag(){
        if(!this.#dragging) return;
        const thumb = this.thumb();
        // The press is over, abandoned (long press…), or the control was removed or disabled.
        if(thumb === null || !this.usable || this.desktop === null || this.desktop.mouse.leftControl !== this){ this.#dragging = false; return; }
        const free = this.#track() - thumb.length;
        if(free > 0) this.scrollTo((this.#mouse() - this.#grab) / free * this.max);
    }
    #mouse(){
        const position = this.mouse.position();
        return this.horizontal ? position.x : position.y;
    }
    tick(){
        super.tick();
        this.mouseDrag();
    }
}

export class MouseScrollBar extends Mouse {
    leftDown(){ this.control.mouseDown(); }
    leftUp(){ this.control.mouseDrag(); }
    leftUpOutside(){ this.control.mouseDrag(); }
    hover(){
        super.hover();
        this.control.mouseDrag();
    }
    /** At the end, the wheel is not taken: the page scrolls. */
    wheel(deltaX, deltaY){
        const control = this.control;
        const delta = control.horizontal && deltaX !== 0 ? deltaX : deltaY;
        return control.scrollBy(delta * WHEEL_STEPS * control.step);
    }
}

export class KeyboardScrollBar extends Keyboard {
    /** The move this key asks for, or null. */
    #move(keys){
        if(keys.ctrl || keys.alt || keys.meta) return null;
        const control = this.control;
        switch(keys.key){
            case 'ArrowUp': case 'ArrowLeft': return -control.step;
            case 'ArrowDown': case 'ArrowRight': return control.step;
            case 'PageUp': return -control.page;
            case 'PageDown': return control.page;
            case 'Home': return -Infinity;
            case 'End': return Infinity;
            default: return null;
        }
    }
    accepts(keys){ return this.#move(keys) !== null; }
    keyDown(){
        const control = this.control;
        const move = this.#move(control.desktop.modifiers);
        if(move === null) return;
        if(move === -Infinity) control.scrollTo(0);
        else if(move === Infinity) control.scrollTo(control.max);
        else control.scrollBy(move);
    }
}

export class DrawScrollBar extends DrawFlat {
    drawFace(){
        const { x, y } = this.control.absolute;
        const { width, height } = this.control.size;
        this.paint.fillRectangle(x, y, width, height, this.theme.control.color);
    }
    drawContent(){
        const control = this.control;
        const thumb = control.thumb();
        if(thumb === null) return;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        // The thumb leaves two pixels of the bar visible on each side.
        const box = control.horizontal ? [x + thumb.start, y + 2, thumb.length, height - 4] : [x + 2, y + thumb.start, width - 4, thumb.length];
        this.paint.fillRectangle(...box, this.theme.control.rectangle.color);
        const hovered = control.usable && control.desktop.mousehover.control === control;
        if(hovered || control.dragging) this.drawTint(...box, control.dragging);
    }
}

export class FactoryScrollBar extends Factory {
    static type = 'scrollBar';
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlScrollBar(); }
    createMouse(control){ return new MouseScrollBar(control); }
    createKeyboard(control){ return new KeyboardScrollBar(control); }
    createDraw(control){ return new DrawScrollBar(control); }
}
