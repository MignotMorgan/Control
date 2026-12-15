import { arrange } from './layout.js';
import { Events } from './events.js';
import { Actions } from './actions.js';
import { Themes } from './theme.js';

/** Do these two values write the same JSON? */
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** boolean, number, string, array, object or null: what a value is, in the words of JSON. */
const kind = value => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

export class Control {
    #events = null; // created when first asked for
    #defaults = null; // its state when its factory created it
    #shown = null; // what it and the value it shows were when last compared: { name, stored, mine }
    /** The name of its kind, given by its factory (Factory.type); null: it is not written in JSON. */
    type = null;
    /** Created by its parent, which creates it again by itself (the scroll bar of a list): not written in JSON. */
    owned = false;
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
        // Is what it contains being designed? While the desktop is edited, a left click on it or on a control inside
        // it selects that control (desktop.selection) and never uses it: put the desktop in use to try it. A click
        // does not bring a control in front of the others either: their order is part of the design.
        // False by default; an editor sets it on the window it builds. Not written in JSON.
        this.selecting = false;
        // The action each of its events calls, by its name: { click: 'startGame' } (actions.js). Called after the
        // method of the control and its listeners. Written in JSON, which is what it is for: a function is not.
        // With a text the action receives: { click: { action: 'openScreen', value: 'options' } }.
        this.actions = {};
        // The value of the program this control shows, by its name (values.js): "music". It takes it when its
        // screen opens and when it changes, and gives it when the user changes the control. "": none. Written in
        // JSON. Only for a control that has something to show: its class says in which property (valueKey).
        this.shows = "";
        // The property that holds what the control shows: 'checked' for a check box, 'text' for a text field,
        // 'value', 'selectedIndex'… null: it shows nothing of the kind. A class of your own sets it in its
        // constructor: this.valueKey = 'value'.
        this.valueKey = null;
    }
    /** The action this event calls: { action, value }, or null. */
    #action(name){
        const actions = this.actions;
        if(actions === null || typeof actions !== 'object') return null;
        return Actions.named(actions[name]);
    }
    /** The user moved the control: called at each step of the move, with its place before: { x, y }. To override; nothing by default. */
    onMove(before){}
    /** The user resized the control: called at each step, with its size before: { width, height }. To override; nothing by default. */
    onResize(before){}

    /** The listeners of this control (events.js): control.events.on('click', control => …). */
    get events(){ return this.#events ??= new Events(this); }
    /**
     * Tells an event: calls the method of the control (notify('click') calls onClick()), then its listeners with
     * the control and the same values, then the action named for this event (actions), with the control, the value
     * the screen gives it (undefined if none) and the same values. Returns what the method
     * returned. The listeners and the action are called even if the method throws; the first error is thrown again
     * at the end.
     */
    /** Does anything hear this event: a method of the control (onClick), a listener or an action? Saves preparing what nobody reads. */
    hears(name){
        return (this.#events !== null && this.#events.count(name) > 0) || typeof this[Events.method(name)] === 'function' || this.#action(name) !== null;
    }
    notify(name, ...values){
        Events.check(name);
        const method = this[Events.method(name)];
        const action = this.#action(name);
        const listened = this.#events !== null && this.#events.count(name) > 0;
        if(!listened && action === null) return typeof method === 'function' ? method.apply(this, values) : undefined;
        let result, failed = false, error = null;
        try{ if(typeof method === 'function') result = method.apply(this, values); }
        catch(caught){ failed = true; error = caught; }
        try{ if(listened) this.#events.emit(name, ...values); }
        catch(caught){ if(!failed){ failed = true; error = caught; } }
        try{ if(action !== null) Actions.run(action.action, this, action.value, ...values); }
        catch(caught){ if(!failed){ failed = true; error = caught; } }
        if(failed) throw error;
        return result;
    }
    /** The first control with this id among this one and what it contains, or null. */
    find(id){
        if(this.id === id) return this;
        for(const child of this.children){
            const found = child.find(id);
            if(found !== null) return found;
        }
        return null;
    }

    initialize(){}
    /** What this control gives to the value it shows: its property valueKey. To override; undefined: it gives nothing (a label only shows). */
    shownValue(){ return this.valueKey === null ? undefined : this[this.valueKey]; }
    /** Takes the value it shows. To override; by default it is written in valueKey if it is of the same kind (a text is not written in a number). */
    showValue(value){
        if(this.valueKey !== null && typeof value === typeof this[this.valueKey]) this[this.valueKey] = value;
    }
    /** Is the control being designed: in a control that selects, on a desktop that is edited? It then keeps what was drawn. */
    get designed(){
        if(!this.desktop.editing) return false;
        for(let current = this; current !== null; current = current.parent)
            if(current.selecting === true) return true;
        return false;
    }
    /**
     * At each frame: the control and the value it shows (shows) are compared with what they were. The value
     * changed: the control takes it. The control changed: the value takes it. The first time, the value wins if
     * there is one; otherwise the control gives what was drawn.
     */
    #follow(){
        const name = this.shows;
        if(typeof name !== 'string' || name === '' || this.valueKey === null || this.desktop === null || this.designed){ this.#shown = null; return; }
        const values = this.desktop.values;
        const first = this.#shown === null || this.#shown.name !== name;
        const stored = values.get(name);
        if(stored !== undefined && (first || !Object.is(stored, this.#shown.stored))){
            this.showValue(stored);
            this.#shown = { name, stored, mine: this.shownValue() };
            return;
        }
        const mine = this.shownValue();
        if(first) this.#shown = { name, stored, mine: undefined };
        if(Object.is(mine, this.#shown.mine)) return;
        this.#shown.mine = mine;
        if(typeof mine === 'string' || typeof mine === 'boolean' || (typeof mine === 'number' && Number.isFinite(mine))){
            values.set(name, mine);
            this.#shown.stored = mine;
        }
    }
    /**
     * Now, without waiting for the next frame: this control and all it contains take the values they show, or give
     * what was drawn. A screen calls it when it opens (screens.js), so that a screen left before its first frame
     * has given its values all the same.
     */
    followValues(){
        this.#follow();
        for(const child of this.children.slice()) child.followValues();
    }
    update(){ 
        this.#follow();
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
    // === JSON ===
    // A control writes itself as plain values, and its children with it: control.write(), or
    // Controls.toJSON(control) for a file with its version; Controls.fromJSON(json) creates it again (serialize.js).
    // Functions are not written (onClick, listeners): after reading, find each control by its id, control.find(id),
    // and connect them again.

    /**
     * What is written beside the place, the size and the children: { name: value }, in plain JSON values. A class
     * adds its own: writeState(){ return { ...super.writeState(), text: this.text }; }. A value left undefined is
     * not written. Only what changed since the factory created the control ends in the JSON.
     */
    writeState(){
        return {
            id: this.id, enabled: this.enabled, visible: this.visible, canFocus: this.canFocus, tabStop: this.tabStop, dock: this.dock,
            minWidth: this.minWidth, minHeight: this.minHeight,
            // JSON has no infinity: null stands for "no limit".
            maxWidth: this.maxWidth === Infinity ? null : this.maxWidth, maxHeight: this.maxHeight === Infinity ? null : this.maxHeight,
            canMove: this.canMove, canResize: this.canResize, canScale: this.canScale, canDrag: this.canDrag, canDrop: this.canDrop, clip: this.clip,
            shows: this.shows,
            actions: Object.fromEntries(Object.entries(this.actions ?? {}).map(([name, action]) => [name, action !== null && typeof action === 'object' ? { ...action } : action]))
        };
    }
    /**
     * Takes back what writeState gave: each value present in state is written in the property of the same name.
     * A value of another kind than the one the control has (a text for a number) is refused. A class reads what
     * needs more than that before calling super.readState with the rest. create(json) creates a control from
     * its JSON: for those a class keeps elsewhere than in its children (the pages of tabs).
     */
    readState(state, create){
        // The actions: an event that exists, and the name of an action, alone or with a value. The control keeps its own copy.
        if('actions' in state && state.actions !== undefined){
            const actions = state.actions;
            if(kind(actions) !== 'object') throw new TypeError('Control.readState: "actions" must be an object: { click: "name of the action" }');
            for(const [name, action] of Object.entries(actions)){
                if(!Events.has(name)) throw new TypeError(`Control.readState: "actions" names the unknown event "${name}"`);
                if(typeof action === 'string') continue;
                if(kind(action) !== 'object' || typeof action.action !== 'string')
                    throw new TypeError(`Control.readState: the action of "${name}" must be a text, the name of the action, or { action: "name", value: "text" }`);
                if(action.value !== undefined && typeof action.value !== 'string') throw new TypeError(`Control.readState: the value of the action of "${name}" must be a text`);
                const unknown = Object.keys(action).find(key => key !== 'action' && key !== 'value');
                if(unknown !== undefined) throw new TypeError(`Control.readState: the action of "${name}" has the unknown key "${unknown}"`);
            }
            state = { ...state, actions: Object.fromEntries(Object.entries(actions).map(([name, action]) => [name, typeof action === 'string' ? action : { ...action }])) };
        }
        const current = this.writeState();
        for(const key of Object.keys(current)){
            if(!(key in state)) continue;
            let value = state[key];
            const expected = kind(current[key]), given = kind(value);
            if(current[key] !== undefined && expected !== 'null' && given !== 'null' && expected !== given)
                throw new TypeError(`Control.readState: "${key}" must be ${expected === 'array' || expected === 'object' ? 'an ' + expected : 'a ' + expected}, not ${given}`);
            if((key === 'maxWidth' || key === 'maxHeight') && value === null) value = Infinity;
            this[key] = value;
        }
    }
    /**
     * The values of writeState that are chosen among a few texts: { name: ['one', 'two'] }. An editor then offers a
     * list instead of a field. A class adds its own: stateChoices(){ return { ...super.stateChoices(), … }; }.
     */
    stateChoices(){ return {}; }
    /** Called by the factory once the control is created: its state at that moment is what write() leaves out. */
    noteDefaults(){ this.#defaults = this.writeState(); }
    /**
     * The control in plain JSON values: its type, its place in its parent (in the page, for a window), its size,
     * its borders, what changed since its creation, its theme if it is not the default one, and its children.
     */
    write(){
        if(typeof this.type !== 'string') throw new Error('Control.write: this control' + (this.id ? ' ("' + this.id + '")' : '') + ' has no type: its factory gives none (Factory.type)');
        const border = this.border;
        const json = { type: this.type, ...this.writePlace(), border: [border.top, border.right, border.bottom, border.left] };
        const state = this.writeState(), defaults = this.#defaults ?? {};
        for(const key of Object.keys(state))
            if(state[key] !== undefined && !same(state[key], defaults[key])) json[key] = state[key];
        const theme = this.drawing.theme;
        if(theme.customized) json.theme = theme.toJSON();
        else if(theme !== Themes.default) json.themeName = theme.name;
        const children = this.writeChildren();
        if(children.length > 0) json.children = children;
        return json;
    }
    /**
     * What JSON.stringify(control) writes: the same as write(). A class may give toJSON another meaning (the rich
     * text writes its document): write() is the one that always writes the control.
     */
    toJSON(){ return this.write(); }
    /** { x, y, width, height }: where it is and its size, as its factory takes them. */
    writePlace(){ return { x: this.inside.x, y: this.inside.y, width: this.size.width, height: this.size.height }; }
    /** The JSON of the children that are written: not those their parent creates itself (owned). */
    writeChildren(){ return this.children.filter(child => !child.owned).map(child => child.write()); }

}

