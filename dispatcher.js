import { Core, Desktop } from './core.js';
import { byUser, putBack, nudge } from './transformation.js';

/**
 * The dispatcher: what Control does with a mouse, a keyboard and a frame.
 *
 * It knows no browser. browser.js (the adapter) listens to the host,
 * translates each event into one of the calls below, and applies the answer
 * (cancel what the browser would do, change the cursor). Another host
 * (mobile, application) only has to provide its own adapter.
 *
 * Conventions of Control:
 *   - x, y: position from the corner of what contains the windows: the page, or one of its elements
 *     (the adapter adds the scrolling);
 *   - a finger or a pen touching the screen acts as the left button; after a long press, as the right one (longPress);
 *   - while the desktop is edited, a left click in a control that is being designed (control.selecting) selects
 *     instead of using; the arrows, Delete and Escape then act on the selected control (desktop.selection);
 *   - the right button moves and resizes while the desktop is edited (desktop.editing); otherwise it opens the menu
 *     of the control (control.contextMenu), and so do the Menu key and Shift+F10;
 *   - button: 'left', 'middle', 'right', or 'other' for any other button, which does nothing;
 *   - buttons: the buttons held, 1 left + 2 right + 4 middle, or null if the host does not tell.
 *
 * A "text field" is the control that has the focus, if it has the methods insertAtCursor(text) and
 * paste(text). Two optional methods are read if the control has them:
 *   - acceptsKey(keys) on the text field: true if it uses the key;
 *   - mouseCursor() on the hovered control: the cursor to show ('text', 'default'...).
 */
export class Dispatcher {
    #desktop;           // the desktop this dispatcher serves (core.js)
    #outside = true;    // the mouse is outside every control, and the cursor was given back to the host

    #touching = false;  // a long press is starting: the edges are grabbed from further away

