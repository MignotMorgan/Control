import { Core } from './core.js';

export class DragDropManager {
    static start(){
        const mouse = Core.mouse;
        const dnd = Core.dragdrop;
        const control = Core.mousehover.control;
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
    static move(){
        const mouse = Core.mouse;
        const dnd = Core.dragdrop;
        const control = dnd.control;
        // Le contrôle glissé a été retiré de sa fenêtre : le glisser-déposer s'arrête.
        if(control.form === null){ this.reset(); return; }
        if (dnd.armed && !dnd.dragging){
            const dx = Math.abs(mouse.x - dnd.startX);
            const dy = Math.abs(mouse.y - dnd.startY);
            if (dx + dy >= Core.DRAG_ACTIVATION){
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
    static dropControl(){
        const mouse = Core.mouse;
        const dnd = Core.dragdrop;
        const control = dnd.control;
        let target = dnd.target;
        if(!control || control.form === null){ this.reset(); return; }
        if(dnd.armed && !dnd.dragging){ this.reset(); return; }
        if(target === null){ this.restore(); return; }
        let valid = control.Drag.validate(target) && target.Drop.validate(control);
        // La cible doit aussi avoir la place : sinon le contrôle, déjà retiré de
        // son parent, ne serait plus nulle part. Refusé, il revient à sa place.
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

    static autoScroll(container, mouseX, mouseY){
        if(!container || !container.clip) return;
        const innerW = container.Size.width - container.Border.left - container.Border.right;
        const innerH = container.Size.height - container.Border.top - container.Border.bottom;
        if(innerW <= 0 || innerH <= 0) return;
        const threshold = Core.AUTOSCROLL;
        const speed = Core.AUTOSCROLL_SPEED;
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
    static restore(){
        const dnd = Core.dragdrop;
        const control = dnd.control;
        if(!control){ this.reset(); return; }
        control.Move.to(dnd.srcX, dnd.srcY);
        this.leaveTarget();
        this.reset();
    }
    static reset(){
        const dnd = Core.dragdrop;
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

    // === LA CIBLE ET SES CROCHETS ===
    // La cible est le contrôle qui recevrait le dépôt : celui sous la souris, ou son premier ancêtre qui
    // accepte les dépôts (Drop.target). Elle vaut pour un contrôle glissé comme pour un dépôt venu du support.

    /** Vise la cible sous la souris. Si elle a changé, l'ancienne est quittée (leave) et la nouvelle prévenue (enter). */
    static retarget(){
        const dnd = Core.dragdrop;
        const hovered = Core.mousehover.control;
        const target = hovered ? hovered.Drop.target() : null;
        if(target === dnd.target) return;
        this.leaveTarget();
        dnd.target = target;
        if(target === null) return;
        if(dnd.control){ dnd.control.Drag.enter(); }
        target.Drop.enter();
    }
    /** La cible n'est plus visée : la souris en est sortie, ou le glisser est abandonné. */
    static leaveTarget(){
        const dnd = Core.dragdrop;
        const target = dnd.target;
        if(target === null) return;
        dnd.target = null;
        if(dnd.control){ dnd.control.Drag.leave(); }
        target.Drop.leave();
    }
    /** Un mouvement au-dessus de la cible. */
    static over(){
        const dnd = Core.dragdrop;
        if(dnd.target === null) return;
        if(dnd.control){ dnd.control.Drag.over(); }
        dnd.target.Drop.over();
    }
    /** Un dépôt venu du support : la cible le lit dans Core.dragdrop.data, qui est vidé ensuite. */
    static dropData(){
        const dnd = Core.dragdrop;
        if(dnd.target !== null){ dnd.target.Drop.drop(); }
        this.reset();
    }
}
