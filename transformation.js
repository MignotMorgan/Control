/**
 * Runs action, a gesture of the user on this control, then calls its onMove if its place changed and its onResize
 * if its size changed. A place or a size written by the code calls nothing.
 */
export function byUser(control, action){
    const { x, y } = control.inside;
    const { width, height } = control.size;
    action();
    if(control.inside.x !== x || control.inside.y !== y) control.notify('move', { x, y });
    if(control.size.width !== width || control.size.height !== height) control.notify('resize', { width, height });
}

/** The place and the size of a control at the moment the user grabs it: what Escape gives back. */
export function placeOf(control){
    const point = control.form === control ? control.inside : control.absolute;
    return { x: point.x, y: point.y, width: control.size.width, height: control.size.height };
}
/** Gives the control the place and the size noted by placeOf. The user asks for it (Escape): onMove and onResize are told. */
export function putBack(control, place){
    byUser(control, () => {
        const now = placeOf(control);
        const sized = now.width !== place.width || now.height !== place.height;
        const moved = now.x !== place.x || now.y !== place.y;
        if(control.canScale && sized){
            control.scale.moveToScale(place.x, place.y);
            control.scale.to(place.width / now.width, place.height / now.height);
            return;
        }
        if(moved) control.move.to(place.x, place.y);
        if(sized) control.resize.to(place.width, place.height);
    });
}

/**
 * Moves the control by (dx, dy), as the user would with the mouse: kept inside its parent unless it clips, a window
 * kept where it can be grabbed, and onMove told.
 */
export function nudge(control, dx, dy){
    byUser(control, () => {
        const place = placeOf(control);
        const x = place.x + dx, y = place.y + dy;
        const parent = control.parent;
        if(control.form === control){
            const kept = control.reachable(x, y);
            control.move.to(kept.x, kept.y);
        }
        else if(parent !== null && parent.clip) control.move.to(x, y);
        else control.move.toIn(x, y);
    });
}

export class Move {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }
    toMouse(){
        const control = this.control;
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        let x = mouse.x - control.form.inside.x - transformation.offsetX;
        let y = mouse.y - control.form.inside.y - transformation.offsetY;
        // While a screen is designed, the control sticks to its neighbours (desktop.snap).
        const snap = control.desktop.snap;
        if(snap !== null) ({ x, y } = snap.move(control, x, y));

        const parent = control.parent;
        if( parent && parent.clip){ this.to(x, y); }
        else{ this.toIn(x, y); }
    }
    /** Places the control at (x, y) in its window. Without a parent, it is the position it will take in the next one. */
    to(x, y){
        const control = this.control;
        const parent = control.parent;
        control.inside.x = parent === null ? x : x - parent.absolute.x - parent.border.left;
        control.inside.y = parent === null ? y : y - parent.absolute.y - parent.border.top;
        control.absolute.x = x;
        control.absolute.y = y;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].move.parentMove();
    }
    /** Like to, but without leaving the parent. Without a parent, nothing holds it back: like to. */
    toIn(x, y){
        const control = this.control;
        const parent = control.parent;
        if(parent === null){ this.to(x, y); return; }
        if( x > parent.right - parent.border.right - control.size.width ) x = parent.right - control.size.width - parent.border.right;
        if( y > parent.bottom - parent.border.bottom - control.size.height ) y = parent.bottom - control.size.height - parent.border.bottom;
        if( x < parent.absolute.x + parent.border.left ) x = parent.absolute.x + parent.border.left;
        if( y < parent.absolute.y + parent.border.top ) y = parent.absolute.y + parent.border.top;
        this.to(x, y);
    }
    parentMove(){
        const control = this.control;
        const parent = control.parent;
        if (parent === null) return;
        const x = parent.absolute.x + parent.border.left + control.inside.x;
        const y = parent.absolute.y + parent.border.top + control.inside.y;
        if (parent.clip){ this.to(x, y); }
        else{ this.toIn(x, y); }
    }
    scroll(x = 0, y = 0){
        const control = this.control;
        if(!control.clip) return;
        if(control.children.length === 0) return;
        if(y === 0 && x === 0) return;
        
        let distTop = 0;
        let distBottom = 0;
        let distLeft = 0;
        let distRight = 0;

        for(let i = 0; i < control.children.length; i++){
            const ch = control.children[i];
            if( ch.inside.y < distTop ) distTop = ch.inside.y;
            if( ch.inside.y + ch.size.height > distBottom ) distBottom = ch.inside.y + ch.size.height;
            if( ch.inside.x < distLeft ) distLeft = ch.inside.x;
            if( ch.inside.x + ch.size.width > distRight ) distRight = ch.inside.x + ch.size.width;
        }
        
        const visibleHeight = control.size.height - control.border.top - control.border.bottom;
        const visibleWidth = control.size.width - control.border.left - control.border.right;
        if (y > 0 && distTop >= 0) y = 0;
        if (y < 0 && distBottom <= visibleHeight) y = 0;
        if (x > 0 && distLeft >= 0) x = 0;
        if (x < 0 && distRight <= visibleWidth) x = 0;

        if (y > 0 && distTop + y > 0) y = -distTop;
        if (y < 0 && distBottom + y < visibleHeight) y = visibleHeight - distBottom;
        if (x > 0 && distLeft + x > 0) x = -distLeft;
        if (x < 0 && distRight + x < visibleWidth) x = visibleWidth - distRight;

        for(let i = 0; i < control.children.length; i++){
            const ch = control.children[i];
            ch.move.to(ch.absolute.x + x, ch.absolute.y + y);
        }
    }
}

