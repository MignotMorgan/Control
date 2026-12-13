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
        this.Absolute = null;
        this.Inside = null;
        this.Size = null;
        this.Border = null;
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
        // Hors de toute fenêtre (jamais ajouté, ou retiré depuis) : pas affiché, donc sous aucun point.
        if(form === null || !control.Lineage.isWithin(form)) return false;
        // Le premier pixel (gauche, haut) compris, le dernier exclu : deux contrôles collés ne laissent aucun trou.
        return ( x >= form.Inside.x +  this.Absolute.x && x < form.Inside.x + this.Absolute.x + this.Size.width 
            && y >= form.Inside.y + this.Absolute.y && y < form.Inside.y + this.Absolute.y + this.Size.height );
    }
    rectangleBackground(){
        const size = this.Size;
        const border = this.Border;
        return {
            x: this.Absolute.x + border.left,
            y: this.Absolute.y + border.top,
            width: size.width - border.left - border.right,
            height: size.height - border.top - border.bottom
        };
    }
}

export class Geometric {
    #control;
    constructor(control){
        this.#control = control;
        this.Rectangle = null;
        this.Transformation = null;
    }
    get control(){ return this.#control; }
}
