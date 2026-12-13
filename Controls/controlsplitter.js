import { Control } from '../control.js';
import { Draw } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse } from '../input.js';

/**
 * ControlSplitter: a bar to drag, which resizes the docked control placed before it.
 * Dock it on the same side as that control, right after it: dragged with the left button, it changes its width
 * ('left', 'right') or its height ('top', 'bottom'), and the docking lays out the rest again.
 *   - target (null)   : the control it resizes; null: the docked sibling before it, on the same side.
 *   - min (40), max (Infinity): the bounds of the size it gives; never less than the minWidth or minHeight of the
 *                       control it resizes. It never pushes itself out of its parent.
 *   - onChange()      : to override; called when the user changes the size, after the onResize() of that control.
 */
export class ControlSplitter extends Control {
    #dragging = false;
    #start = 0;  // the mouse, along the axis, when the bar was grabbed
    #size = 0;   // the size of the target at that moment
    constructor(){
        super();
        this.canFocus = false;
        this.target = null;
        this.min = 40;
        this.max = Infinity;
    }
    /** To override. */
    onChange(){}
    get dragging(){ return this.#dragging; }
    /** Does it change a width? True when it is docked on the left or on the right. */
    /** target is not written: it is another control. */
    writeState(){ return { ...super.writeState(), min: this.min, max: this.max === Infinity ? null : this.max }; }
    readState(state, create){
        super.readState(state, create);
        if(state.max === null) this.max = Infinity;
    }
    get sideways(){ return this.dock === 'left' || this.dock === 'right'; }
    /** The control it resizes: target, or the sibling before it docked on the same side; null if there is none. */
    resized(){
        if(this.target !== null) return this.target;
        const siblings = this.parent === null ? [] : this.parent.children;
        for(let i = siblings.indexOf(this) - 1; i >= 0; i--)
            if(siblings[i].dock === this.dock && siblings[i].visible) return siblings[i];
        return null;
    }
    /** The cursor of the mouse over the bar. */
    mouseCursor(){ return this.sideways ? 'ew-resize' : 'ns-resize'; }

    /** The press: the bar is grabbed. */
    mouseDown(){
        const target = this.resized();
        if(target === null) return;
        this.#start = this.#mouse();
        this.#size = this.sideways ? target.size.width : target.size.height;
        this.#dragging = true;
    }
    /** Follows the mouse for as long as the press lasts, even if it leaves the bar. Called on every move and on every frame. */
    mouseDrag(){
        if(!this.#dragging) return;
        const target = this.resized();
        // The press is over or abandoned, or there is nothing left to resize.
        if(target === null || !this.usable || this.desktop === null || this.desktop.mouse.leftControl !== this){ this.#dragging = false; return; }
        const sideways = this.sideways;
        const moved = this.#mouse() - this.#start;
        // Docked on the right or at the bottom, the control grows when the mouse goes back.
        const wanted = this.#size + (this.dock === 'right' || this.dock === 'bottom' ? -moved : moved);
        const min = Math.max(this.min, sideways ? target.minWidth : target.minHeight);
        const max = Math.min(this.max, sideways ? target.maxWidth : target.maxHeight);
        const size = Math.max(Math.min(wanted, max, this.#room(target)), Math.min(min, this.#room(target)));
        const current = sideways ? target.size.width : target.size.height;
        if(size === current) return;
        const before = { width: target.size.width, height: target.size.height };
        if(sideways) target.resize.to(size, target.size.height);
        else target.resize.to(target.size.width, size);
        // The docked controls beside it are placed at once: a click may come before the next frame.
        if(this.parent !== null) this.parent.arrange();
        target.notify('resize', before);
        this.notify('change');
    }
    /** The largest size the target can take, the bar staying inside the parent. */
    #room(target){
        const parent = this.parent;
        const border = parent.border;
        if(this.sideways){
            const inner = parent.size.width - border.left - border.right;
            const before = this.dock === 'left' ? target.inside.x : inner - target.inside.x - target.size.width;
            return Math.max(0, inner - before - this.size.width);
        }
        const inner = parent.size.height - border.top - border.bottom;
        const before = this.dock === 'top' ? target.inside.y : inner - target.inside.y - target.size.height;
        return Math.max(0, inner - before - this.size.height);
    }
    #mouse(){
        const mouse = this.desktop.mouse;
        return this.sideways ? mouse.x : mouse.y;
    }
    tick(){
        super.tick();
        this.mouseDrag();
    }
}

export class MouseSplitter extends Mouse {
    leftDown(){ this.control.mouseDown(); }
    leftUp(){ this.control.mouseDrag(); }
    leftUpOutside(){ this.control.mouseDrag(); }
    hover(){
        super.hover();
        this.control.mouseDrag();
    }
}

export class DrawSplitter extends Draw {
    draw(){
        const control = this.control;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        this.paint.fillRectangle(x, y, width, height, this.theme.control.color);
        const hovered = control.usable && control.desktop.mousehover.control === control;
        if(hovered || control.dragging) this.drawTint(x, y, width, height, control.dragging);
    }
}

export class FactorySplitter extends Factory {
    static type = 'splitter';
    /** Five pixels thick by default; docked, its other size is given by its parent. */
    create(x = 0, y = 0, width = 5, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlSplitter(); }
    createMouse(control){ return new MouseSplitter(control); }
    createDraw(control){ return new DrawSplitter(control); }
}