export class Resize {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }
    toMouse(){
        const control = this.control;
        const parent = control.parent;
        const border = control.border;
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        let left = control.absolute.x;
        let top = control.absolute.y;
        let right = control.absolute.x + control.size.width;
        let bottom = control.absolute.y + control.size.height;
        // While a screen is designed, the edge that is pulled sticks to the neighbours (desktop.snap).
        const snap = control.desktop.snap;
        const stuck = (axis, value) => snap === null ? value : snap.edge(control, axis, value);

        // At least one pixel inside, two if it clips its children (clip), and enough to grab both edges.
        const minInside = control.clip ? 2 : 1;
        const minWidth = Math.max(border.left + border.right + minInside, transformation.grip * 2, control.minWidth);
        const minHeight = Math.max(border.top + border.bottom + minInside, transformation.grip * 2, control.minHeight);
        // The largest size: never under the smallest.
        const maxWidth = Math.max(control.maxWidth, minWidth);
        const maxHeight = Math.max(control.maxHeight, minHeight);

        if( transformation.left ){
            left = stuck('x', mouse.x - transformation.grabX - control.form.inside.x);
            if( parent !== null && !parent.clip && left < parent.absolute.x + parent.border.left )left = parent.absolute.x + parent.border.left;
            if( left > control.right - minWidth )left = control.right - minWidth;
            if( left < control.right - maxWidth )left = control.right - maxWidth;

            if( !control.canScale && !control.clip )
                for(let l = 0; l < control.children.length; l++)
                    if( left + control.children[l].inside.x + control.children[l].size.width + border.left + border.right > right )
                        left = right - control.children[l].inside.x - control.children[l].size.width - border.left - border.right;
        }
        if( transformation.top ){
            top = stuck('y', mouse.y - transformation.grabY - control.form.inside.y);
            if( parent !== null && !parent.clip && top < parent.absolute.y + parent.border.top ) top = parent.absolute.y + parent.border.top;
            if( top > control.bottom - minHeight )top = control.bottom - minHeight;
            if( top < control.bottom - maxHeight )top = control.bottom - maxHeight;

            if( !control.canScale && !control.clip )
                for(let t = 0; t < control.children.length; t++)
                    if( top + control.children[t].inside.y + control.children[t].size.height + border.top + border.bottom > bottom )
                        top = bottom - control.children[t].inside.y - control.children[t].size.height - border.top - border.bottom;
        }
        if( transformation.right ){
            right = stuck('x', mouse.x - transformation.grabX - control.form.inside.x);
            if( parent !== null && !parent.clip && right > parent.absolute.x + parent.size.width - parent.border.right ) right =  parent.absolute.x + parent.size.width - parent.border.right;
            if( right < control.absolute.x + minWidth )right = control.absolute.x + minWidth;
            if( right > control.absolute.x + maxWidth )right = control.absolute.x + maxWidth;

            if( !control.canScale && !control.clip )
                for(let r = 0; r < control.children.length; r++)
                    if( left + control.children[r].inside.x + control.children[r].size.width + border.left + border.right > right )
                        right = left + control.children[r].inside.x + control.children[r].size.width + border.left + border.right;
        }
        if( transformation.bottom ){
            bottom = stuck('y', mouse.y - transformation.grabY - control.form.inside.y);
            if( parent !== null && !parent.clip && bottom > parent.absolute.y + parent.size.height - parent.border.bottom ) bottom = parent.absolute.y + parent.size.height - parent.border.bottom;
            if( bottom < control.absolute.y + minHeight )bottom = control.absolute.y + minHeight;
            if( bottom > control.absolute.y + maxHeight )bottom = control.absolute.y + maxHeight;

            if( !control.canScale && !control.clip )
                for(let b = 0; b < control.children.length; b++)
                    if( top + control.children[b].inside.y + control.children[b].size.height + border.top + border.bottom > bottom )
                        bottom = top + control.children[b].inside.y + control.children[b].size.height + border.top + border.bottom;
        }
        if(control.canScale){
            let width = right - left;
            let height = bottom - top;
            let ratioWidth = width / control.size.width;
            let ratioHeight = height / control.size.height;

            let ratioSize = control.scale.minimumScale( {width:ratioWidth, height:ratioHeight} );
            if(transformation.left && ratioSize.width === 1)left = control.absolute.x;
            if(transformation.top && ratioSize.height === 1)top = control.absolute.y;
            if(transformation.left || transformation.top)
                control.scale.moveToScale(left, top);
            control.scale.to(ratioSize.width, ratioSize.height);
        }
        else{
            if(transformation.left || transformation.top)
                control.move.to(left, top);
            this.to(right - left, bottom - top);
        }
    }
    to(width, height=width){
        const control = this.control;
        control.size.width = width;
        control.size.height = height;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].resize.parentResize();
    }
    parentResize(){}
}

