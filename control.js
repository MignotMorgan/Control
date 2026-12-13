import { arrange } from './layout.js';
import { Events } from './events.js';

export class Control {
    #events = null; // created when first asked for
    constructor(){
        this.geometric = null;
        this.drawing = null;
        this.lineage = null;
        this.input = null;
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
        // Its place in its parent, which then sizes it: 'none', 'top', 'bottom', 'left', 'right' or 'fill' (layout.js).
        this.dock = 'none';
        // The smallest size the user can give it, with the mouse, a finger or a splitter. Never less than what it takes
        // to grab its edges. A size written by the code (resize.to, the docking) is not held back.
        this.minWidth = 0;
        this.minHeight = 0;
        // The largest size the user can give it, in the same way. Under the smallest, the smallest wins.
        this.maxWidth = Infinity;
        this.maxHeight = Infinity;
        // The menu of the right click: a ControlMenu, or anything that has show(x, y), x and y in the page. It serves
        // this control and what it contains, down to a control that has its own. Opened when the desktop is in use,
        // not while it is edited (desktop.editing). A control that hears the event contextMenu needs no menu here:
        // its listener gives one, event.menu.
        this.contextMenu = null;
    }
    /** The user moved the control: called at each step of the move, with its place before: { x, y }. To override; nothing by default. */
    onMove(before){}
    /** The user resized the control: called at each step, with its size before: { width, height }. To override; nothing by default. */
    onResize(before){}

    /** The listeners of this control (events.js): control.events.on('click', control => …). */
    get events(){ return this.#events ??= new Events(this); }
    /**
     * Tells an event: calls the method of the control (notify('click') calls onClick()), then its listeners with
     * the control and the same values. Returns what the method returned. The listeners are called even if the
     * method throws; the first error is thrown again at the end.
     */
    /** Does anything hear this event: a method of the control (onClick) or a listener? Saves preparing what nobody reads. */
    hears(name){
        return (this.#events !== null && this.#events.count(name) > 0) || typeof this[Events.method(name)] === 'function';
    }
    notify(name, ...values){
        Events.check(name);
        const method = this[Events.method(name)];
        if(this.#events === null || this.#events.count(name) === 0) return typeof method === 'function' ? method.apply(this, values) : undefined;
        let result, failed = false, error = null;
        try{ if(typeof method === 'function') result = method.apply(this, values); }
        catch(caught){ failed = true; error = caught; }
        try{ this.#events.emit(name, ...values); }
        catch(caught){ if(!failed){ failed = true; error = caught; } }
        if(failed) throw error;
        return result;
    }
    initialize(){}
    update(){ 
        this.tick();
        this.arrange();
        this.lineage.updateChildren();
    }
    tick(){}
    /** Places the docked children (dock). Called at each frame, before they are updated. */
    arrange(){ arrange(this); }
    
    get paint(){ return this.drawing.paint; }
    get rectangle(){ return this.geometric.rectangle; }
    get absolute(){ return this.geometric.rectangle.absolute; }
    get inside(){ return this.geometric.rectangle.inside; }
    get size(){ return this.geometric.rectangle.size; }
    get border(){ return this.geometric.rectangle.border; }
    get transformation(){ return this.geometric.transformation; }
    get move(){ return this.geometric.transformation.move; }
    get resize(){ return this.geometric.transformation.resize; }
    get scale(){ return this.geometric.transformation.scale; }
    get drag(){ return this.lineage.drag; }
    get drop(){ return this.lineage.drop; }
    get mouse(){ return this.input.mouse; }
    get keyboard(){ return this.input.keyboard; }
    get theme(){ return this.drawing.theme; }
    /** The theme of this control alone, created on the first call: control.customTheme().background.color = "red". */
    customTheme(){ return this.drawing.customTheme(); }
    setTheme(theme){ this.drawing.setTheme(theme); }

    get canMove(){ return this.geometric.transformation.move.active; }
    set canMove(value){ this.geometric.transformation.move.active = value; }
    get canResize(){ return this.geometric.transformation.resize.active; }
    set canResize(value){ this.geometric.transformation.resize.active = value; }
    get canScale(){ return this.geometric.transformation.scale.active; }
    set canScale(value){ this.geometric.transformation.scale.active = value; }

    get canDrag(){ return this.lineage.drag.active; }
    set canDrag(value){ this.lineage.drag.active = value; }
    get canDrop(){ return this.lineage.drop.active; }
    set canDrop(value){ this.lineage.drop.active = value; }

    /** The desktop (Desktop, core.js) of this control's window: the mouse, the focus…; null outside any window. */
    get desktop(){ return this.form === null ? null : this.form.desktop; }
    get form(){ return this.lineage.form; }
    get parent(){ return this.lineage.parent; }
    get children(){ return this.lineage.children; }   
    get right(){ return this.absolute.x + this.size.width; }
    get bottom(){ return this.absolute.y + this.size.height; }

    get clip(){ return this.drawing.clip; }
    set clip(value){ this.drawing.clip = value; }

    /** Can it be used? False if it is disabled (enabled), or inside a control that is. A window always can. */
    get usable(){ return this.isForm() || (this.enabled && (this.parent === null || this.parent.usable)); }

    isForm(){ return this.lineage.form === this; }

    containsMouse(){ return this.geometric.rectangle.containsMouse(); }
    contains(x, y){ return this.geometric.rectangle.contains(x, y); }
    add(control){ return this.lineage.add(control); }
    /** Removes a child from the list: a mere move in the tree, which releases nothing. To delete it, dispose(). */
    remove(control){ return this.lineage.remove(control); }
    /**
     * Deletes the control: everything that points to it or to its descendants is
     * released (focus, hover, middle button, transformation, drag and drop),
     * then it leaves its parent.
     */
    dispose(){
        this.lineage.release();
        if(this.parent !== null) this.parent.lineage.remove(this);
    }
    draw(){ this.drawing.execute(); }

    focus(){
        if( this.canFocus ){ 
            if(this.desktop !== null) this.desktop.focus = this;
            if(this.parent !== null){ this.parent.lineage.bringToFront(this); }
        } else if( this.parent !== null ){
            this.parent.focus();
        }
    }
}

