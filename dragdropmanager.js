/** The drag and drop of a desktop: desktop.dragDropManager. */
export class DragDropManager {
    #desktop;
    constructor(desktop){
        this.#desktop = desktop;
    }
    start(){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        const control = this.#desktop.mousehover.control;
        dnd.control = control;
        dnd.parent = control.parent || null;
        dnd.startX = mouse.x;
        dnd.startY = mouse.y;
        dnd.offsetX = mouse.x - control.form.Inside.x - control.Absolute.x;
        dnd.offsetY = mouse.y - control.form.Inside.y - control.Absolute.y;
        dnd.srcX = control.Absolute.x;
        dnd.srcY = control.Absolute.y;
        dnd.armed = true;
        dnd.dragging = false;
        control.Drag.start();
    }
    move(){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        const control = dnd.control;
        // The dragged control was removed from its window: the drag and drop stops.
        if(control.form === null){ this.reset(); return; }
        if (dnd.armed && !dnd.dragging){
            const dx = Math.abs(mouse.x - dnd.startX);
            const dy = Math.abs(mouse.y - dnd.startY);
            if (dx + dy >= this.#desktop.DRAG_ACTIVATION){
                dnd.dragging = true;
            }
        }
        if(!dnd.dragging){ return; }
        const xForm = mouse.x - control.form.Inside.x - dnd.offsetX;
        const yForm = mouse.y - control.form.Inside.y - dnd.offsetY;
        control.Move.to(xForm, yForm);
        this.retarget();
        this.over();
        if(dnd.target && dnd.target.clip){ this.autoScroll(dnd.target, mouse.x, mouse.y); }
    }
    dropControl(){
        const mouse = this.#desktop.mouse;
        const dnd = this.#desktop.dragdrop;
        const control = dnd.control;
        let target = dnd.target;
        if(!control || control.form === null){ this.reset(); return; }
        if(dnd.armed && !dnd.dragging){ this.reset(); return; }
        if(target === null){ this.restore(); return; }
        let valid = control.Drag.validate(target) && target.Drop.validate(control);
        // The target must also have room: otherwise the control, already removed from
        // its parent, would be nowhere any more. When refused, it goes back to its place.
        if(valid && target.Lineage.accepts(control)){
            const mouseFormX = mouse.x - target.form.Inside.x;
            const mouseFormY = mouse.y - target.form.Inside.y;
            const desiredFormX = mouseFormX - dnd.offsetX;
            const desiredFormY = mouseFormY - dnd.offsetY;
            const relX = desiredFormX - target.Absolute.x - target.Border.left;
            const relY = desiredFormY - target.Absolute.y - target.Border.top;
            if(control.parent) control.parent.Lineage.remove(control);
            control.Inside.x = relX;
            control.Inside.y = relY;
            target.add(control);
            control.Drag.drop();
            target.Drop.drop();
        } else {
            control.Move.to(dnd.srcX, dnd.srcY);
            this.leaveTarget();
        }
        this.reset();
    }

    autoScroll(container, mouseX, mouseY){
        if(!container || !container.clip) return;
        const innerW = container.Size.width - container.Border.left - container.Border.right;
        const innerH = container.Size.height - container.Border.top - container.Border.bottom;
        if(innerW <= 0 || innerH <= 0) return;
        const threshold = this.#desktop.AUTOSCROLL;
        const speed = this.#desktop.AUTOSCROLL_SPEED;
        const localX = mouseX - container.form.Inside.x - container.Absolute.x - container.Border.left;
        const localY = mouseY - container.form.Inside.y - container.Absolute.y - container.Border.top;
        let stepV = 0, stepH = 0;
        if(localY < threshold){ stepV = (threshold - localY) * speed; }
        else if(localY > innerH - threshold){ stepV = -(localY - (innerH - threshold)) * speed; }
        if(localX < threshold){ stepH = (threshold - localX) * speed; }
        else if(localX > innerW - threshold){ stepH = -(localX - (innerW - threshold)) * speed; }
        if(stepV === 0 && stepH === 0) return;

        container.Move.scroll(stepH, stepV);
    }
    restore(){
        const dnd = this.#desktop.dragdrop;
        const control = dnd.control;
        if(!control){ this.reset(); return; }
        control.Move.to(dnd.srcX, dnd.srcY);
        this.leaveTarget();
        this.reset();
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
        dnd.data = { text: "", files: null };
    }

    // === THE TARGET AND ITS HOOKS ===
    // The target is the control that would receive the drop: the one under the mouse, or its first ancestor that
    // accepts drops (Drop.target). It holds for a dragged control as well as for a drop coming from the host.

    /** Aims at the target under the mouse. If it changed, the old one is left (leave) and the new one told (enter). */
    retarget(){
        const dnd = this.#desktop.dragdrop;
        const hovered = this.#desktop.mousehover.control;
        const target = hovered ? hovered.Drop.target() : null;
        if(target === dnd.target) return;
        this.leaveTarget();
        dnd.target = target;
        if(target === null) return;
        if(dnd.control){ dnd.control.Drag.enter(); }
        target.Drop.enter();
    }
    /** The target is no longer aimed at: the mouse left it, or the drag is abandoned. */
    leaveTarget(){
        const dnd = this.#desktop.dragdrop;
        const target = dnd.target;
        if(target === null) return;
        dnd.target = null;
        if(dnd.control){ dnd.control.Drag.leave(); }
        target.Drop.leave();
    }
    /** A move over the target. */
    over(){
        const dnd = this.#desktop.dragdrop;
        if(dnd.target === null) return;
        if(dnd.control){ dnd.control.Drag.over(); }
        dnd.target.Drop.over();
    }
    /** A drop coming from the host: the target reads it in this.#desktop.dragdrop.data, which is emptied afterwards. */
    dropData(){
        const dnd = this.#desktop.dragdrop;
        if(dnd.target !== null){ dnd.target.Drop.drop(); }
        this.reset();
    }
}