export class Scale {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }
    to(ratioWidth, ratioHeight){
        const control = this.control;
        const border = control.border;
        control.size.width = control.size.width * ratioWidth;
        control.size.height = control.size.height * ratioHeight;

        border.left = border.left * ratioWidth;
        border.right = border.right * ratioWidth;
        border.top = border.top * ratioHeight;
        border.bottom = border.bottom * ratioHeight;

        for(let i = 0; i < control.children.length; i++)
            control.children[i].scale.parentScale(ratioWidth, ratioHeight);
    }
    moveToScale(x, y){
        const control = this.control;
        const parent = control.parent;
        control.inside.x = parent === null ? x : x - parent.absolute.x - parent.border.left;
        control.inside.y = parent === null ? y : y - parent.absolute.y - parent.border.top;
        control.absolute.x = x;
        control.absolute.y = y;
    }
    parentScale(ratioWidth, ratioHeight){
        const control = this.control;
        const parent = control.parent;
        this.moveToScale(parent.absolute.x + parent.border.left + (control.inside.x * ratioWidth), parent.absolute.y + parent.border.top + (control.inside.y * ratioHeight) );
        this.to(ratioWidth, ratioHeight);
    }
    /**
     * The ratio { width, height } to apply: the one given, or 1 in the direction where this control
     * or one of its descendants would become too small. The given object is not changed.
     */
    minimumScale(ratioSize){
        const control = this.control;
        const border = control.border;
        let { width, height } = ratioSize;
        if(control.clip){
            if( (control.size.width-border.left-border.right) * width < 2)width = 1;
            if( (control.size.height-border.top-border.bottom) * height < 2)height = 1;
        }
        if(control.size.width * width < 2)width = 1;
        if(control.size.height * height < 2)height = 1;
        for(let i = 0; i < control.children.length; i++)
            ({ width, height } = control.children[i].scale.minimumScale({ width, height }));
        return { width, height };
    }

}

export class Transformation {
    #control;
    constructor(control){
        this.#control = control;
        this.move = null;
        this.resize = null;
        this.scale = null;
    }
    get control(){ return this.#control; }
    start(){
        const control = this.control;
        const mouse = this.control.desktop.mouse;
        const transformation = this.control.desktop.transformation;
        if(  transformation.left || transformation.top || transformation.right || transformation.bottom ){
            transformation.control = control;
            transformation.origin = placeOf(control);
            transformation.resize = true;
        }else if( control.canMove ){
            transformation.control = control;
            transformation.origin = placeOf(control);
            transformation.offsetX = mouse.x - control.form.inside.x - control.absolute.x;
            transformation.offsetY = mouse.y - control.form.inside.y - control.absolute.y;
        }else if( control.parent !== null ){
            control.parent.transformation.start();
        }
    }
}
