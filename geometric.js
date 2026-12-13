export class Point {
    constructor(x, y){
        this.x = x;
        this.y = y;
    }
}

export class Size {
    constructor(width, height){
        this.width = width;
        this.height = height;
    }
}

export class Border {
    constructor(top, right, bottom, left){
        this.top = top;
        this.right = right;
        this.bottom = bottom;
        this.left = left;
    }
}

export class Rectangle {
    #control;
    constructor(control){
        this.#control = control;
        this.absolute = null;
        this.inside = null;
        this.size = null;
        this.border = null;
    }
    get control(){ return this.#control; }
    containsMouse(){
        const desktop = this.control.desktop;
        if(desktop === null) return false;
        const mouse = desktop.mouse;
        return this.contains(mouse.x, mouse.y);
    }
    contains(x, y){
        const control = this.control;
        const form = control.form;
        // Outside any window (never added, or removed since): not shown, so under no point.
        if(form === null || !control.lineage.isWithin(form)) return false;
        // The first pixel (left, top) included, the last one excluded: two adjacent controls leave no gap.
        return ( x >= form.inside.x +  this.absolute.x && x < form.inside.x + this.absolute.x + this.size.width 
            && y >= form.inside.y + this.absolute.y && y < form.inside.y + this.absolute.y + this.size.height );
    }
    rectangleBackground(){
        const size = this.size;
        const border = this.border;
        return {
            x: this.absolute.x + border.left,
            y: this.absolute.y + border.top,
            width: size.width - border.left - border.right,
            height: size.height - border.top - border.bottom
        };
    }
}

export class Geometric {
    #control;
    constructor(control){
        this.#control = control;
        this.rectangle = null;
        this.transformation = null;
    }
    get control(){ return this.#control; }
}
