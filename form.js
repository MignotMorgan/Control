import { Control } from './control.js';
import { Core } from './core.js';
import { Draw } from './draw.js';
import { Move, Resize, Scale } from './transformation.js';
import { Point } from './geometric.js';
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
    #desktop;
    #disposed = false;
    #closing = false;
    /** desktop : le bureau où s'ouvre la fenêtre ; elle y reste toute sa vie. */
    constructor(desktop = Core){
        super();
        this.#desktop = desktop;
    }
    get desktop(){ return this.#desktop; }
    initialize(){
        super.initialize();
        this.Lineage.becomeForm();
        // En dernier : la fenêtre a toutes ses pièces, elle peut être dessinée.
        this.desktop.controls.push(this);
    }    

    /** Demandée avant la fermeture par close(). Seul un false explicite refuse : la fenêtre reste ouverte, intacte. */
    onClosing(){ return true; }
    /** Appelée après la fermeture : la fenêtre n'est plus dans desktop.controls ni affichée. */
    onClosed(){}

    /**
     * Cache la fenêtre : plus dessinée ni atteinte, son état est gardé.
     * Renvoie true si elle a été fermée, false si onClosing a refusé ou si elle était déjà fermée.
     */
    close(){ return this.#close(true); }
    /** Rouvre la fenêtre, au premier plan. Déjà ouverte : rien. */
    open(){
        if(this.#disposed) throw new Error('Form.open(): the form has been disposed');
        if(this.desktop.controls.includes(this)) return;
        this.desktop.controls.push(this);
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

        // Même minimum que Resize.toMouse : une fenêtre trop petite ne pourrait plus être saisie.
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
    /** desktop : le bureau des fenêtres créées par cette fabrique. */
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


