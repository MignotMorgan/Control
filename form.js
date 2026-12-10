import { Control } from './control.js';
import { Core } from './core.js';
import { Draw } from './draw.js';
import { Move, Resize, Scale } from './transformation.js';
import { Rectangle, Point, Size, Border } from './geometric.js';
import { PaintCanvas } from './paint.js';
import { Factory } from './factory.js';
import { DragDropManager } from './dragdropmanager.js';

/**
 * Une fenêtre. Elle est ouverte dès sa création.
 *   close()   : la cache ; elle garde tout son état et peut être rouverte.
 *   open()    : la rouvre, au premier plan.
 *   dispose() : la détruit ; elle ne peut plus être rouverte.
 */
export class Form extends Control {
    #disposed = false;
    constructor(){
        super();
        Core.controls.push(this);
    }
    initialize(){
        super.initialize();
        this.Lineage.form = this;
        this.x = 0;
        this.y = 0;        
    }    

    /** Cache la fenêtre : plus dessinée ni atteinte, son état est gardé. Déjà fermée : rien. */
    close(){
        const controls = Core.controls;
        const i = controls.indexOf(this);
        if(i === -1) return;
        this.#release();
        controls.splice(i, 1);
        this.Paint.close();
    }
    /** Rouvre la fenêtre, au premier plan. Déjà ouverte : rien. */
    open(){
        if(this.#disposed) throw new Error('Form.open(): the form has been disposed');
        if(Core.controls.includes(this)) return;
        Core.controls.push(this);
        this.Paint.open();
    }
    /** Détruit la fenêtre : elle est fermée, sa surface est libérée, elle ne peut plus être rouverte. */
    dispose(){
        if(this.#disposed) return;
        this.close();
        this.Paint.dispose();
        this.#disposed = true;
    }

    /**
     * Libère tout ce qui pointe vers la fenêtre ou l'un de ses descendants :
     * le focus, le survol, le bouton du milieu, la transformation, le glisser-déposer.
     */
    #release(){
        const mine = control => control !== null && control !== undefined && control.form === this;
        const mouse = Core.mouse;
        const mousehover = Core.mousehover;
        const transformation = Core.transformation;
        const dnd = Core.dragdrop;

        if(mine(Core.focus)) Core.focus = null;
        if(mine(mousehover.control)){
            const hovered = mousehover.control;
            mousehover.control = null;
            mousehover.selected = null;
            hovered.Mouse.leave();
        }
        if(mine(mouse.middleControl)){
            const pressed = mouse.middleControl;
            mouse.middleControl = null;
            pressed.Mouse.clickMiddleUp();
        }
        if(mine(transformation.control)){
            transformation.control = null;
            transformation.resize = false;
            transformation.lock = false;
        }
        if(mine(dnd.control)) DragDropManager.restore();
        else if(mine(dnd.target)) dnd.target = null;
    }
}

export class DrawForm extends Draw {
    constructor(control){
        super(control);
    }
    draw(){
        super.draw();
    }
    drawChildren(){
        super.drawChildren();
        const dnd = Core.dragdrop;
        if(dnd.control !== null)dnd.control.Draw.execute();
    };
}

export class MoveForm extends Move {
    constructor(control){
        super(control);
    }
    on(){
        const mouse = Core.mouse;
        const transformation = Core.transformation;
        let x = mouse.x - transformation.offsetX;
        let y = mouse.y - transformation.offsetY;
        this.to(x, y);
    };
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
    constructor(control){
        super(control);
    }
    on(){
        const mouse = Core.mouse;
        const transformation = Core.transformation;
        const control = this.control;
        const border = control.Border;
        var left = control.Inside.x;
        var top = control.Inside.y;
        var right = control.Inside.x + control.Size.width;
        var bottom = control.Inside.y + control.Size.height;

        // Même minimum que Resize.on : une fenêtre trop petite ne pourrait plus être saisie.
        const minsizeWidth = Math.max(border.left + border.right + 1, transformation.border * 2);
        const minsizeHeight = Math.max(border.top + border.bottom + 1, transformation.border * 2);

        if( transformation.left )left = Math.min(mouse.x, right - minsizeWidth);
        if( transformation.top )top = Math.min(mouse.y, bottom - minsizeHeight);
        if( transformation.right )right = Math.max(mouse.x, left + minsizeWidth);
        if( transformation.bottom )bottom = Math.max(mouse.y, top + minsizeHeight);

        if(control.canScale){
            var width = right - left;
            var height = bottom - top;
            var ratio_width = width / control.Size.width;
            var ratio_height = height / control.Size.height;

            var ratio_size = control.Scale.minimumScale( {width:ratio_width, height:ratio_height} );
            if(transformation.left && ratio_size.width === 1)left = control.Inside.x;
            if(transformation.top && ratio_size.height === 1)top = control.Inside.y;
            if(transformation.left || transformation.top)
                control.Scale.moveToScale(left, top);
            control.Scale.to(ratio_size.width, ratio_size.height);
        }
        else{
            if(transformation.left || transformation.top)
                control.Move.to(left, top);
            this.to(right - left, bottom - top);
        }
    };
    to(width, height){
        const control = this.control;
        control.Paint.resize(width, height);

        control.Size.width = width;
        control.Size.height = height;

        if( control.children != null )
            for(var i = 0; i < control.children.length; i++)
                control.children[i].Resize.parentResize();
    };
}

export class ScaleForm extends Scale {
    constructor(control){
        super(control);
    }
    to(ratio_width, ratio_height){
        const control = this.control;
        const border = control.Border;
        control.Paint.resize(control.Size.width*ratio_width, control.Size.height*ratio_height);

        control.Size.width = control.Size.width * ratio_width;
        control.Size.height = control.Size.height * ratio_height;

        border.left = border.left * ratio_width;
        border.right = border.right * ratio_width;
        border.top = border.top * ratio_height;
        border.bottom = border.bottom * ratio_height;

        if( control.children != null )
            for(var i = 0; i < control.children.length; i++)
                control.children[i].Scale.parentScale(ratio_width, ratio_height);
    };

    moveToScale(x, y){
        const control = this.control;
        const parent = control.parent;
        control.Inside.x = parent === null ? x : x - parent.Absolute.x - parent.Border.left;
        control.Inside.y = parent === null ? y : y - parent.Absolute.y - parent.Border.top;
        control.Paint.move(x, y);
    };

}

export class FactoryForm extends Factory {  
    createControl(){return new Form(); }
    createPaint(x, y, width, height, hide = false){ return new PaintCanvas(x, y, width, height, hide);}
    createLocation(x, y){ return new Point(0, 0); }
    createAbsolute(x, y){ return new Point(0, 0); }
    createDraw(control){ return new DrawForm(control); }
    createMove(control){ return new MoveForm(control); }
    createResize(control){ return new ResizeForm(control); }
    createScale(control){ return new ScaleForm(control); }
}


