import { Control } from './control.js';
import { Core } from './core.js';
import { Draw } from './draw.js';
import { Move, Resize, Scale } from './transformation.js';
import { Point } from './geometric.js';
import { PaintCanvas } from './paint.js';
import { Factory } from './factory.js';
import { DragDropManager } from './dragdropmanager.js';

/**
 * A window. It is open as soon as it is created.
 *   close()   : hides it; it keeps all its state and can be opened again.
 *   open()    : opens it again, in the foreground.
 *   dispose() : destroys it; it can no longer be opened again.
 * To be told, override:
 *   onClosing() : asked by close() before closing; returning false refuses. Its listeners
 *                 (events.on('closing', (form, event) => …)) refuse with event.cancel = true.
 *                 dispose() does not ask: being destroyed cannot be refused.
 *   onClosed()  : called once the window is closed, by close() or dispose().
 */
export class Form extends Control {
    #desktop;
    #disposed = false;
    #closing = false;
    #area = null; // the area of the host at the last frame, as a text
    /**
     * Does it keep the mouse and the keyboard while it is open? The windows behind it wait, shaded; those opened
     * in front of it (a menu, another dialogue) work. False by default. See ControlDialog for a ready-made one.
     */
    modal = false;
    /** Does the window come in front of the others when it, or one of its controls, is clicked? */
    raise = false;
    /** desktop: the desktop where the window opens; it stays there all its life. */
    constructor(desktop = Core){
        super();
        this.#desktop = desktop;
    }
    get desktop(){ return this.#desktop; }
    initialize(){
        super.initialize();
        this.lineage.becomeForm();
        // Last: the window has all its parts, it can be drawn.
        this.desktop.controls.push(this);
    }    

    /**
     * Asked before close() closes. Only an explicit false refuses: the window stays open, untouched.
     * The listeners of 'closing' are asked too, with the same event: one refuses with event.cancel = true.
     */
    writeState(){ return { ...super.writeState(), modal: this.modal, raise: this.raise, closed: !this.desktop.controls.includes(this) }; }
    readState(state, create){
        const { closed, ...rest } = state;
        super.readState(rest, create);
        if(closed === true) this.close();
        else if(closed === false) this.open();
    }
    onClosing(event){ return true; }
    /** Called after closing: the window is no longer in desktop.controls nor shown. */
    onClosed(){}

    /**
     * Hides the window: no longer drawn or reached, its state is kept.
     * Returns true if it was closed, false if onClosing refused or if it was already closed.
     */
    close(){ return this.#close(true); }
    /** Opens the window again, in the foreground. Already open: nothing. */
    open(){
        if(this.#disposed) throw new Error('Form.open(): the form has been disposed');
        if(this.desktop.controls.includes(this)) return;
        this.desktop.controls.push(this);
        this.paint.open();
    }
    /**
     * The place nearest to (x, y) where the window can still be grabbed: its top is not above the area given by the
     * host (desktop.area()), and a part of it (desktop.transformation.keep, in pixels) stays inside. Without an
     * area, or with keep at 0: (x, y) itself. The user is held to it; a place written by the code (move.to) is not.
     */
    reachable(x, y){
        const area = this.desktop.area();
        const keep = this.desktop.transformation.keep;
        if(area === null || !(keep > 0)) return { x, y };
        const keepX = Math.min(keep, this.size.width);
        const keepY = Math.min(keep, this.size.height, area.height);
        return {
            x: Math.max(Math.min(x, area.x + area.width - keepX), area.x - this.size.width + keepX),
            y: Math.max(Math.min(y, area.y + area.height - keepY), area.y)
        };
    }
    tick(){
        super.tick();
        // The area changed (the browser was resized): a window left outside comes back where it can be grabbed.
        const area = this.desktop.area();
        const key = area === null ? null : area.x + ' ' + area.y + ' ' + area.width + ' ' + area.height;
        const changed = this.#area !== null && key !== null && key !== this.#area;
        this.#area = key;
        if(!changed) return;
        const place = this.reachable(this.inside.x, this.inside.y);
        if(place.x !== this.inside.x || place.y !== this.inside.y) this.move.to(place.x, place.y);
    }
    /** Brings the window in front of the others of its desktop. Closed: nothing. */
    toFront(){
        const controls = this.desktop.controls;
        const i = controls.indexOf(this);
        if(i === -1 || i === controls.length - 1) return;
        controls.splice(i, 1);
        controls.push(this);
        this.paint.open();
    }
    focus(){
        super.focus();
        if(this.raise) this.toFront();
    }
    /**
     * Destroys the window: it is closed, its surface is released, it can no longer be opened again.
     * Marked as destroyed first: an open() called from onClosed throws an error.
     */
    dispose(){
        if(this.#disposed) return;
        this.#disposed = true;
        try{ this.#close(false); }
        finally{ this.paint.dispose(); }
    }

    /**
     * Closes the window; ask: ask onClosing first.
     * A close() called from onClosing is ignored (no loop); a dispose()
     * called from onClosing closes the window, and the close() in progress has nothing left to do.
     */
    #close(ask){
        if(!this.desktop.controls.includes(this)) return false;
        if(ask){
            if(this.#closing) return false;
            this.#closing = true;
            let accepted;
            const event = { cancel: false };
            try{ accepted = this.notify('closing', event) !== false && event.cancel !== true; }
            finally{ this.#closing = false; }
            if(!accepted) return false;
            if(!this.desktop.controls.includes(this)) return false;
        }
        this.lineage.release();
        const controls = this.desktop.controls;
        const i = controls.indexOf(this);
        if(i !== -1) controls.splice(i, 1);
        this.paint.close();
        this.notify('closed');
        return true;
    }
}

export class DrawForm extends Draw {
    execute(){
        super.execute();
        this.drawSelection();
        this.drawGuides();
        this.drawMarquee();
        // Behind a modal window, it waits: it is shaded.
        const control = this.control;
        if(!control.desktop.blocks(control)) return;
        const shade = this.theme.control.shade;
        this.paint.withAlpha(shade.alpha, () => { this.paint.fillRectangle(0, 0, control.size.width, control.size.height, shade.color); });
    }
    /** The outline of the selected controls (desktop.selected), over everything in the window. */
    drawSelection(){
        const color = this.theme.control.accent;
        for(const selected of this.control.desktop.selected){
            if(selected.form !== this.control || !selected.visible) continue;
            const { x, y } = selected.absolute;
            const { width, height } = selected.size;
            this.paint.strokeRectangle(x + 0.5, y + 0.5, width - 1, height - 1, color, 1);
        }
    }
    /** The rectangle the user draws to select (desktop.marquee), over everything: lightly filled, outlined. */
    drawMarquee(){
        const marquee = this.control.desktop.marquee;
        if(marquee === null || marquee.form !== this.control) return;
        const color = this.theme.control.accent;
        this.paint.withAlpha(0.12, () => { this.paint.fillRectangle(marquee.x, marquee.y, marquee.width, marquee.height, color); });
        this.paint.strokeRectangle(Math.floor(marquee.x) + 0.5, Math.floor(marquee.y) + 0.5, Math.round(marquee.width), Math.round(marquee.height), color, 1);
    }
    /** The lines that show what the control being moved or resized is stuck to (desktop.snap), over everything. */
    drawGuides(){
        const snap = this.control.desktop.snap;
        if(snap === null) return;
        for(const { x1, y1, x2, y2 } of snap.guides(this.control)){
            // In the middle of a pixel, so that the line is sharp.
            if(x1 === x2) this.paint.drawLine(Math.floor(x1) + 0.5, y1, Math.floor(x2) + 0.5, y2, snap.color, 1);
            else this.paint.drawLine(x1, Math.floor(y1) + 0.5, x2, Math.floor(y2) + 0.5, snap.color, 1);
        }
    }
    drawChildren(){
        super.drawChildren();
        const dnd = this.control.desktop.dragdrop;
        const dragged = dnd.control;
        if(dnd.dragging && dnd.moves && dragged !== null && dragged.form === this.control && dragged.visible) dragged.drawing.execute();
    }
}

export class MoveForm extends Move {
    toMouse(){
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        const place = this.control.reachable(mouse.x - transformation.offsetX, mouse.y - transformation.offsetY);
        this.to(place.x, place.y);
    }
    to(x, y){
        const control = this.control;
        control.paint.move(x, y);
        control.inside.x = x;
        control.inside.y = y;
        control.absolute.x = 0;
        control.absolute.y = 0;
    }
}

export class ResizeForm extends Resize {
    toMouse(){
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        const control = this.control;
        let left = control.inside.x;
        let top = control.inside.y;
        let right = control.inside.x + control.size.width;
        let bottom = control.inside.y + control.size.height;

        const { width: minWidth, height: minHeight } = this.minimum();

        if( transformation.left )left = Math.min(mouse.x - transformation.grabX, right - minWidth);
        if( transformation.top )top = Math.min(mouse.y - transformation.grabY, bottom - minHeight);
        if( transformation.right )right = Math.max(mouse.x - transformation.grabX, left + minWidth);
        if( transformation.bottom )bottom = Math.max(mouse.y - transformation.grabY, top + minHeight);

        // The largest size: never under the smallest.
        const maxWidth = Math.max(control.maxWidth, minWidth);
        const maxHeight = Math.max(control.maxHeight, minHeight);
        if( transformation.left )left = Math.max(left, right - maxWidth);
        if( transformation.top )top = Math.max(top, bottom - maxHeight);
        if( transformation.right )right = Math.min(right, left + maxWidth);
        if( transformation.bottom )bottom = Math.min(bottom, top + maxHeight);

        if(control.canScale){
            const width = right - left;
            const height = bottom - top;
            const ratioWidth = width / control.size.width;
            const ratioHeight = height / control.size.height;

            const ratioSize = control.scale.minimumScale( {width:ratioWidth, height:ratioHeight} );
            if(transformation.left && ratioSize.width === 1)left = control.inside.x;
            if(transformation.top && ratioSize.height === 1)top = control.inside.y;
            if(transformation.left || transformation.top)
                control.scale.moveToScale(left, top);
            control.scale.to(ratioSize.width, ratioSize.height);
        }
        else{
            if(transformation.left || transformation.top)
                control.move.to(left, top);
            this.to(right - left, bottom - top);
        }
    }
    /** The smallest size the mouse can give: { width, height }. Same as Resize.toMouse: too small, a window could no longer be grabbed. */
    minimum(){
        const border = this.control.border;
        const grip = this.control.desktop.transformation.grip;
        const control = this.control;
        return { width: Math.max(border.left + border.right + 1, grip * 2, control.minWidth), height: Math.max(border.top + border.bottom + 1, grip * 2, control.minHeight) };
    }
    to(width, height){
        const control = this.control;
        control.paint.resize(width, height);

        control.size.width = width;
        control.size.height = height;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].resize.parentResize();
    }
}

export class ScaleForm extends Scale {
    to(ratioWidth, ratioHeight){
        const control = this.control;
        const border = control.border;
        control.paint.resize(control.size.width*ratioWidth, control.size.height*ratioHeight);

        control.size.width = control.size.width * ratioWidth;
        control.size.height = control.size.height * ratioHeight;

        border.left = border.left * ratioWidth;
        border.right = border.right * ratioWidth;
        border.top = border.top * ratioHeight;
        border.bottom = border.bottom * ratioHeight;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].scale.parentScale(ratioWidth, ratioHeight);
    }

    moveToScale(x, y){
        const control = this.control;
        const parent = control.parent;
        control.inside.x = parent === null ? x : x - parent.absolute.x - parent.border.left;
        control.inside.y = parent === null ? y : y - parent.absolute.y - parent.border.top;
        control.paint.move(x, y);
    }

}

export class FactoryForm extends Factory {  
    static type = 'form';
    #desktop;
    /** desktop: the desktop of the windows created by this factory. */
    constructor(desktop = Core){
        super();
        this.#desktop = desktop;
    }
    get desktop(){ return this.#desktop; }
    createControl(){ return new Form(this.desktop); }
    createPaint(x, y, width, height){ return new PaintCanvas(x, y, width, height, this.desktop.container ?? undefined); }
    createAbsolute(x, y){ return new Point(0, 0); }
    createDraw(control){ return new DrawForm(control); }
    createMove(control){ return new MoveForm(control); }
    createResize(control){ return new ResizeForm(control); }
    createScale(control){ return new ScaleForm(control); }
}

const LABEL_PADDING = 8;  // on each side of the text of the label
const LABEL_AWAY = 14;    // between the mouse and the label

/**
 * DragLabel: the small window that follows the mouse while data is dragged, and says what is carried. The mouse goes
 * through it. The drag and drop creates one for its desktop (DragDropManager.labelFactory), and closes it at the end.
 *   - text      : what it shows.
 *   - place(x, y): shows it beside this point of the page, sized for its text, kept in the area given by the host.
 */
export class DragLabel extends Form {
    constructor(desktop){
        super(desktop);
        this.canFocus = false;
        this.text = "";
    }
    /** The mouse never is on it: what is under it receives the drop. */
    containsMouse(){ return false; }
    place(x, y){
        const font = this.theme.text.font;
        const border = this.border;
        const width = Math.ceil(this.paint.measureText(this.text, font).width) + 2 * LABEL_PADDING + border.left + border.right;
        const height = Math.round(font.size * 1.75) + border.top + border.bottom;
        x += LABEL_AWAY;
        y += LABEL_AWAY;
        const area = this.desktop.area();
        if(area !== null){
            x = Math.max(area.x, Math.min(x, area.x + area.width - width));
            y = Math.max(area.y, Math.min(y, area.y + area.height - height));
        }
        if(this.inside.x !== x || this.inside.y !== y) this.move.to(x, y);
        if(this.size.width !== width || this.size.height !== height) this.resize.to(width, height);
        this.open();
        this.toFront();
    }
}

export class DrawDragLabel extends DrawForm {
    draw(){
        const control = this.control;
        const { width, height } = control.size;
        this.drawPanel(0, 0, width, height, this.theme.control.field);
        this.drawLabel(control.text, control.border.left + LABEL_PADDING, 0, width - control.border.left - control.border.right - 2 * LABEL_PADDING, height);
    }
}

export class FactoryDragLabel extends FactoryForm {
    static type = null;
    /** Created closed, with a line for border; place() shows and sizes it. */
    create(){
        const control = super.create(0, 0, 40, 20, 1);
        control.close();
        return control;
    }
    createControl(){ return new DragLabel(this.desktop); }
    createDraw(control){ return new DrawDragLabel(control); }
}

// The drag and drop shows what is carried with this label.
DragDropManager.labelFactory = desktop => new FactoryDragLabel(desktop).create();
