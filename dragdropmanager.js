/**
 * The drag and drop of a desktop: desktop.dragDropManager.
 *
 * Two things can be dragged:
 *   - a control (canDrag): it follows the mouse, and becomes a child of the target it is dropped in;
 *   - data: the control stays in place, a label follows the mouse, and the target reads what is carried. A control
 *     carries data when a listener of its dragStart gives event.data, or when its code calls carry().
 * The target is the control under the mouse, or its first ancestor that accepts drops (canDrop).
 * Each step is told to the parts Drag and Drop (dragdrop.js), then to the listeners (events.js).
 */
export class DragDropManager {
    /** Creates the label that follows the mouse: desktop => window with text and place(x, y). Set by form.js. */
    static labelFactory = null;
    /** The label of this desktop, created the first time data is carried; null before. */
    label = null;
    #desktop;
    constructor(desktop){
        this.#desktop = desktop;
    }
    /** The left button is pressed on a control that can be dragged: the drag is armed, and starts after a few pixels. */
    start(){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        const control = this.#desktop.mousehover.control;
        this.#arm(control, mouse.x - control.form.inside.x - control.absolute.x, mouse.y - control.form.inside.y - control.absolute.y);
        control.drag.start();
    }
    /**
     * Starts carrying data from this control, which stays in place; text: the label that follows the mouse. For a
     * control that follows its own press: call it from Mouse.dragLeft, once the mouse has moved enough. The control
     * tells dragStart, whose listeners can change the data and the text, or refuse.
     * Returns true if the drag started.
     */
    carry(source, data, text = ""){
        const dnd = this.#desktop.dragdrop;
        if(dnd.control !== null || source.desktop !== this.#desktop) return false;
        this.#arm(source, 0, 0);
        dnd.moves = false;
        dnd.payload = data;
        dnd.text = String(text);
        if(!this.#begin()){
            if(dnd.control === source) this.reset();
            return false;
        }
        this.move();
        return true;
    }
    #arm(control, offsetX, offsetY){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        dnd.control = control;
        dnd.parent = control.parent || null;
        dnd.startX = mouse.x;
        dnd.startY = mouse.y;
        dnd.offsetX = offsetX;
        dnd.offsetY = offsetY;
        dnd.srcX = control.absolute.x;
        dnd.srcY = control.absolute.y;
        dnd.armed = true;
        dnd.dragging = false;
        dnd.moves = true;
        dnd.payload = null;
        dnd.text = "";
        dnd.accepted = false;
        dnd.vetoed = false;
        dnd.blocked = false;
    }
    /** The drag begins: the source tells dragStart. Returns false if a listener refused, or removed the control. */
    #begin(){
        const dnd = this.#desktop.dragdrop;
        const control = dnd.control;
        const event = this.#tell(control, 'dragStart');
        if(dnd.control !== control || control.form === null) return false;
        if(event !== null){
            if(event.cancel === true) return false;
            dnd.payload = event.data ?? null;
            dnd.text = event.text === null || event.text === undefined ? "" : String(event.text);
            // Data was given: the control stays in place and carries it.
            if(dnd.payload !== null) dnd.moves = false;
        }
        dnd.dragging = true;
        return true;
    }
    move(){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        const control = dnd.control;
        // The dragged control was removed from its window: the drag and drop stops.
        if(control.form === null){ this.reset(); return; }
        if (dnd.armed && !dnd.dragging && !dnd.blocked){
            const dx = Math.abs(mouse.x - dnd.startX);
            const dy = Math.abs(mouse.y - dnd.startY);
            if (dx + dy >= this.#desktop.DRAG_ACTIVATION && !this.#begin()){
                // Refused: this press will not become a drag. Released, it is an ordinary press.
                if(dnd.control === control) dnd.blocked = true;
                return;
            }
        }
        if(!dnd.dragging){ return; }
        if(dnd.moves){
            const xForm = mouse.x - control.form.inside.x - dnd.offsetX;
            const yForm = mouse.y - control.form.inside.y - dnd.offsetY;
            control.move.to(xForm, yForm);
        }
        this.retarget();
        this.over();
        if(dnd.control !== control) return;
        if(dnd.target && dnd.target.clip){ this.autoScroll(dnd.target, mouse.x, mouse.y); }
        this.#showLabel();
    }
    dropControl(){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        const control = dnd.control;
        let target = dnd.target;
        if(!control || control.form === null){ this.reset(); return; }
        if(dnd.armed && !dnd.dragging){ this.reset(); return; }
        if(target === null){ this.#back('refused'); return; }
        // The target must also have room: otherwise the control, already removed from
        // its parent, would be nowhere any more. When refused, it goes back to its place.
        if(!this.#valid() || dnd.vetoed){ this.#back('refused'); return; }
        if(dnd.moves){
            const mouseFormX = mouse.x - target.form.inside.x;
            const mouseFormY = mouse.y - target.form.inside.y;
            const desiredFormX = mouseFormX - dnd.offsetX;
            const desiredFormY = mouseFormY - dnd.offsetY;
            const relX = desiredFormX - target.absolute.x - target.border.left;
            const relY = desiredFormY - target.absolute.y - target.border.top;
            if(control.parent) control.parent.lineage.remove(control);
            control.inside.x = relX;
            control.inside.y = relY;
            target.add(control);
            control.drag.drop();
        }
        target.drop.drop();
        this.#tell(target, 'drop');
        this.#end('dropped');
    }
    /** The user gives up (Escape): a dragged control goes back to its place. Returns true if a drag was in progress. */
    cancel(){
        if(!this.#desktop.dragdrop.dragging) return false;
        this.restore();
        return true;
    }

    autoScroll(container, mouseX, mouseY){
        if(!container || !container.clip) return;
        const innerW = container.size.width - container.border.left - container.border.right;
        const innerH = container.size.height - container.border.top - container.border.bottom;
        if(innerW <= 0 || innerH <= 0) return;
        const threshold = this.#desktop.AUTOSCROLL;
        const speed = this.#desktop.AUTOSCROLL_SPEED;
        const localX = mouseX - container.form.inside.x - container.absolute.x - container.border.left;
        const localY = mouseY - container.form.inside.y - container.absolute.y - container.border.top;
        let stepV = 0, stepH = 0;
        if(localY < threshold){ stepV = (threshold - localY) * speed; }
        else if(localY > innerH - threshold){ stepV = -(localY - (innerH - threshold)) * speed; }
        if(localX < threshold){ stepH = (threshold - localX) * speed; }
        else if(localX > innerW - threshold){ stepH = -(localX - (innerW - threshold)) * speed; }
        if(stepV === 0 && stepH === 0) return;

        container.move.scroll(stepH, stepV);
    }
    /** The drag is abandoned: a dragged control goes back to its place, and its source tells dragEnd, 'cancelled'. */
    restore(){
        const dnd = this.#desktop.dragdrop;
        if(!dnd.control){ this.reset(); return; }
        this.#back(dnd.dragging ? 'cancelled' : null);
    }
    /** A dragged control goes back to its place, the target is left, and the drag ends with this result. */
    #back(result){
        const dnd = this.#desktop.dragdrop;
        if(dnd.moves) dnd.control.move.to(dnd.srcX, dnd.srcY);
        this.leaveTarget();
        this.#end(result);
    }
    /** The drag is over: the state is cleared, then the source tells dragEnd with the result; null: it had not begun. */
    #end(result){
        const dnd = this.#desktop.dragdrop;
        const source = dnd.control;
        const event = source !== null && result !== null && source.desktop === this.#desktop && source.hears('dragEnd')
            ? { ...this.#event(source), result } : null;
        this.reset();
        if(event !== null) source.notify('dragEnd', event);
    }
    reset(){
        const dnd = this.#desktop.dragdrop;
        dnd.armed = false;
        dnd.dragging = false;
        dnd.control = null;
        dnd.parent = null;
        dnd.target = null;
        dnd.srcX = 0;
        dnd.srcY = 0;
        dnd.startX = 0;
        dnd.startY = 0;
        dnd.offsetX = 0;
        dnd.offsetY = 0;
        dnd.moves = true;
        dnd.payload = null;
        dnd.text = "";
        dnd.accepted = false;
        dnd.vetoed = false;
        dnd.blocked = false;
        dnd.data = { text: "", files: null };
        if(this.label !== null) this.label.close();
    }

    // === THE LABEL ===

    /** Shows what is carried beside the mouse; nothing for a control that follows the mouse itself, or without a text. */
    #showLabel(){
        const dnd = this.#desktop.dragdrop;
        const mouse = this.#desktop.mouse;
        if(dnd.moves || dnd.text === ""){
            if(this.label !== null) this.label.close();
            return;
        }
        if(this.label === null && DragDropManager.labelFactory !== null) this.label = DragDropManager.labelFactory(this.#desktop);
        if(this.label === null) return;
        this.label.text = dnd.text;
        this.label.place(mouse.x, mouse.y);
    }

    // === THE TARGET AND ITS HOOKS ===
    // The target is the control that would receive the drop: the one under the mouse, or its first ancestor that
    // accepts drops (Drop.target). It holds for a dragged control as well as for a drop coming from the host.

    /** Aims at the target under the mouse. If it changed, the old one is left (leave) and the new one told (enter). */
    retarget(){
        const dnd = this.#desktop.dragdrop;
        const hovered = this.#desktop.mousehover.control;
        const target = hovered ? hovered.drop.target() : null;
        if(target === dnd.target) return;
        this.leaveTarget();
        dnd.target = target;
        if(target === null) return;
        if(dnd.control){ dnd.control.drag.enter(); }
        target.drop.enter();
        this.#judge('dragEnter');
    }
    /** The target is no longer aimed at: the mouse left it, or the drag is abandoned. */
    leaveTarget(){
        const dnd = this.#desktop.dragdrop;
        const target = dnd.target;
        dnd.accepted = false;
        dnd.vetoed = false;
        if(target === null) return;
        if(dnd.control){ dnd.control.drag.leave(); }
        target.drop.leave();
        this.#tell(target, 'dragLeave');
        if(dnd.target === target) dnd.target = null;
    }
    /** A move over the target. */
    over(){
        const dnd = this.#desktop.dragdrop;
        if(dnd.target === null) return;
        if(dnd.control){ dnd.control.drag.over(); }
        dnd.target.drop.over();
        this.#judge('dragOver');
    }
    /** A drop coming from the host: the target reads it in this.#desktop.dragdrop.data, which is emptied afterwards. */
    dropData(){
        const dnd = this.#desktop.dragdrop;
        const target = dnd.target;
        if(target !== null && !dnd.vetoed){
            target.drop.drop();
            this.#tell(target, 'drop');
        }
        this.reset();
    }

    /** Do the parts agree to the drop on the target? A control that changes parent must also fit in it. */
    #valid(){
        const { control, target, moves } = this.#desktop.dragdrop;
        if(target === null) return false;
        if(control === null) return true;
        if(!moves) return target.drop.validate(control) !== false;
        return control.drag.validate(target) && target.drop.validate(control) && target.lineage.accepts(control);
    }
    /** Tells the target this event, and notes whether the drop would be taken: the parts agree and no listener refused. */
    #judge(name){
        const dnd = this.#desktop.dragdrop;
        const target = dnd.target;
        const event = this.#tell(target, name);
        if(dnd.target !== target) return;
        dnd.vetoed = event !== null && event.cancel === true;
        dnd.accepted = !dnd.vetoed && this.#valid() === true;
    }
    /** What a listener receives; x and y: the mouse in the control that is told. */
    #event(control){
        const dnd = this.#desktop.dragdrop;
        const { x, y } = control.mouse.position();
        return { source: dnd.control, target: dnd.target, data: dnd.control === null ? dnd.data : dnd.payload, text: dnd.text, x, y, cancel: false };
    }
    /** Tells this control an event of the drag, if anything hears it. Returns the event, or null. */
    #tell(control, name){
        if(control.desktop !== this.#desktop || !control.hears(name)) return null;
        const event = this.#event(control);
        control.notify(name, event);
        return event;
    }
}
