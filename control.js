export class Control {
    constructor(){
        this.Geometric = null;
        this.Draw = null;
        this.Lineage = null;
        this.Input = null;
        this.id = "";
        // Deux réglages indépendants, pour les contrôles posés dans une fenêtre :
        //   enabled  : peut-on l'utiliser ? À false, la souris le traverse (input.js), mais il reste dessiné.
        //   visible : le voit-on ? À false, il n'est pas dessiné (draw.js), mais il reste utilisable :
        //             une zone cliquable invisible, par exemple. Pour le cacher et le couper, mettre les deux à false.
        // Une fenêtre (Form) ignore aujourd'hui les deux : elle est toujours dessinée et reçoit toujours la souris.
        //   Ses descendants le sont avec lui : usable dit si un contrôle et tous ceux qui le contiennent sont utilisables.
        this.enabled = true;
        this.visible = true;
        this.canFocus = true;
        // La touche Tab s'arrête-t-elle sur ce contrôle ? Vrai pour les boutons, les listes, les champs de texte…
        this.tabStop = false;
    }
    initialize(){}
    update(){ 
        this.tick();
        this.Lineage.updateChildren();
    }
    tick(){}
    
    get Paint(){ return this.Draw.Paint; }
    get Rectangle(){ return this.Geometric.Rectangle; }
    get Absolute(){ return this.Geometric.Rectangle.Absolute; }
    get Inside(){ return this.Geometric.Rectangle.Inside; }
    get Size(){ return this.Geometric.Rectangle.Size; }
    get Border(){ return this.Geometric.Rectangle.Border; }
    get Transformation(){ return this.Geometric.Transformation; }
    get Move(){ return this.Geometric.Transformation.Move; }
    get Resize(){ return this.Geometric.Transformation.Resize; }
    get Scale(){ return this.Geometric.Transformation.Scale; }
    get Drag(){ return this.Lineage.Drag; }
    get Drop(){ return this.Lineage.Drop; }
    get Mouse(){ return this.Input.Mouse; }
    get Keyboard(){ return this.Input.Keyboard; }
    get Theme(){ return this.Draw.Theme; }
    /** Le thème propre à ce contrôle, créé au premier appel : control.customTheme().background.color = "red". */
    customTheme(){ return this.Draw.customTheme(); }
    setTheme(theme){ this.Draw.setTheme(theme); }

    get canMove(){ return this.Geometric.Transformation.Move.active; }
    set canMove(value){ this.Geometric.Transformation.Move.active = value; }
    get canResize(){ return this.Geometric.Transformation.Resize.active; }
    set canResize(value){ this.Geometric.Transformation.Resize.active = value; }
    get canScale(){ return this.Geometric.Transformation.Scale.active; }
    set canScale(value){ this.Geometric.Transformation.Scale.active = value; }

    get canDrag(){ return this.Lineage.Drag.active; }
    set canDrag(value){ this.Lineage.Drag.active = value; }
    get canDrop(){ return this.Lineage.Drop.active; }
    set canDrop(value){ this.Lineage.Drop.active = value; }

    /** Le bureau (Desktop, core.js) où est la fenêtre de ce contrôle : la souris, le focus… ; null hors de toute fenêtre. */
    get desktop(){ return this.form === null ? null : this.form.desktop; }
    get form(){ return this.Lineage.form; }
    get parent(){ return this.Lineage.parent; }
    get children(){ return this.Lineage.children; }   
    get right(){ return this.Absolute.x + this.Size.width; }
    get bottom(){ return this.Absolute.y + this.Size.height; }

    get clip(){ return this.Draw.clip; }
    set clip(value){ this.Draw.clip = value; }

    /** Peut-on s'en servir ? Faux s'il est désactivé (enabled), ou dans un contrôle qui l'est. Une fenêtre l'est toujours. */
    get usable(){ return this.isForm() || (this.enabled && (this.parent === null || this.parent.usable)); }

    isForm(){ return this.Lineage.form === this; }

    containsMouse(){ return this.Geometric.Rectangle.containsMouse(); }
    contains(x, y){ return this.Geometric.Rectangle.contains(x, y); }
    add(control){ return this.Lineage.add(control); }
    /** Retire un enfant de la liste : un simple déplacement dans l'arbre, qui ne libère rien. Pour supprimer, dispose(). */
    remove(control){ return this.Lineage.remove(control); }
    /**
     * Supprime le contrôle : tout ce qui pointe vers lui ou ses descendants est
     * libéré (focus, survol, bouton du milieu, transformation, glisser-déposer),
     * puis il quitte son parent.
     */
    dispose(){
        this.Lineage.release();
        if(this.parent !== null) this.parent.Lineage.remove(this);
    }
    draw(){ this.Draw.execute(); }

    focus(){
        if( this.canFocus ){ 
            if(this.desktop !== null) this.desktop.focus = this;
            if(this.parent !== null){ this.parent.Lineage.bringToFront(this); }
        } else if( this.parent !== null ){
            this.parent.focus();
        }
    }
}

