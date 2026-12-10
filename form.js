import { Control } from './control.js';
import { Core } from './core.js';
import { Draw } from './draw.js';
import { Move, Resize, Scale } from './transformation.js';
import { Rectangle, Point, Size, Border } from './geometric.js';
import { PaintCanvas } from './paint.js';
import { Factory } from './factory.js';

/**
 * Une fenêtre. Elle est ouverte dès sa création.
 *   close()   : la cache ; elle garde tout son état et peut être rouverte.
 *   open()    : la rouvre, au premier plan.
 *   dispose() : la détruit ; elle ne peut plus être rouverte.
 * Pour être prévenu, remplacer :
 *   onClosing() : demandée par close() avant de fermer ; renvoyer false refuse.
 *                 dispose() ne la demande pas : détruire ne se refuse pas.
 *   onClosed()  : appelée une fois la fenêtre fermée, par close() ou dispose().
 */
export class Form extends Control {
    #disposed = false;
    #closing = false;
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

    /** Demandée avant la fermeture par close(). Seul un false explicite refuse : la fenêtre reste ouverte, intacte. */
    onClosing(){ return true; }
    /** Appelée après la fermeture : la fenêtre n'est plus dans Core.controls ni affichée. */
    onClosed(){}

    /**
     * Cache la fenêtre : plus dessinée ni atteinte, son état est gardé.
     * Renvoie true si elle a été fermée, false si onClosing a refusé ou si elle était déjà fermée.
     */
    close(){ return this.#close(true); }
    /** Rouvre la fenêtre, au premier plan. Déjà ouverte : rien. */
    open(){
        if(this.#disposed) throw new Error('Form.open(): the form has been disposed');
        if(Core.controls.includes(this)) return;
        Core.controls.push(this);
        this.Paint.open();
    }
    /**
     * Détruit la fenêtre : elle est fermée, sa surface est libérée, elle ne peut plus être rouverte.
     * Marquée détruite d'abord : un open() appelé depuis onClosed lève une erreur.
     */
    dispose(){
        if(this.#disposed) return;
        this.#disposed = true;
        try{ this.#close(false); }
        finally{ this.Paint.dispose(); }
    }

    /**
     * Ferme la fenêtre ; ask : demander d'abord à onClosing.
     * Un close() appelé depuis onClosing est ignoré (pas de boucle) ; un dispose()
     * appelé depuis onClosing ferme la fenêtre, et le close() en cours n'a plus rien à faire.
     */
    #close(ask){
        if(!Core.controls.includes(this)) return false;
        if(ask){
            if(this.#closing) return false;
            this.#closing = true;
            let accepted;
            try{ accepted = this.onClosing() !== false; }
            finally{ this.#closing = false; }
            if(!accepted) return false;
            if(!Core.controls.includes(this)) return false;
        }
        this.Lineage.release();
        const controls = Core.controls;
        const i = controls.indexOf(this);
        if(i !== -1) controls.splice(i, 1);
        this.Paint.close();
        this.onClosed();
        return true;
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


