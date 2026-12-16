export class Lineage {
    drag = null;
    drop = null;
    #control;
    #children = [];
    #parent = null;
    #form = null;
    #desktop = null; // the desktop of the last window: a removed control may still have the focus there
    #max = -1; // -1: unlimited; 0: no child
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get children(){ return this.#children; }
    get parent(){ return this.#parent; }
    get form(){ return this.#form; }
    get max(){ return this.#max; }
    /** This control is a window (Form): it becomes the window of its whole branch. A window has no parent. */
    becomeForm(){
        if(this.#parent !== null) throw new Error('Lineage.becomeForm(): the control has a parent');
        this.#setForm(this.control);
    }
    unlimited(){ this.#max = -1; }
    none(){ this.#max = 0; }
    /** value: the maximum number of children, -1 for unlimited. The children already there stay, even if there are more. */
    setMax(value){
        if(!Number.isInteger(value) || value < -1) throw new Error('Lineage.setMax(value): value must be an integer >= -1');
        this.#max = value;
    }
    /**
     * Would this control accept this child? With no effect at all: add and the
     * drag and drop ask it before touching anything.
     * Refused: nothing, a window (Form, nobody's child), itself, one of its
     * ancestors (it would be a loop), or no room left (max). A child already there is always accepted.
     */
    accepts(control){
        if(!control) return false;
        if(control.isForm()) return false;
        if(this.isWithin(control)) return false;
        if(control.parent === this.control) return true;
        if(this.max > -1 && this.max <= this.children.length) return false;
        return true;
    }
    add(control){
        if(!this.accepts(control)) return false;
        if(control.parent === this.control) return true;
        if(control.parent) control.parent.lineage.remove(control);

        // A fixed child goes behind the movable ones, but in front of the fixed ones already there.
        const children = this.children;
        const first = control.canMove ? -1 : children.findIndex(child => child.canMove);
        if(first === -1) children.push(control);
        else children.splice(first, 0, control);
        control.lineage.#added(this.control);

        return true;
    }
    remove(control){
        if(!control) return false;
        const children = this.children;
        const i = children.indexOf(control);
        if(i === -1) return false;
        children.splice(i, 1);
        control.lineage.#removed();
        return true;
    }
    /**
     * Called once this control is added to a parent, or removed from its parent. They do nothing:
     * override them to react. Going from one parent to another calls onRemoved, then onAdded.
     * Do not add or remove controls in them: the tree has not finished changing. During an add,
     * onRemoved is called before the control is placed under its new parent.
     */
    onAdded(){}
    onRemoved(){}
    /** This control has just arrived under this parent: its whole branch takes the window of the parent, then it is placed again. */
    #added(parent){
        const form = parent.lineage.form;
        // It changes desktop: the old one must no longer point to it.
        if(form !== null && this.#desktop !== null && this.#desktop !== form.desktop) this.release();
        this.#parent = parent;
        this.#setForm(form);
        // Move.to also places the children, and those their own: a single call is enough for the whole branch.
        this.control.move.parentMove();
        this.onAdded();
    }
    /** This control has just left its parent: no more parent, nor window for its whole branch. */
    #removed(){
        this.#parent = null;
        this.#setForm(null);
        this.onRemoved();
    }
    /** Gives this window (or null) to the control and to all its descendants. */
    #setForm(form){
        this.#form = form;
        if(form !== null) this.#desktop = form.desktop;
        for(let i = 0; i < this.children.length; i++)
            this.children[i].lineage.#setForm(form);
    }

    /**
     * Brings this child to the front: at the end of the list, it is drawn last and reached
     * first by the mouse. Only a child that can be moved (canMove) changes place.
     * The parent does the same under its own, up to the window.
     */
    /** Is this control, or one that contains it, being designed (selecting)? */
    #designed(){
        for(let current = this.control; current !== null && current !== undefined; current = current.parent)
            if(current.selecting === true) return true;
        return false;
    }
    bringToFront(control){
        if(!control) return;
        const children = this.children;
        const i = children.indexOf(control);
        if(i === -1) return;
        // In a control that is being designed (selecting), a click leaves the order alone: it is part of the design.
        if(i < children.length - 1 && control.canMove && !this.#designed()){
            children.splice(i, 1);
            children.push(control);
        }
        if(this.parent !== null) this.parent.lineage.bringToFront(this.control);
        // At the top of the tree: a window that asks for it (Form.raise) comes in front of the others.
        else if(this.control.isForm() && this.control.raise) this.control.toFront();
    }
    /**
     * Releases everything that points to this control or to one of its descendants:
     * the focus (back to null), the hover (with leave), the middle button
     * (with middleUp), the transformation in progress, the drag and drop
     * (the dragged control goes back to its place). Used by Form.close() and
     * Control.dispose(); not by remove(), which only moves.
     */
    release(){
        const desktop = this.#desktop;
        if(desktop === null) return; // never been in a window: nothing points to it
        const mine = control => control !== null && control !== undefined && control.lineage.isWithin(this.control);
        const mouse = desktop.mouse;
        const mousehover = desktop.mousehover;
        const transformation = desktop.transformation;
        const dnd = desktop.dragdrop;

        if(mine(desktop.focus)) desktop.focus = null;
        if(desktop.selected.some(mine)) desktop.select(desktop.selected.filter(control => !mine(control)));
        if(mine(mousehover.control)){
            const hovered = mousehover.control;
            mousehover.control = null;
            mousehover.candidate = null;
            hovered.mouse.leave();
            hovered.notify('mouseLeave');
        }
        if(mine(mouse.leftControl)) mouse.leftControl = null;
        if(mine(mouse.middleControl)){
            const pressed = mouse.middleControl;
            mouse.middleControl = null;
            pressed.mouse.middleUp();
        }
        if(mine(transformation.control)){
            transformation.control = null;
            transformation.button = null;
            transformation.resize = false;
            transformation.lock = false;
        }
        if(mine(dnd.control)) desktop.dragDropManager.restore();
        else if(mine(dnd.target)) dnd.target = null;
    }
    /** Is this control in container? Also true if it is container itself. */
    isWithin(container){
        const parent = this.parent;
        return this.control === container || (parent !== null && parent.lineage.isWithin(container));
    }
    /**
     * The descendants the Tab key stops on, in reading order: from top to bottom, then from left to right.
     * The order of the children will not do: bringToFront changes it on every click. Those of the same control stay together.
     */
    tabStops(){
        const rest = this.children.filter(child => child.visible && child.enabled).sort((a, b) => a.absolute.y - b.absolute.y);
        const stops = [];
        while(rest.length > 0){
            // A row: those that start above the middle of the first one, even a few pixels apart.
            const middle = rest[0].absolute.y + rest[0].size.height / 2;
            const count = Math.max(1, rest.filter(child => child.absolute.y < middle).length);
            const row = rest.splice(0, count).sort((a, b) => a.absolute.x - b.absolute.x);
            for(const child of row){
                if(child.tabStop && child.canFocus) stops.push(child);
                stops.push(...child.lineage.tabStops());
            }
        }
        return stops;
    }
    updateChildren(){
        // A copy: a child that removes itself during its update does not skip the next one.
        const children = this.children.slice();
        for(let i = 0; i < children.length; i++)
            children[i].update();
    }
}
