import { DragDropManager } from './dragdropmanager.js';
import { Events } from './events.js';
import { Values } from './values.js';
import { nudge } from './transformation.js';

// The initial state of a desktop: when it is created, and after reset().
// middleControl: the control that received the press of the middle button; the drag and the release go to it.
// leftControl: the control that received the press of the left button, null if the press is abandoned; released on it, it is a click.
// swallowed: the left press only selected a control (control.selecting): its release does nothing.
// rightControl: the same for the right button; released on it, it asks for the menu of the control (contextMenu).
const initialMouse = () => ({ x:0, y:0, downTime:Date.now(), upTime:Date.now(), duration:0, left:false, middle:false, right:false, middleControl:null, leftControl:null, rightControl:null, swallowed:false });
const initialMousehover = () => ({ control:null, candidate:null });
const initialModifiers = () => ({ shift:false, ctrl:false, alt:false, meta:false, capslock:false, keyCode:0, key:"", shortcut:"", repeat:false });
// control: the control being dragged, or the one the carried data comes from; null for a drop coming from the host.
// moves: the control follows the mouse and will change parent; false: it stays, and carries payload (text: its label).
// accepted: would the target under the mouse take the drop? vetoed: a listener of dragEnter or dragOver refused it.
// blocked: a listener of dragStart refused this press: it will not become a drag.
const initialDragdrop = () => ({ armed:false, dragging:false, control:null, parent:null, target:null, srcX:0, srcY:0, startX:0, startY:0, offsetX:0, offsetY:0,
    moves:true, payload:null, text:"", accepted:false, vetoed:false, blocked:false, data:{ text:"", files: null } });
// grip: the thickness of the edge that is grabbed to resize; touchGrip: the same for a long press.
// grabX, grabY: the distance between the finger and the grabbed edge, kept during the gesture; 0 with the mouse.
// button: the button that started the move or the resize, 'left' or 'right'; its release ends it.
// origin: the place and the size of the control when it was grabbed; Escape gives them back.
// keep: what the user must leave of a window inside the area of the host, in pixels, so that it can be grabbed again; 0: no limit.
const initialTransformation = () => ({ control:null, offsetX:0, offsetY:0, grabX:0, grabY:0, resize:false, button:null, origin:null, grip:5, touchGrip:20, keep:40, left:false, top:false, right:false, bottom:false, lock:false });

/**
 * A desktop: windows, and what they share (the mouse, the focus, the keyboard, the drag and drop,
 * the transformation in progress). Two desktops share nothing: each has its own windows and focus.
 * A window is given its desktop when it is created, new FactoryForm(desktop), and its controls read it
 * through control.desktop.
 */
