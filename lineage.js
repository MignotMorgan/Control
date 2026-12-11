import { Core } from './core.js';
import { DragDropManager } from './dragdropmanager.js';

export class Lineage {
    constructor(control){
        this.control = control;
        this.Drag = null;
        this.Drop = null;
        this.children = [];
        this.max = -1; // -1 = unlimited; 0 = none;
        this.parent = null;
        this.form = null;
    }
    unlimited(){ this.max = -1; }
    none(){ this.max = 0; }
    get Max(){ return this.max; }
    set Max(value){ this.max = value; }
    get Parent(){ return this.parent; }
    set Parent(value){ this.parent = value; }
    /**
     * Ce contrôle accepterait-il cet enfant ? Sans aucun effet : add et le
     * glisser-déposer le demandent avant de toucher à quoi que ce soit.
     * Refusé : rien, lui-même, un de ses ancêtres (ce serait une boucle),
     * ou plus de place (max). Un enfant déjà là est toujours accepté.
     */
    accepts(control){
        if(!control) return false;
        if(this.isAncestor(control)) return false;
        if(control.parent === this.control) return true;
        if(this.max === 0) return false;
        if(this.max > -1 && this.max <= this.children.length) return false;
        return true;
    }
    add(control){
        if(!this.accepts(control)) return false;
        if(control.parent === this.control) return true;
        if(control.parent) control.parent.Lineage.remove(control);

        control.Lineage.parent = this.control;
        if (control.canMove){ this.children.push(control); }
        else{ this.children.unshift(control); }

        control.Lineage.changedParent();

        return true;
    }
    remove(control){
        if(!control) return false;
        const children = this.children;
        const i = children.indexOf(control);
        if(i === -1) return false;
        children.splice(i, 1);
        control.Lineage.parent = null;
        return true;
    }
    changedParent(){
        this.form = this.Parent.Lineage.form;
        for(let i = 0; i < this.children.length; i++){
            this.children[i].Lineage.form = this.form;
            this.children[i].Lineage.changedParent();
        }
        this.control.Move.parentMove();
        let children = this.children;
        if(children && children.length)
            for(let i = 0; i < children.length; i++)
                children[i].Move.parentMove();
    }

    firstPosition(control){
        if(!control) return;
        const children = this.children;
        let i = children.indexOf(control);
        if(i === -1) return;
        if(i < children.length - 1){
            if(control.canMove){
                children.splice(i, 1);
                children.push(control);
            }
        }
        if(this.parent !== null) this.parent.Lineage.firstPosition(this.control);
    }
    /**
     * Libère tout ce qui pointe vers ce contrôle ou l'un de ses descendants :
     * le focus (remis à null), le survol (avec leave), le bouton du milieu
     * (avec clickMiddleUp), la transformation en cours, le glisser-déposer
     * (le contrôle glissé revient à sa place). Utilisé par Form.close() et
     * Control.dispose() ; pas par remove(), qui ne fait que déplacer.
     */
    release(){
        const mine = control => control !== null && control !== undefined && control.Lineage.isAncestor(this.control);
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
    isAncestor(ancestor){
        const control = this.control;
        const parent = control.parent;
        if(control === ancestor){return true ;}
        else if (parent){ return parent.Lineage.isAncestor(ancestor); }
        else { return false; }
    }
    updateChildren(){
        const children = this.children;
        if(children && children.length > 0)
            for(let i = 0; i < children.length; i++)
                children[i].update();
    }
}
