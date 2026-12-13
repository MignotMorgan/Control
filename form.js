import { Control } from './control.js';
import { Core } from './core.js';
import { Draw } from './draw.js';
import { Move, Resize, Scale } from './transformation.js';
import { Point } from './geometric.js';
import { PaintCanvas } from './paint.js';
import { Factory } from './factory.js';

/**
 * A window. It is open as soon as it is created.
 *   close()   : hides it; it keeps all its state and can be opened again.
 *   open()    : opens it again, in the foreground.
 *   dispose() : destroys it; it can no longer be opened again.
 * To be told, override:
 *   onClosing() : asked by close() before closing; returning false refuses.
 *                 dispose() does not ask: being destroyed cannot be refused.
 *   onClosed()  : called once the window is closed, by close() or dispose().
 */
export class Form extends Control {
    #desktop;
    #disposed = false;
    #closing = false;
    /** desktop: the desktop where the window opens; it stays there all its life. */
    constructor(desktop = Core){
        super();
        this.#desktop = desktop;
    }
    get desktop(){ return this.#desktop; }
    initialize(){
        super.initialize();
        this.Lineage.becomeForm();
        // Last: the window has all its parts, it can be drawn.
        this.desktop.controls.push(this);
    }    

    /** Asked before close() closes. Only an explicit false refuses: the window stays open, untouched. */
    onClosing(){ return true; }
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
        this.Paint.open();
    }
    /**
     * Destroys the window: it is closed, its surface is released, it can no longer be opened again.
     * Marked as destroyed first: an open() called from onClosed throws an error.
     */
    dispose(){
        if(this.#disposed) return;
        this.#disposed = true;
        try{ this.#close(false); }
        finally{ this.Paint.dispose(); }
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
            try{ accepted = this.onClosing() !== false; }
            finally{ this.#closing = false; }
            if(!accepted) return false;
            if(!this.desktop.controls.includes(this)) return false;
        }
        this.Lineage.release();
        const controls = this.desktop.controls;
        const i = controls.indexOf(this);
        if(i !== -1) controls.splice(i, 1);
        this.Paint.close();
        this.onClosed();
        return true;
    }
}

export class DrawForm extends Draw {
    drawChildren(){
        super.drawChildren();
        const dnd = this.control.desktop.dragdrop;
        const dragged = dnd.control;
        if(dnd.dragging && dragged !== null && dragged.form === this.control && dragged.visible) dragged.Draw.execute();
    }
}

export class MoveForm extends Move {
    toMouse(){
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        let x = mouse.x - transformation.offsetX;
        let y = mouse.y - transformation.offsetY;
        this.to(x, y);
    }
    to(x, y){
        const control = this.control;
        control.Paint.move(x, y);
        control.Inside.x = x;
        control.Inside.y = y;
        control.Absolute.x = 0;
        control.Absolute.y = 0;
    }
}

export class ResizeForm extends Resize {
    toMouse(){
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        const control = this.control;
        const border = control.Border;
        let left = control.Inside.x;
        let top = control.Inside.y;
        let right = control.Inside.x + control.Size.width;
        let bottom = control.Inside.y + control.Size.height;

        // Same minimum as Resize.toMouse: a window that is too small could no longer be grabbed.
        const minWidth = Math.max(border.left + border.right + 1, transformation.grip * 2);
        const minHeight = Math.max(border.top + border.bottom + 1, transformation.grip * 2);

        if( transformation.left )left = Math.min(mouse.x - transformation.grabX, right - minWidth);
        if( transformation.top )top = Math.min(mouse.y - transformation.grabY, bottom - minHeight);
        if( transformation.right )right = Math.max(mouse.x - transformation.grabX, left + minWidth);
        if( transformation.bottom )bottom = Math.max(mouse.y - transformation.grabY, top + minHeight);

        if(control.canScale){
            const width = right - left;
            const height = bottom - top;
            const ratioWidth = width / control.Size.width;
            const ratioHeight = height / control.Size.height;

            const ratioSize = control.Scale.minimumScale( {width:ratioWidth, height:ratioHeight} );
            if(transformation.left && ratioSize.width === 1)left = control.Inside.x;
            if(transformation.top && ratioSize.height === 1)top = control.Inside.y;
            if(transformation.left || transformation.top)
                control.Scale.moveToScale(left, top);
            control.Scale.to(ratioSize.width, ratioSize.height);
        }
        else{
            if(transformation.left || transformation.top)
                control.Move.to(left, top);
            this.to(right - left, bottom - top);
        }
    }
    to(width, height){
        const control = this.control;
        control.Paint.resize(width, height);

        control.Size.width = width;
        control.Size.height = height;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].Resize.parentResize();
    }
}

export class ScaleForm extends Scale {
    to(ratioWidth, ratioHeight){
        const control = this.control;
        const border = control.Border;
        control.Paint.resize(control.Size.width*ratioWidth, control.Size.height*ratioHeight);

        control.Size.width = control.Size.width * ratioWidth;
        control.Size.height = control.Size.height * ratioHeight;

        border.left = border.left * ratioWidth;
        border.right = border.right * ratioWidth;
        border.top = border.top * ratioHeight;
        border.bottom = border.bottom * ratioHeight;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].Scale.parentScale(ratioWidth, ratioHeight);
    }

    moveToScale(x, y){
        const control = this.control;
        const parent = control.parent;
        control.Inside.x = parent === null ? x : x - parent.Absolute.x - parent.Border.left;
        control.Inside.y = parent === null ? y : y - parent.Absolute.y - parent.Border.top;
        control.Paint.move(x, y);
    }

}

export class FactoryForm extends Factory {  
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


