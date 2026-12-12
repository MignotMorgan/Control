import { Core } from './core.js';

export class Move {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active === true; }
    set active(value){ this.#active = !!value; }
    toMouse(){
        const control = this.control;
        const mouse = Core.mouse;
        const transformation = Core.transformation;
        const x = mouse.x - control.form.Inside.x - transformation.offsetX;
        const y = mouse.y - control.form.Inside.y - transformation.offsetY;

        const parent = control.parent;
        if( parent && parent.clip){ this.to(x, y); }
        else{ this.toIn(x, y); }
    }
    /** Place le contrôle en (x, y) dans sa fenêtre. Sans parent, c'est la position qu'il prendra dans le prochain. */
    to(x, y){
        const control = this.control;
        const parent = control.parent;
        control.Inside.x = parent === null ? x : x - parent.Absolute.x - parent.Border.left;
        control.Inside.y = parent === null ? y : y - parent.Absolute.y - parent.Border.top;
        control.Absolute.x = x;
        control.Absolute.y = y;

        if( control.children !== null )
            for(let i = 0; i < control.children.length; i++)
                control.children[i].Move.parentMove();
    }
    /** Comme to, mais sans sortir du parent. Sans parent, rien ne le retient : comme to. */
    toIn(x, y){
        const control = this.control;
        const parent = control.parent;
        if(parent === null){ this.to(x, y); return; }
        if( x > parent.right - parent.Border.right - control.Size.width ) x = parent.right - control.Size.width - parent.Border.right;
        if( y > parent.bottom - parent.Border.bottom - control.Size.height ) y = parent.bottom - control.Size.height - parent.Border.bottom;
        if( x < parent.Absolute.x + parent.Border.left ) x = parent.Absolute.x + parent.Border.left;
        if( y < parent.Absolute.y + parent.Border.top ) y = parent.Absolute.y + parent.Border.top;
        this.to(x, y);
    }
    parentMove(){
        const control = this.control;
        const parent = control.parent;
        if (parent === null) return;
        const x = parent.Absolute.x + parent.Border.left + control.Inside.x;
        const y = parent.Absolute.y + parent.Border.top + control.Inside.y;
        if (parent.clip === true){ this.to(x, y); }
        else{ this.toIn(x, y); }
    }
    scroll(x = 0, y = 0){
        const control = this.control;
        if(!control.clip) return;
        if(control.children === null || control.children.length === 0) return;
        if(y === 0 && x === 0) return;
        
        let distTop = 0;
        let distBottom = 0;
        let distLeft = 0;
        let distRight = 0;

        for(let i = 0; i < control.children.length; i++){
            const ch = control.children[i];
            if( ch.Inside.y < distTop ) distTop = ch.Inside.y;
            if( ch.Inside.y + ch.Size.height > distBottom ) distBottom = ch.Inside.y + ch.Size.height;
            if( ch.Inside.x < distLeft ) distLeft = ch.Inside.x;
            if( ch.Inside.x + ch.Size.width > distRight ) distRight = ch.Inside.x + ch.Size.width;
        }
        
        const visibleHeight = control.Size.height - control.Border.top - control.Border.bottom;
        const visibleWidth = control.Size.width - control.Border.left - control.Border.right;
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
            ch.Move.to(ch.Absolute.x + x, ch.Absolute.y + y);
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
    get active(){ return this.#active === true; }
    set active(value){ this.#active = !!value; }
    toMouse(){
        const control = this.control;
        const parent = control.parent;
        const border = control.Border;
        const mouse = Core.mouse;
        const transformation = Core.transformation;
        let left = control.Absolute.x;
        let top = control.Absolute.y;
        let right = control.Absolute.x + control.Size.width;
        let bottom = control.Absolute.y + control.Size.height;

        const minWidth = Math.max(border.left + border.right + 1, transformation.grip * 2);
        const minHeight = Math.max(border.top + border.bottom + 1, transformation.grip * 2);

        if( transformation.left ){
            left = mouse.x - control.form.Inside.x;
            if( parent !== null && parent.clip === false && left < parent.Absolute.x + parent.Border.left )left = parent.Absolute.x + parent.Border.left;
            if( left > control.right - minWidth )left = control.right - minWidth;

            if( control.children !== null && !control.canScale && control.clip === false )
                for(let l = 0; l < control.children.length; l++)
                    if( left + control.children[l].Inside.x + control.children[l].Size.width + border.left + border.right > right )
                        left = right - control.children[l].Inside.x - control.children[l].Size.width - border.left - border.right;
        }
        if( transformation.top ){
            top = mouse.y - control.form.Inside.y;
            if( parent !== null && parent.clip === false && top < parent.Absolute.y + parent.Border.top ) top = parent.Absolute.y + parent.Border.top;
            if( top > control.bottom - minHeight )top = control.bottom - minHeight;

            if( control.children !== null && !control.canScale && control.clip === false )
                for(let t = 0; t < control.children.length; t++)
                    if( top + control.children[t].Inside.y + control.children[t].Size.height + border.top + border.bottom > bottom )
                        top = bottom - control.children[t].Inside.y - control.children[t].Size.height - border.top - border.bottom;
        }
        if( transformation.right ){
            right = mouse.x - control.form.Inside.x;
            if( parent !== null && parent.clip === false && right > parent.Absolute.x + parent.Size.width - parent.Border.right ) right =  parent.Absolute.x + parent.Size.width - parent.Border.right;
            if( right < control.Absolute.x + minWidth )right = control.Absolute.x + minWidth;

            if( control.children !== null && !control.canScale && control.clip === false )
                for(let r = 0; r < control.children.length; r++)
                    if( left + control.children[r].Inside.x + control.children[r].Size.width + border.left + border.right > right )
                        right = left + control.children[r].Inside.x + control.children[r].Size.width + border.left + border.right;
        }
        if( transformation.bottom ){
            bottom = mouse.y - control.form.Inside.y;
            if( parent !== null && parent.clip === false && bottom > parent.Absolute.y + parent.Size.height - parent.Border.bottom ) bottom = parent.Absolute.y + parent.Size.height - parent.Border.bottom;
            if( bottom < control.Absolute.y + minHeight )bottom = control.Absolute.y + minHeight;

            if( control.children !== null && !control.canScale && control.clip === false )
                for(let b = 0; b < control.children.length; b++)
                    if( top + control.children[b].Inside.y + control.children[b].Size.height + border.top + border.bottom > bottom )
                        bottom = top + control.children[b].Inside.y + control.children[b].Size.height + border.top + border.bottom;
        }
        if(control.clip === true){
            if( right - left -border.left-border.right < 2){
                if( transformation.left )left = control.Absolute.x;
                if( transformation.right )right = control.Absolute.x + control.Size.width;
            }
            if( bottom - top -border.top-border.bottom < 2){
                if( transformation.top )top = control.Absolute.y;
                if( transformation.bottom )bottom = control.Absolute.y + control.Size.height;
            }
        }
        if(control.canScale){
            let width = right - left;
            let height = bottom - top;
            let ratioWidth = width / control.Size.width;
            let ratioHeight = height / control.Size.height;

            let ratioSize = control.Scale.minimumScale( {width:ratioWidth, height:ratioHeight} );
            if(transformation.left && ratioSize.width === 1)left = control.Absolute.x;
            if(transformation.top && ratioSize.height === 1)top = control.Absolute.y;
            if(transformation.left || transformation.top)
                control.Scale.moveToScale(left, top);
            control.Scale.to(ratioSize.width, ratioSize.height);
        }
        else{
            if(transformation.left || transformation.top)
                control.Move.to(left, top);
            this.to(right - left, bottom - top);
        }
    }
    to(width, height=width){
        const control = this.control;
        control.Size.width = width;
        control.Size.height = height;

        if( control.children !== null )
            for(let i = 0; i < control.children.length; i++)
                control.children[i].Resize.parentResize();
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
    get active(){ return this.#active === true; }
    set active(value){ this.#active = !!value; }
    to(ratioWidth, ratioHeight){
        const control = this.control;
        const border = control.Border;
        control.Size.width = control.Size.width * ratioWidth;
        control.Size.height = control.Size.height * ratioHeight;

        border.left = border.left * ratioWidth;
        border.right = border.right * ratioWidth;
        border.top = border.top * ratioHeight;
        border.bottom = border.bottom * ratioHeight;

        if( control.children !== null )
            for(let i = 0; i < control.children.length; i++)
                control.children[i].Scale.parentScale(ratioWidth, ratioHeight);
    }
    moveToScale(x, y){
        const control = this.control;
        const parent = control.parent;
        control.Inside.x = parent === null ? x : x - parent.Absolute.x - parent.Border.left;
        control.Inside.y = parent === null ? y : y - parent.Absolute.y - parent.Border.top;
        control.Absolute.x = x;
        control.Absolute.y = y;
    }
    parentScale(ratioWidth, ratioHeight){
        const control = this.control;
        const parent = control.parent;
        this.moveToScale(parent.Absolute.x + parent.Border.left + (control.Inside.x * ratioWidth), parent.Absolute.y + parent.Border.top + (control.Inside.y * ratioHeight) );
        this.to(ratioWidth, ratioHeight);
    }
    minimumScale(ratioSize){
        const control = this.control;
        const border = control.Border;
        if(control.clip === true){
            if( (control.Size.width-border.left-border.right) * ratioSize.width < 2)ratioSize.width = 1;
            if( (control.Size.height-border.top-border.bottom) * ratioSize.height < 2)ratioSize.height = 1;
        }
        if(control.Size.width * ratioSize.width < 2)ratioSize.width = 1;
        if(control.Size.height * ratioSize.height < 2)ratioSize.height = 1;
        if( control.children !== null )
            for(let i = 0; i < control.children.length; i++)
                ratioSize = control.children[i].Scale.minimumScale(ratioSize);
        return ratioSize;
    }

}

export class Transformation {
    #control;
    constructor(control){
        this.#control = control;
        this.Move = null;
        this.Resize = null;
        this.Scale = null;
    }
    get control(){ return this.#control; }
    start(){
        const control = this.control;
        const mouse = Core.mouse;
        const transformation = Core.transformation;
        if(  transformation.left || transformation.top || transformation.right || transformation.bottom ){
            transformation.control = control;
            transformation.resize = true;
        }else if( control.canMove ){
            transformation.control = control;
            transformation.offsetX = mouse.x - control.form.Inside.x - control.Absolute.x;
            transformation.offsetY = mouse.y - control.form.Inside.y - control.Absolute.y;
        }else if( control.parent !== null ){
            control.parent.Transformation.start();
        }
    }
}
