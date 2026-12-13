export class Control {
    constructor(){
        this.Geometric = null;
        this.Draw = null;
        this.Lineage = null;
        this.Input = null;
        this.id = "";
        // Two independent settings, for the controls placed in a window:
        //   enabled: can it be used? When false, the mouse goes through it (input.js), but it is still drawn.
        //   visible: can it be seen? When false, it is not drawn (draw.js), but it can still be used:
        //             an invisible clickable area, for instance. To hide it and turn it off, set both to false.
        // A window (Form) currently ignores both: it is always drawn and always receives the mouse.
        //   Its descendants are disabled with it: usable says whether a control and everything that contains it can be used.
        this.enabled = true;
        this.visible = true;
        this.canFocus = true;
        // Does the Tab key stop on this control? True for buttons, lists, text fields…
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
    /** The theme of this control alone, created on the first call: control.customTheme().background.color = "red". */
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

    /** The desktop (Desktop, core.js) of this control's window: the mouse, the focus…; null outside any window. */
    get desktop(){ return this.form === null ? null : this.form.desktop; }
    get form(){ return this.Lineage.form; }
    get parent(){ return this.Lineage.parent; }
    get children(){ return this.Lineage.children; }   
    get right(){ return this.Absolute.x + this.Size.width; }
    get bottom(){ return this.Absolute.y + this.Size.height; }

    get clip(){ return this.Draw.clip; }
    set clip(value){ this.Draw.clip = value; }

    /** Can it be used? False if it is disabled (enabled), or inside a control that is. A window always can. */
    get usable(){ return this.isForm() || (this.enabled && (this.parent === null || this.parent.usable)); }

    isForm(){ return this.Lineage.form === this; }

    containsMouse(){ return this.Geometric.Rectangle.containsMouse(); }
    contains(x, y){ return this.Geometric.Rectangle.contains(x, y); }
    add(control){ return this.Lineage.add(control); }
    /** Removes a child from the list: a mere move in the tree, which releases nothing. To delete it, dispose(). */
    remove(control){ return this.Lineage.remove(control); }
    /**
     * Deletes the control: everything that points to it or to its descendants is
     * released (focus, hover, middle button, transformation, drag and drop),
     * then it leaves its parent.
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