    constructor(desktop = Core){ this.#desktop = desktop; }
    get desktop(){ return this.#desktop; }

    // === MOUSE, FINGER OR PEN ===

    /**
     * The mouse moves. A lost release is made up for first, then the hover,
     * the move or the resize in progress are updated.
     * Returns the cursor to show; "": give the cursor back to the host, the mouse has just left
     * the controls; null: do not change it.
     */
    pointerMove(x, y, buttons){
        if(buttons !== null) this.#releaseLost(buttons);
        return this.#move(x, y);
    }

    /**
     * A button is pressed at (x, y). The hover is computed again first: a control that appeared under a still
     * mouse, or a touch with no move before it, does receive the press. Without a position, the one of the last
     * move is used. A button other than the three known ones ('other') does nothing.
     * Returns true if what the host would do must be cancelled (the automatic
     * scrolling of the middle button, in a browser).
     */
    pointerDown(button, x = null, y = null){
        const mouse = this.#desktop.mouse;
        if(button !== 'left' && button !== 'middle' && button !== 'right') return false;
        if( x != null && y != null ) this.#move(x, y);
        mouse.downTime = Date.now();
        if (button === 'left') mouse.left = true;
        if (button === 'middle') mouse.middle = true;
        if (button === 'right') mouse.right = true;

        // A press outside the open menu closes it, and does nothing else.
        if(this.#dismissPopup()) return button === 'middle';
        if (button === 'middle'){
            this.#downMiddle();
            return true;
        }
        if (button === 'right') this.#downRight();
        else this.#downLeft();
        return false;
    }

    /** A button is released at (x, y); without a position, the one of the last move is used. */
    pointerUp(button, x = null, y = null){
        const mouse = this.#desktop.mouse;
        if(button !== 'left' && button !== 'middle' && button !== 'right') return;
        if( x != null && y != null ) this.#move(x, y);
        mouse.upTime = Date.now();
        mouse.duration = mouse.upTime - mouse.downTime;
        if (button === 'left') mouse.left = false;
        if (button === 'middle') mouse.middle = false;
        if (button === 'right') mouse.right = false;

        if (button === 'middle'){ this.#upMiddle(); return; }
        if (button === 'right') this.#upRight();
        else this.#upLeft();
    }

    /**
     * The finger stayed down without moving: it lets go of the left button and holds the right one, which moves and
     * resizes. The edges are then grabbed from further away (desktop.transformation.touchGrip).
     * When the desktop is not edited, it only moves and resizes what the left button does (the title bar and the
     * edges of a window); elsewhere, lifting the finger opens the menu of the control.
     * Returns false if nothing changed: no control under the finger, or a control already being dragged. Otherwise true:
     * until the end of the gesture, the host reports the right button instead of the left one.
     */
    longPress(){
        const mouse = this.#desktop.mouse;
        const transformation = this.#desktop.transformation;
        if(!mouse.left || this.#desktop.mousehover.control === null || this.#desktop.dragdrop.dragging) return false;
        this.#abandonLeft();
        this.#touching = true;
        try{ this.pointerDown('right', mouse.x, mouse.y); }
        finally{ this.#touching = false; }
        // The grabbed edge keeps its distance to the finger: it does not jump under it.
        const control = transformation.control;
        if(control !== null && transformation.resize){
            const x = control.form.inside.x + control.absolute.x;
            const y = control.form.inside.y + control.absolute.y;
            if(transformation.left) transformation.grabX = mouse.x - x;
            if(transformation.right) transformation.grabX = mouse.x - x - control.size.width;
            if(transformation.top) transformation.grabY = mouse.y - y;
            if(transformation.bottom) transformation.grabY = mouse.y - y - control.size.height;
        }
        return true;
    }

    /** The host interrupted the gesture: everything is released, with neither click nor drop. A dragged control goes back to its place. */
    pointerCancel(){
        this.#endMarquee(true);
        this.#abandonLeft();
        this.#releaseLost(0);
    }

    /** The pointer is nowhere any more (a lifted finger): the hovered control no longer is. */
    pointerLeave(){
        const mousehover = this.#desktop.mousehover;
        const left = mousehover.control;
        mousehover.control = null;
        mousehover.candidate = null;
        if(left !== null){
            left.mouse.leave();
            left.notify('mouseLeave');
        }
    }

    /**
     * The wheel, already turned into a distance (dx, dy). It goes to the hovered
     * control, and to nobody outside every control: the page then scrolls.
     * Returns true if the control used it: the page must not scroll.
     */
    wheel(dx, dy){
        const target = this.#desktop.mousehover.control;
        if(target && target.input && target.input.mouse && typeof target.input.mouse.wheel === 'function'){
            const used = target.input.mouse.wheel(dx, dy) === true;
            this.#tell(target, 'mouseWheel', { deltaX: dx, deltaY: dy, used });
            return used;
        }
        return false;
    }

    /** The host loses the focus: no release will come any more, every button and modifier is released. */
    blur(){
        const modifiers = this.#desktop.modifiers;
        if(this.#desktop.popup !== null) this.#desktop.popup.root.close();
        this.#releaseLost(0);
        modifiers.shift = false;
        modifiers.ctrl = false;
        modifiers.alt = false;
        modifiers.meta = false;
        modifiers.shortcut = "";
    }

    // === KEYBOARD ===

    /**
     * keys: { key, keyCode, shift, ctrl, alt, meta, capslock, repeat }. capslock: the state of the caps
     * lock, or null if the host does not tell. repeat: the key is held, it repeats.
     * A disabled control (usable) receives no key.
     * Tab and Shift+Tab, if the control does not use them, go to the next or previous control of the window.
     * Escape, while the user moves or resizes a control, cancels the gesture and goes to no control.
     * Escape during a drag and drop cancels it too: a dragged control goes back to its place.
     * The Menu key and Shift+F10, if the control does not use them, open its menu (contextMenu) when the desktop is not edited.
     * Returns true if the control that has the focus uses this key: the host must not
     * use it as well (Tab leaving the page, Space scrolling it...).
     */
    keyDown(keys){
        // Escape while the rectangle is drawn: the selection is the one before, and the button does nothing more.
        if(keys.key === 'Escape' && this.#marquee !== null){
            this.#readKeys(keys);
            this.#endMarquee(true);
            return true;
        }
        if(this.#cancels(keys)){
            // Escape during a move or a resize: the control goes back to its place and its size, and the gesture is over.
            const { control, origin } = this.#desktop.transformation;
            this.#readKeys(keys);
            this.#clear();
            if(control.desktop === this.#desktop) putBack(control, origin);
            return true;
        }
        if(this.#selectionKey(keys) !== null){
            this.#readKeys(keys);
            this.#selectionKey(keys)();
            return true;
        }
        if(this.#cancelsDrag(keys)){
            this.#readKeys(keys);
            this.#desktop.dragDropManager.cancel();
            // The button is still held: its release will not be a click.
            this.#desktop.mouse.leftControl = null;
            return true;
        }
        const focus = this.#focused();
        // The answer is computed before sending the key: the key may change the focus.
        const used = this.#usesKey(keys);

        this.#readKeys(keys);
        const next = used ? null : this.#tabTarget(keys);
        if(next !== null){
            next.focus();
            return true;
        }
        const shortcut = used || this.#menuOwner(keys) !== null ? null : this.#shortcut(keys);
        if(shortcut !== null){
            shortcut();
            return true;
        }
        if(!used && this.#menuOwner(keys) !== null){
            // Near the corner of the control: a listener of contextMenu can choose a better place.
            this.#openMenu(focus, Math.min(16, focus.size.width / 2), Math.min(16, focus.size.height / 2), true);
            return true;
        }
        if(focus !== null){
            focus.input.keyboard.keyDown();
            if(focus.hears('keyDown')) focus.notify('keyDown', { ...keys });
        }
        return used;
    }

    /** Would Control use this key: the control that has the focus, or Tab to change it? Same answer as keyDown, without sending the key. */
    acceptsKey(keys){ return this.#cancels(keys) || this.#cancelsDrag(keys) || this.#selectionKey(keys) !== null || this.#usesKey(keys) || this.#tabTarget(keys) !== null || this.#menuOwner(keys) !== null || this.#shortcut(keys) !== null; }
    /** Is it Escape while the user moves or resizes a control? */
    /**
     * The rectangle drawn with the left button on the window being designed, or on a control of it that holds others
     * (holder), from where it was pressed: { holder, form, startX, startY, adding, before, toggle, active }, or null. It shows (active) once the mouse has gone
     * DRAG_ACTIVATION pixels away. adding: Ctrl was held, what it touches is added to before, the selection at the press.
     */
    #marquee = null;
    /**
     * A left press on an empty place of a control being designed, the window or a control that holds others
     * (Mouse.selectsInside): a drag from there will draw the rectangle. toggle: with Ctrl, the control a click without
     * a drag adds to the selection or takes out.
     */
    #startMarquee(holder, adding, before, toggle){
        const mouse = this.#desktop.mouse, form = holder.form;
        this.#marquee = { holder, form, startX: mouse.x - form.inside.x, startY: mouse.y - form.inside.y, adding, before, toggle, active: false };
    }
    /** Is this control, pressed while designed, one a rectangle can start from? Not on its title bar or an edge. */
    #holds(selectable){
        if(selectable.mouse.grabs()) return false;
        return selectable.form === selectable ? selectable.selecting === true : selectable.mouse.selectsInside();
    }
    /** The mouse moved while the rectangle is drawn: it follows, kept inside its control, and selects what it touches. */
    #drawMarquee(){
        const desktop = this.#desktop, mouse = desktop.mouse, marquee = this.#marquee, form = marquee.form, holder = marquee.holder;
        if(!desktop.controls.includes(form) || holder.desktop === null || holder.form !== form){ this.#endMarquee(); return; }
        // The room of the control, in the coordinates of its window.
        const left = holder === form ? 0 : holder.absolute.x, top = holder === form ? 0 : holder.absolute.y;
        const x = Math.max(left, Math.min(left + holder.size.width, mouse.x - form.inside.x));
        const y = Math.max(top, Math.min(top + holder.size.height, mouse.y - form.inside.y));
        if(!marquee.active && Math.hypot(x - marquee.startX, y - marquee.startY) < desktop.DRAG_ACTIVATION) return;
        marquee.active = true;
        const rect = { form, x: Math.min(x, marquee.startX), y: Math.min(y, marquee.startY), width: Math.abs(x - marquee.startX), height: Math.abs(y - marquee.startY) };
        desktop.marquee = rect;
        // The controls placed on it that the rectangle touches, even in part; the one in front is the main one.
        const touched = holder.children.filter(child => !child.owned && child.visible
            && child.absolute.x <= rect.x + rect.width && child.absolute.x + child.size.width >= rect.x
            && child.absolute.y <= rect.y + rect.height && child.absolute.y + child.size.height >= rect.y);
        if(marquee.adding){
            // It and what holds it are no longer selected: with what they hold, they would be moved twice.
            const holding = [];
            for(let current = holder; current !== null; current = current.parent) holding.push(current);
            const kept = marquee.before.filter(control => !holding.includes(control));
            desktop.select([...kept, ...touched.filter(control => !kept.includes(control))]);
        }
        else desktop.select(touched.length > 0 ? touched : [holder]);
    }
    /**
     * The rectangle is no longer drawn; with restore, the selection is given back as it was at the press (Escape).
     * clicked: the button is released; a Ctrl+press that drew nothing was a click on its control.
     */
    #endMarquee(restore = false, clicked = false){
        const marquee = this.#marquee;
        if(marquee === null) return;
        this.#marquee = null;
        this.#desktop.marquee = null;
        if(restore) this.#desktop.select(marquee.before);
        else if(clicked && !marquee.active && marquee.toggle !== null && marquee.toggle.desktop !== null) this.#desktop.toggleSelected(marquee.toggle);
    }
    #cancels(keys){
        const transformation = this.#desktop.transformation;
        return keys.key === 'Escape' && transformation.control !== null && transformation.origin !== null;
    }

    /**
     * What this key does to the selected control, or null: the arrows move it by one pixel (ten with Shift) if it
     * can be moved (the others selected with it follow), Delete removes them unless a listener of remove refuses,
     * Escape selects nothing. Only while the
     * desktop is edited, no control has the focus, and no gesture is in progress.
     */
    #selectionKey(keys){
        const desktop = this.#desktop;
        const selected = desktop.selection;
        if(selected === null || !desktop.editing || (desktop.focus !== null && desktop.focus !== undefined)) return null;
        if(desktop.transformation.control !== null || desktop.dragdrop.dragging || keys.ctrl || keys.alt || keys.meta) return null;
        const step = keys.shift ? 10 : 1;
        switch(keys.key){
            case 'ArrowLeft': return selected.canMove ? () => nudge(selected, -step, 0) : null;
            case 'ArrowRight': return selected.canMove ? () => nudge(selected, step, 0) : null;
            case 'ArrowUp': return selected.canMove ? () => nudge(selected, 0, -step) : null;
            case 'ArrowDown': return selected.canMove ? () => nudge(selected, 0, step) : null;
            case 'Escape': return keys.shift ? null : () => { desktop.selection = null; };
            // With several controls selected, each one is asked, and those that contain another one are removed with it.
            case 'Delete': return keys.shift ? null : () => {
                for(const control of Desktop.outermost(desktop.selected)){
                    if(!desktop.selected.includes(control)) continue;
                    const event = { cancel: false };
                    if(control.hears('remove')) control.notify('remove', event);
                    desktop.events.emit('remove', control, event);
                    // A listener may already have removed it, or selected another one.
                    if(event.cancel !== true && desktop.selected.includes(control)) control.dispose();
                }
            };
            default: return null;
        }
    }
    /**
     * The control a click on this one selects, or null: itself, or the control it is a part of (the scroll bar
     * of a list selects the list), if it is in a control that is being designed, while the desktop is edited.
     */
    #selectable(control){
        if(!this.#desktop.editing) return null;
        let target = control;
        while(target !== null && target.owned) target = target.parent;
        for(let current = target; current !== null; current = current.parent)
            if(current.selecting === true) return target;
        return null;
    }

    /** Is it Escape during a drag and drop? */
    #cancelsDrag(keys){ return keys.key === 'Escape' && this.#desktop.dragdrop.dragging; }

    /** keys: { key, keyCode, shift, ctrl, alt, meta, capslock }. */
    keyUp(keys){
        const focus = this.#focused();

        this.#readKeys(keys);
        if(focus !== null){
            focus.input.keyboard.keyUp();
            if(focus.hears('keyUp')) focus.notify('keyUp', { ...keys });
        }
    }

    // === TEXT AND CLIPBOARD COMING FROM THE HOST ===
    // What the keys alone do not give: the characters composed by the host (accents typed with a
    // dead key, input methods, emoji) and its clipboard.

    /** Does a text field have the focus? The host can then send it text and its clipboard. */
    acceptsText(){
        return this.#textTarget() !== null;
    }

    /**
     * Text written by the host. Returns true if a text field received it.
     * A line break typed in a field of one line is the Enter key, which the field already received and does
     * nothing with: it is not text. (Pasted line breaks become spaces: that is paste, not this.)
     */
    text(text){
        const target = this.#textTarget();
        if(target === null) return false;
        if(target.multiline === false) text = String(text).replace(/[\r\n]+/g, '');
        if(text === '') return true;
        target.insertAtCursor(text);
        return true;
    }

    /** The text the field copies, to put in the host clipboard; "" if there is nothing to copy. */
    copy(){
        const target = this.#textTarget();
        if(target === null || typeof target.copy !== 'function') return "";
        const text = target.copy();
        return typeof text === 'string' ? text : "";
    }

    /** Like copy, and the field removes what it copied. */
    cut(){
        const target = this.#textTarget();
        if(target === null || typeof target.cut !== 'function') return "";
        const text = target.cut();
        return typeof text === 'string' ? text : "";
    }

    /** The text of the host clipboard. Returns true if a text field has the focus: the host must not paste it as well. */
    paste(text){
        const target = this.#textTarget();
        if(target === null) return false;
        if(text !== "") target.paste(text);
        return true;
    }

    // === FILES OR TEXT DROPPED FROM THE HOST ===
    // Like pointerMove, they return the cursor to show or null.

    // The target is the control under the mouse, or its first ancestor that accepts drops (canDrop). It is
    // told through its hooks Drop.enter, over, leave and drop (dragdrop.js). None of this while a
    // Control control is itself being dragged.

    /** What is dragged arrives over the host. */
    dropEnter(x, y){
        return this.dropOver(x, y);
    }
    /** What is dragged moves over the host. */
    dropOver(x, y){
        const cursor = this.#move(x, y);
        if(this.#desktop.dragdrop.control === null){
            this.#desktop.dragDropManager.retarget();
            this.#desktop.dragDropManager.over();
        }
        return cursor;
    }
    /** What is dragged leaves the host, without being dropped. */
    dropLeave(){
        if(this.#desktop.dragdrop.control === null) this.#desktop.dragDropManager.leaveTarget();
        return null;
    }
    /** The drop. data: { text, files } read by the host, or null if it could not read anything. */
    drop(x, y, data){
        const dnd = this.#desktop.dragdrop;
        const cursor = this.#move(x, y);
        if(dnd.control !== null) return cursor;
        this.#desktop.dragDropManager.retarget();
        if(data !== null){
            dnd.data.text = data.text;
            dnd.data.files = data.files;
        }
        this.#desktop.dragDropManager.dropData();
        return cursor;
    }

    // === FRAME ===

    /**
     * One frame: clear, update and draw each window. The host decides when.
     * A copy of the list is walked: a window may close during an update. Once closed or
     * destroyed, it is no longer drawn.
     */
    frame(){
        const controls = this.#desktop.controls.slice();
        for(let i = 0; i < controls.length; i++){
            if(!this.#desktop.controls.includes(controls[i])) continue;
            // The painter records the frame and only paints it, at end(), if it differs from the previous one.
            const paint = controls[i].paint;
            paint.begin();
            try{
                paint.clear();
                controls[i].update();
                if(this.#desktop.controls.includes(controls[i])) controls[i].draw();
            } finally {
                paint.end();
            }
        }
    }

    // === INTERNAL ===

    /** The move itself: hover, drag and drop, move, resize, cursor. */
    #move(x, y){
        const mouse = this.#desktop.mouse;
        const moved = mouse.x !== x || mouse.y !== y;
        mouse.x = x;
        mouse.y = y;

        const mousehover = this.#desktop.mousehover;
        const transformation = this.#desktop.transformation;
        const controls = this.#desktop.controls;
        const dnd = this.#desktop.dragdrop;

        mousehover.candidate = null;
        for(let i = controls.length - 1; i >= 0; i--)
            if( controls[i].containsMouse() ){
                controls[i].mouse.hover();
                break;
            }
            // A modal window: the mouse does not reach those behind it.
            else if(controls[i].modal === true) break;

        if( mousehover.control !== mousehover.candidate ){
            if( mousehover.control !== null ){
                mousehover.control.mouse.leave();
                mousehover.control.notify('mouseLeave');
            }
            if( mousehover.candidate !== null ){
                mousehover.candidate.mouse.enter();
                mousehover.candidate.notify('mouseEnter');
            }
            mousehover.control = mousehover.candidate;
        }
        if(moved && mousehover.control !== null) this.#tell(mousehover.control, 'mouseMove');

        if(this.#marquee !== null && mouse.left) this.#drawMarquee();
        // The control of the left press follows the mouse, even outside it: a list starts carrying its row there.
        const held = mouse.leftControl;
        if(mouse.left && held !== null && dnd.control === null && held.desktop === this.#desktop) held.mouse.dragLeft();
        if(dnd.control){ this.#desktop.dragDropManager.move(); }

        // The control being moved or resized was removed from its window: the transformation stops.
        if(transformation.control !== null && transformation.control.form === null) this.#clear();
        if(transformation.control === null){
            transformation.left = false;
            transformation.right = false;
            transformation.top = false;
            transformation.bottom = false;

            if( mousehover.control !== null && mousehover.control.canResize ){
                const control = mousehover.control;
                const x = control.form.inside.x + control.absolute.x;
                const y = control.form.inside.y + control.absolute.y;
                const gripX = this.#grip(control.size.width);
                const gripY = this.#grip(control.size.height);
                if(mouse.x <= x + gripX)transformation.left = true;
                if(mouse.y <= y + gripY)transformation.top = true;
                if(mouse.x >= x + control.size.width - gripX)transformation.right = true;
                if(mouse.y >= y + control.size.height - gripY)transformation.bottom = true;
                // The desktop is not edited: only the edges the left button grabs (those of a window) remain.
                if(!this.#desktop.editing && (transformation.left || transformation.top || transformation.right || transformation.bottom) && !control.mouse.grabs()){
                    transformation.left = false;
                    transformation.right = false;
                    transformation.top = false;
                    transformation.bottom = false;
                }
            }
        }
        else if( transformation.resize ){
            // A resize is already in progress: stop here, without touching the cursor.
            if(transformation.lock)return null;
            transformation.lock = true;
            try{ byUser(transformation.control, () => transformation.control.resize.toMouse()); }
            finally{ transformation.lock = false; }
        }
        else { byUser(transformation.control, () => transformation.control.move.toMouse()); }

        // The drag goes to the grabbed control, even if the mouse leaves it; nothing if the press was outside every control.
        if(mouse.middle && mouse.middleControl !== null)
            mouse.middleControl.mouse.dragMiddle();

        // Outside every control, the cursor belongs to the host: it is given back once, then left alone.
        if(mousehover.control === null && transformation.control === null && !dnd.dragging){
            const outside = this.#outside;
            this.#outside = true;
            return outside ? null : "";
        }
        this.#outside = false;
        // During a drag and drop, the cursor tells whether the drop would be taken here.
        if(dnd.dragging) return dnd.accepted ? "default" : "not-allowed";

        let cursor = "default";
        if(transformation.control === null && mousehover.control && mousehover.control.canResize){
            const L = transformation.left, R = transformation.right, T = transformation.top, B = transformation.bottom;
            if((L && T) || (R && B)) cursor = "nwse-resize";
            else if((R && T) || (L && B)) cursor = "nesw-resize";
            else if(L || R) cursor = "ew-resize";
            else if(T || B) cursor = "ns-resize";
        }
        // When Control asks for nothing special, the hovered control can choose its cursor.
        if(cursor === "default" && transformation.control === null && mousehover.control && typeof mousehover.control.mouseCursor === 'function')
            cursor = mousehover.control.mouseCursor();
        return cursor;
    }

    /** The thickness of the edge to grab. With a finger, at most a quarter of the control: enough is left to move it. */
    #grip(size){
        const { grip, touchGrip } = this.#desktop.transformation;
        return this.#touching ? Math.max(grip, Math.min(touchGrip, size / 4)) : grip;
    }

    /** Copies the key and the modifiers of a keyboard event into desktop.modifiers. */
    #readKeys(keys){
        const modifiers = this.#desktop.modifiers;
        modifiers.shift = keys.shift;
        modifiers.ctrl = keys.ctrl;
        modifiers.alt = keys.alt;
        modifiers.meta = keys.meta;
        modifiers.keyCode = keys.keyCode;
        if( keys.capslock != null ) modifiers.capslock = keys.capslock;
        modifiers.key = keys.key;
        modifiers.repeat = keys.repeat === true;
        // The shortcut as text ("Ctrl+Shift+a"): a key that is itself a modifier is not repeated in it.
        const parts = [];
        if(modifiers.ctrl) parts.push('Ctrl');
        if(modifiers.shift) parts.push('Shift');
        if(modifiers.alt) parts.push('Alt');
        if(modifiers.meta) parts.push('Meta');
        if(keys.key && keys.key.length > 0 && !['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(keys.key)) parts.push(keys.key);
        modifiers.shortcut = parts.join('+');
    }

    /** The control the keys go to: the one that has the focus, or null if there is none or if it is disabled. */
    #focused(){
        const focus = this.#desktop.focus;
        if(focus === null || focus === undefined || focus.usable === false) return null;
        // Behind a modal window, a control receives no key.
        return focus.form !== null && this.#desktop.blocks(focus.form) ? null : focus;
    }

    /** The text field that has the focus, or null. */
    #textTarget(){
        const focus = this.#focused();
        if(focus === null) return null;
        return typeof focus.insertAtCursor === 'function' && typeof focus.paste === 'function' ? focus : null;
    }

    /**
     * Does the control that has the focus use this key? It tells through Keyboard.accepts; a text field,
     * through acceptsKey; otherwise, the usual keys of a text field.
     */
    #usesKey(keys){
        const target = this.#textTarget();
        if(target === null){
            const focus = this.#focused();
            return focus !== null && focus.input.keyboard.accepts(keys) === true;
        }
        if(typeof target.acceptsKey === 'function') return target.acceptsKey(keys) === true;
        const key = keys.key;
        if(typeof key !== 'string' || key.length === 0) return false;
        if((keys.ctrl || keys.meta) && !keys.alt)
            return ['a', 'z', 'y'].includes(key.toLowerCase()) || ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete'].includes(key);
        if(keys.alt && !keys.ctrl) return false;
        return [...key].length === 1
            || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Backspace', 'Delete', 'Enter', 'Tab'].includes(key);
    }

    /**
     * The control whose menu this key opens: the Menu key or Shift+F10, when the desktop is not edited and the control
     * that has the focus, or one that contains it, has a menu. Otherwise null.
     */
    #menuOwner(keys){
        if(this.#desktop.editing || keys.ctrl || keys.alt || keys.meta) return null;
        if(!(keys.key === 'ContextMenu' && !keys.shift) && !(keys.key === 'F10' && keys.shift)) return null;
        const focus = this.#focused();
        return focus === null ? null : this.#menuOf(focus);
    }

    /**
     * What a control of the window does with this key as a shortcut (Keyboard.shortcut), or null. The window is the
     * one of the control that has the focus; without a focus, the window in front. The controls that cannot be
     * used are not asked. If none takes it, the program is asked (desktop.shortcut).
     */
    #shortcut(keys){
        const desktop = this.#desktop;
        const focus = this.#focused();
        let form = focus === null ? null : focus.form;
        if(focus === null && (desktop.focus === null || desktop.focus === undefined)){
            const windows = desktop.controls.filter(control => control !== desktop.dragDropManager.label);
            form = windows.length === 0 ? null : windows.at(-1);
        }
        const ask = control => {
            const keyboard = control.input === null ? null : control.input.keyboard;
            if(keyboard !== null && keyboard !== undefined && typeof keyboard.shortcut === 'function'){
                const action = keyboard.shortcut(keys);
                if(typeof action === 'function') return action;
            }
            for(const child of control.children){
                if(child.enabled === false) continue;
                const action = ask(child);
                if(action !== null) return action;
            }
            return null;
        };
        const found = form === null || form === undefined ? null : ask(form);
        if(found !== null) return found;
        if(typeof desktop.shortcut !== 'function' || desktop.modal !== null) return null;
        const own = desktop.shortcut(keys);
        return typeof own === 'function' ? own : null;
    }

    /** The control that answers for the menu of this one: itself or the first that contains it, with a menu or hearing contextMenu. */
    #menuOf(control){
        for(let owner = control; owner !== null; owner = owner.parent)
            if(owner.contextMenu !== null || owner.hears('contextMenu')) return owner;
        return null;
    }

    /**
     * Opens the menu of target at (x, y) in target. The control that answers for it tells contextMenu first; its
     * listeners fill the menu, replace it, move it or refuse it. Returns true if a menu opened.
     */
    #openMenu(target, x, y, keyboard){
        const owner = this.#menuOf(target);
        if(owner === null || owner.desktop !== this.#desktop) return false;
        // From the corner of target to the corner of owner.
        const event = { menu: owner.contextMenu, target, x: x + target.absolute.x - owner.absolute.x, y: y + target.absolute.y - owner.absolute.y, keyboard, cancel: false };
        if(owner.hears('contextMenu')) owner.notify('contextMenu', event);
        const menu = event.menu;
        if(event.cancel === true || menu === null || menu === undefined || owner.desktop !== this.#desktop) return false;
        // The actions of its items are called with the control that answers for the menu.
        if('owner' in menu) menu.owner = owner;
        menu.show(owner.form.inside.x + owner.absolute.x + event.x, owner.form.inside.y + owner.absolute.y + event.y);
        return true;
    }

    /**
     * The control Tab (or Shift+Tab) leads to, or null if it is another key, if nothing has the focus, or if the
     * window has no other control to stop on. After the last comes the first.
     */
    #tabTarget(keys){
        const focus = this.#desktop.focus;
        if(keys.key !== 'Tab' || keys.ctrl || keys.alt || keys.meta) return null;
        if(focus === null || focus === undefined || !focus.form) return null;
        const stops = focus.form.lineage.tabStops();
        const index = stops.indexOf(focus);
        const last = stops.length - 1;
        let next;
        if(keys.shift) next = index <= 0 ? last : index - 1;
        else next = index === last ? 0 : index + 1;
        return last < 0 || next === index ? null : stops[next];
    }

    /**
     * Releases the buttons that Control believes are held when they no longer are.
     * The host does not send the release if it lost the focus during
     * the press (Alt+Tab, dialog box...): without this, the window being moved
     * or the grabbed map would keep following the mouse.
     * buttons: the real state (1 left, 2 right, 4 middle). The release goes through pointerUp, like a real one.
     */
    #releaseLost(buttons){
        const mouse = this.#desktop.mouse;
        // A release made up for is not a click: nobody knows where or when it happened.
        if(mouse.left && (buttons & 1) === 0){ mouse.leftControl = null; this.pointerUp('left'); }
        if(mouse.right && (buttons & 2) === 0) this.pointerUp('right');
        if(mouse.middle && (buttons & 4) === 0) this.pointerUp('middle');
    }

    /**
     * The left button is let go, and it is neither a click nor a drop. A control grabbed for a drag and drop
     * has not received leftDown yet: it receives nothing. The others have: leftUp ends it.
     */
    #abandonLeft(){
        const dnd = this.#desktop.dragdrop;
        if(!this.#desktop.mouse.left) return;
        this.#desktop.mouse.leftControl = null;
        if(dnd.control === null){ this.pointerUp('left'); return; }
        this.#desktop.mouse.left = false;
        if(dnd.dragging && dnd.control.form !== null) this.#desktop.dragDropManager.restore();
        else this.#desktop.dragDropManager.reset();
    }

    /** Closes the open menu if the mouse is not on it. Returns true if it closed one. */
    #dismissPopup(){
        const popup = this.#desktop.popup;
        const hovered = this.#desktop.mousehover.control;
        // A press on the menu a sub-menu opened from is a press in the menus.
        if(popup === null || (hovered !== null && popup.holds(hovered.form))) return false;
        popup.root.close();
        this.#desktop.popup = null;
        this.#desktop.mouse.leftControl = null;
        this.#desktop.mouse.rightControl = null;
        return true;
    }

    #downLeft(){
        const mousehover = this.#desktop.mousehover;
        const mouse = this.#desktop.mouse;
        mouse.swallowed = false;
        const selectable = mousehover.control === null ? null : this.#selectable(mousehover.control);
        if(selectable !== null){
            // A control being designed: the click selects it, and the keys go to the selection. The press does nothing
            // else, unless it grabs a window by its title bar or an edge. The control is never used by a click, even
            // once selected: its button would act in the middle of the design. The desktop in use tries it.
            this.#desktop.focus = null;
            if(selectable.form.raise) selectable.form.toFront();
            // Ctrl+click (Cmd+click on a Mac) adds it to the selection, or takes it out. Not the window being designed:
            // there, it may start a rectangle that adds what it touches. On a control that holds others, a drag draws one too.
            const modifiers = this.#desktop.modifiers;
            const before = this.#desktop.selected;
            // The press is on an empty place of the window being designed or of a control that holds others, not on
            // one of their controls, a title bar or an edge.
            const surface = mousehover.control === selectable && this.#holds(selectable);
            const window = selectable.form === selectable;
            if(modifiers.ctrl || modifiers.meta){
                if(surface) this.#startMarquee(selectable, true, before, window ? null : selectable);
                else if(!window) this.#desktop.toggleSelected(selectable);
                mouse.leftControl = null;
                mouse.swallowed = true;
                return;
            }
            this.#desktop.selection = selectable;
            // What the design needs to see of it: tabs show the page whose title is pressed.
            if(selectable.desktop === this.#desktop && this.#desktop.selection === selectable) selectable.mouse.designDown();
            if(mousehover.control === null || mousehover.control.desktop !== this.#desktop || !mousehover.control.mouse.grabs()){
                if(surface) this.#startMarquee(selectable, false, before, null);
                mouse.leftControl = null;
                mouse.swallowed = true;
                return;
            }
            mouse.leftControl = mousehover.control;
            this.#grabLeft(mousehover.control);
            return;
        }
        this.#desktop.mouse.leftControl = mousehover.control;
        if( mousehover.control !== null){
            mousehover.control.focus();
            if(mousehover.control.canDrag){
                this.#desktop.dragDropManager.start();
            } else {
                this.#grabLeft(mousehover.control);
                mousehover.control.mouse.leftDown();
                this.#tell(mousehover.control, 'mouseDown', { button: 'left' });
            }
        } else {
            // A press outside every control: no control has the focus any more, and the keys go to nobody.
            // A modal window keeps it: a press beside it changes nothing.
            if(this.#desktop.modal === null) this.#desktop.focus = null;
        }
    }

    /** A left press on a part that moves or resizes its control (Mouse.grabs): it does what the right button does. */
    #grabLeft(control){
        const transformation = this.#desktop.transformation;
        if(transformation.control !== null || !control.mouse.grabs()) return;
        control.transformation.start();
        if(transformation.control !== null) transformation.button = 'left';
    }

    #upLeft(){
        const dnd = this.#desktop.dragdrop;
        const mousehover = this.#desktop.mousehover;
        const mouse = this.#desktop.mouse;
        const pressed = mouse.leftControl;
        let released = null; // the control that receives the release
        // The rectangle that selected is over: what it touched stays selected.
        this.#endMarquee(false, true);
        if(mouse.swallowed){
            // The press only selected a control: its release is nothing either.
            mouse.swallowed = false;
            mouse.leftControl = null;
            return;
        }

        if(dnd.armed && !dnd.dragging && dnd.control){
            const control = released = dnd.control;
            control.mouse.leftDown();
            this.#tell(control, 'mouseDown', { button: 'left' });
            control.mouse.leftUp();
            this.#tell(control, 'mouseUp', { button: 'left' });
            this.#desktop.dragDropManager.reset();
            this.#click(pressed, control);
        }
        else if(dnd.dragging && dnd.control){
            released = pressed;
            this.#desktop.dragDropManager.dropControl();
        }
        else if(mousehover.control !== null){
            const control = released = mousehover.control;
            control.mouse.leftUp();
            this.#tell(control, 'mouseUp', { button: 'left' });
            this.#click(pressed, control);
        }
        // The control of the press is told when the release goes elsewhere: a bar being dragged takes the last move.
        // The click above may have forgotten the press: it still holds for this last call.
        if(pressed !== null && pressed !== released){
            mouse.leftControl = pressed;
            pressed.mouse.leftUpOutside();
        }
        mouse.leftControl = null;
        if(this.#desktop.transformation.button === 'left') this.#clear();
    }

    /** The left button is released on released: a click if it had been pressed on it, and if leftUp did not remove it. */
    #click(pressed, released){
        this.#desktop.mouse.leftControl = null;
        if(pressed !== null && pressed === released && released.desktop === this.#desktop){
            released.mouse.click();
            this.#tell(released, 'mouseClick', { button: 'left' });
        }
    }

    /**
     * Tells a mouse event of this control, with the place of the mouse in it, after the control did its own work.
     * Nothing if that work removed it from the desktop, or if nothing hears the event.
     */
    #tell(control, name, more = {}){
        if(control.desktop !== this.#desktop || !control.hears(name)) return;
        const { x, y } = control.mouse.position();
        control.notify(name, { ...more, x, y });
    }

    #downRight(){
        const mousehover = this.#desktop.mousehover;
        this.#desktop.mouse.rightControl = mousehover.control;
        if( mousehover.control !== null){
            // A control being designed is selected by the right button too, which then moves it. It does not take
            // the focus: the keys stay with the selection.
            const selectable = this.#selectable(mousehover.control);
            if(selectable !== null){
                this.#desktop.focus = null;
                if(selectable.form.raise) selectable.form.toFront();
                // One of several selected controls stays with the others, and becomes the main one: they follow it.
                const selected = this.#desktop.selected;
                if(selected.length > 1 && selected.includes(selectable)) this.#desktop.select([...selected.filter(control => control !== selectable), selectable]);
                else this.#desktop.selection = selectable;
            }
            else mousehover.control.focus();
            // The right button moves and resizes while the desktop is edited. Otherwise only a long press does, and only
            // where the left button would: a finger cannot reach the edges of a window without it.
            const edits = this.#desktop.editing || (this.#touching && mousehover.control.mouse.grabs());
            // A move started with the left button goes on: the right button does not take it over.
            if(edits && this.#desktop.transformation.button !== 'left'){
                mousehover.control.transformation.start();
                this.#desktop.transformation.button = 'right';
            }
            mousehover.control.mouse.rightDown();
            this.#tell(mousehover.control, 'mouseDown', { button: 'right' });
        } else {
            if(this.#desktop.modal === null) this.#desktop.focus = null;
        }
    }

    #upRight(){
        const mousehover = this.#desktop.mousehover;
        const mouse = this.#desktop.mouse;
        const transformation = this.#desktop.transformation;
        const pressed = mouse.rightControl;
        // The right button was moving or resizing a control: its release is not a request for a menu.
        const moving = transformation.control !== null && transformation.button === 'right';
        const control = mousehover.control;
        mouse.rightControl = null;

        if( control !== null){
            control.mouse.rightUp();
            this.#tell(control, 'mouseUp', { button: 'right' });
        }
        if(transformation.button !== 'left') this.#clear();
        // A right click, pressed and released on the same control: its menu, when the desktop is not edited.
        if(!this.#desktop.editing && !moving && control !== null && control === pressed && control.desktop === this.#desktop){
            const { x, y } = control.mouse.position();
            this.#openMenu(control, x, y, false);
        }
    }

    #downMiddle(){
        const mousehover = this.#desktop.mousehover;
        this.#desktop.mouse.middleControl = mousehover.control;
        if( mousehover.control !== null){
            mousehover.control.focus();
            mousehover.control.mouse.middleDown();
            this.#tell(mousehover.control, 'mouseDown', { button: 'middle' });
        }
    }

    #upMiddle(){
        const control = this.#desktop.mouse.middleControl;
        this.#desktop.mouse.middleControl = null;
        if( control !== null){
            control.mouse.middleUp();
            this.#tell(control, 'mouseUp', { button: 'middle' });
        }
    }

    #clear(){
        const transformation = this.#desktop.transformation;
        transformation.control = null;
        transformation.origin = null;
        transformation.resize = false;
        transformation.button = null;
        transformation.lock = false;
        transformation.grabX = 0;
        transformation.grabY = 0;
    }
}