export class Desktop {
    /** The element of the page where the windows are shown, chosen by start() (browser.js); null: the whole page. */
    container = null;
    /** The values of the program, by their names (values.js): what the controls that name one show (control.shows). */
    values = new Values();
    /**
     * What decides where a control goes while the mouse moves or resizes it, or null: an object with
     * move(control, x, y), which returns { x, y }, edge(control, axis, value), which returns the place of the edge
     * that is pulled, and guides(form), the lines to draw meanwhile. The screen editor sets one (Editor/snap.js).
     */
    snap = null;
    /**
     * The rectangle the user draws on the window being designed, or in a panel of it, to select what it touches: { form, x, y, width,
     * height }, in the coordinates of the form (those of control.absolute), or null. Shown by the form.
     */
    marquee = null;
    dragDropManager = new DragDropManager(this);
    /**
     * Where the windows can be shown: { x, y, width, height }, or null if the host does not tell.
     * The host replaces this method (browser.js). A maximised window fills this area.
     */
    area(){ return null; }
    /**
     * The modal window nearest the front (form.modal = true), or null. While it is open, the mouse and the keyboard
     * only go to it and to the windows in front of it.
     */
    get modal(){
        const controls = this.#controls;
        for(let i = controls.length - 1; i >= 0; i--)
            if(controls[i].modal === true) return controls[i];
        return null;
    }
    /** Is this window behind a modal one? It then receives neither the mouse nor the keyboard. */
    blocks(form){
        const controls = this.#controls;
        const i = controls.indexOf(form);
        if(i === -1) return false;
        for(let j = controls.length - 1; j > i; j--)
            if(controls[j].modal === true) return true;
        return false;
    }
    /** The menu open over everything (ControlMenu), or null: a press outside it closes it, and goes no further. */
    popup = null;
    /**
     * The two modes of a desktop, which share the right button (and the long press of a finger):
     *   - true, editing: it moves and resizes the controls that allow it (canMove, canResize). The one who builds
     *     the screen arranges it.
     *   - false, use: it moves nothing, and opens the menu of the control (control.contextMenu). The Menu key and
     *     Shift+F10 open the menu of the control that has the focus.
     * In both, a window (ControlWindow) is moved by its title bar and resized by its edges, with the left button.
     */
    editing = true;
    /**
     * The shortcuts of the program itself, which belong to no control: a function that receives the keys
     * { key, shift, ctrl, alt, meta } and returns what to do, a function, or null. Asked for a key that neither the
     * control that has the focus nor a menu of its window uses, and not while a modal window waits.
     *     desktop.shortcut = keys => keys.ctrl && keys.key === 'z' ? undo : null;
     */
    shortcut = null;
    /**
     * The listeners of the desktop: desktop.events.on('select', (desktop, control, before) => …) is told when the
     * selected control changes, and on('remove', (desktop, control, event) => …) before the Delete key removes it.
     */
    events = new Events(this);
    // The controls selected together, the main one last.
    #selected = [];
    /**
     * The control selected to be designed, or null: the main one, when several are (selected). A left click selects
     * a control inside a control whose selecting is true, while the desktop is edited; the code can select any
     * control. Setting it selects this control alone. The one that loses the selection tells deselect, the one that
     * takes it tells select, then the desktop tells select.
     * The selected controls are outlined. While no control has the focus, the arrows move them, the Delete key
     * removes them, and Escape selects nothing.
     */
    get selection(){ return this.#selected.at(-1) ?? null; }
    set selection(value){ this.select(value === null || value === undefined ? [] : [value]); }
    /**
     * The controls selected together, the main one (selection) last: a copy. Ctrl+click (Cmd+click on a Mac) adds
     * one, or takes it out, while the desktop is edited.
     */
    get selected(){ return this.#selected.slice(); }
    /**
     * Selects these controls together; the last one is the main one. While the desktop is edited, the others follow
     * the main one when the user moves it. Those that leave the selection tell deselect, those that enter it tell
     * select, then the desktop tells select, with the main control and the one before.
     */
    select(controls){
        const list = [...new Set(controls.filter(control => control !== null && control !== undefined))];
        const before = this.#selected, main = this.selection;
        if(list.length === before.length && list.every((control, index) => control === before[index])) return;
        this.#selected = list;
        this.#follow(list.at(-1) ?? null, main);
        for(const control of before) if(!this.#selected.includes(control)) control.notify('deselect');
        for(const control of list) if(this.#selected.includes(control) && !before.includes(control)) control.notify('select');
        if(this.#selected === list) this.events.emit('select', this.selection, main);
    }
    /** Ctrl+click: adds this control to the selection, as the main one, or takes it out if it is in. */
    toggleSelected(control){
        const list = this.#selected;
        this.select(list.includes(control) ? list.filter(one => one !== control) : [...list, control]);
    }
    /** The others follow the main control when the user moves it, by the same distance. */
    #following = null;
    #followed = null;
    #follow(main, before){
        if(main === this.#followed) return;
        if(this.#followed !== null) this.#followed.events.off('move', this.#following);
        this.#followed = main;
        if(main === null) return;
        this.#following ??= (sender, from) => {
            if(!this.editing || this.#apart > 0 || this.#selected.length < 2 || sender !== this.selection) return;
            const dx = sender.inside.x - from.x, dy = sender.inside.y - from.y;
            if(dx === 0 && dy === 0) return;
            for(const control of Desktop.outermost(this.#selected))
                if(control !== sender && control.canMove && !sender.lineage.isWithin(control) && !control.lineage.isWithin(sender)) nudge(control, dx, dy);
        };
        main.events.on('move', this.#following);
    }
    /**
     * Runs action while the selected controls do not follow the main one: each one is moved on its own (lining
     * them up, Editor/align.js). Returns what action returns.
     */
    apart(action){
        this.#apart++;
        try{ return action(); }
        finally{ this.#apart--; }
    }
    #apart = 0;
    /** Of these controls, those that are inside none of the others: what moves, or is removed, for them all. */
    static outermost(controls){
        return controls.filter(control => !controls.some(other => other !== control && control.lineage.isWithin(other)));
    }
    #version = "1.0.0";
    #controls = [];
    #mouse = initialMouse();
    #mousehover = initialMousehover();
    #modifiers = initialModifiers();
    #dragdrop = initialDragdrop();
    #transformation = initialTransformation();
    #focus = null;

    #DRAG_ACTIVATION = 6;
    #AUTOSCROLL = 20;
    #AUTOSCROLL_SPEED = 0.5;

    get version(){ return this.#version; }
    get controls(){ return this.#controls; }
    get mouse(){ return this.#mouse; }
    get mousehover(){ return this.#mousehover; }
    get modifiers(){ return this.#modifiers; }
    get dragdrop(){ return this.#dragdrop; }
    get transformation(){ return this.#transformation; }
    get focus(){ return this.#focus; }
    /** Gives the focus to this control, or to none (null). The one that loses it tells blur, the one that takes it focus. */
    set focus(value){
        const before = this.#focus;
        if(before === value) return;
        let taken = false;
        if(before !== null && typeof before.hears === 'function' && before.hears('blur')){
            // Nobody has the focus while blur is told: a listener may give it to another control, which then keeps it.
            this.#focus = null;
            try{ before.notify('blur'); }
            finally{
                taken = this.#focus !== null;
                if(!taken) this.#focus = value;
            }
        }
        else this.#focus = value;
        if(!taken && value !== null && typeof value.hears === 'function' && value.hears('focus')) value.notify('focus');
    }

    /**
     * Puts the whole state back to its start, as if nothing had been created or touched. Mostly for tests.
     * The windows are forgotten, not destroyed: none of their methods is called and their
     * surface stays in place. To destroy them, call their dispose() first.
     */
    reset(){
        this.#controls.length = 0;
        Object.assign(this.#mouse, initialMouse());
        Object.assign(this.#mousehover, initialMousehover());
        Object.assign(this.#modifiers, initialModifiers());
        Object.assign(this.#dragdrop, initialDragdrop());
        this.dragDropManager.label = null;
        Object.assign(this.#transformation, initialTransformation());
        this.#focus = null;
        this.#selected = [];
        this.#follow(null, null);
        this.shortcut = null;
        this.events.clear();
        this.popup = null;
        this.editing = true;
        this.values = new Values();
        this.snap = null;
        this.marquee = null;
    }

    get DRAG_ACTIVATION(){ return this.#DRAG_ACTIVATION; }
    get AUTOSCROLL(){ return this.#AUTOSCROLL; }
    get AUTOSCROLL_SPEED(){ return this.#AUTOSCROLL_SPEED; }
}

/** The default desktop: the one of the windows created without naming any, new FactoryForm(). */
export const Core = new Desktop();
