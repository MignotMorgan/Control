/**
 * Snap: while a control that is being designed is moved or resized with the mouse, its edges and its middle stick
 * to those of its neighbours (the other children of its parent) and to those of the inside of its parent, when
 * they come close. A line, the guide, shows what it is stuck to. The editor sets it on its desktop:
 *
 *     const snap = new Snap(desktop);       // desktop.snap = snap: transformation.js asks it where the control goes
 *     snap.enabled = false;                 // free again; so is a move made with Alt held down
 *     snap.distance = 6;                    // how close, in pixels
 *
 * Only what is designed sticks (control.designed): a window, or a control of a program in use, never does.
 *
 *   - move(control, x, y)        : the place to give, in the window, to a control the mouse would put at (x, y).
 *   - edge(control, axis, value) : where to put the edge that is pulled; axis: 'x' for the left or the right edge,
 *                                  'y' for the top or the bottom one.
 *   - guides(form)               : the lines to draw in this window, [{ x1, y1, x2, y2 }], during the gesture.
 *   - color                      : their colour.
 */
export class Snap {
    enabled = true;
    distance = 6;
    color = '#e5399b';
    #desktop;
    #control = null;
    #origin = null;
    #guides = { x: null, y: null };
    constructor(desktop){
        this.#desktop = desktop;
        desktop.snap = this;
    }
    /** Leaves the desktop: nothing sticks any more. */
    dispose(){
        if(this.#desktop.snap === this) this.#desktop.snap = null;
        this.#control = null;
    }
    #applies(control){
        const desktop = this.#desktop;
        return this.enabled && control.parent !== null && control.form !== control && control.designed && !desktop.modifiers.alt;
    }
    /** A new gesture forgets the guides of the one before. */
    #begin(control){
        const origin = this.#desktop.transformation.origin;
        if(control === this.#control && origin === this.#origin) return;
        this.#control = control;
        this.#origin = origin;
        this.#guides = { x: null, y: null };
    }
    /**
     * The lines the control can stick to along this axis: { at, from, to }, at on the axis, from and to on the other
     * one. Those of its neighbours that are shown, then those of the inside of its parent.
     */
    #targets(control, axis){
        const parent = control.parent;
        const [place, size, other, otherSize] = axis === 'x' ? ['x', 'width', 'y', 'height'] : ['y', 'height', 'x', 'width'];
        const [before, after, otherBefore, otherAfter] = axis === 'x' ? ['left', 'right', 'top', 'bottom'] : ['top', 'bottom', 'left', 'right'];
        const targets = [];
        // The controls selected with it move with it: it does not stick to them.
        const group = this.#desktop.selected;
        const add = (start, length, from, to) => { for(const at of [start, start + length / 2, start + length]) targets.push({ at, from, to }); };
        for(const child of parent.children){
            if(child === control || child.owned || !child.visible || group.includes(child)) continue;
            add(child.absolute[place], child.size[size], child.absolute[other], child.absolute[other] + child.size[otherSize]);
        }
        const inner = parent.absolute[place] + parent.border[before];
        const otherInner = parent.absolute[other] + parent.border[otherBefore];
        add(inner, parent.size[size] - parent.border[before] - parent.border[after], otherInner, otherInner + parent.size[otherSize] - parent.border[otherBefore] - parent.border[otherAfter]);
        return targets;
    }
    /** The nearest target of one of these lines of the control, close enough: { target, delta }, or null. */
    #nearest(control, axis, lines){
        let best = null;
        for(const target of this.#targets(control, axis))
            for(const line of lines){
                const delta = target.at - line;
                if(Math.abs(delta) <= this.distance && (best === null || Math.abs(delta) < Math.abs(best.delta))) best = { target, delta };
            }
        return best;
    }
    /** Notes the guide of this axis: along the target, from the farthest end of the target or of the control to the other. */
    #guide(axis, found, from, to){
        this.#guides[axis] = found === null ? null : { at: found.target.at, from: Math.min(found.target.from, from), to: Math.max(found.target.to, to) };
    }
    move(control, x, y){
        this.#begin(control);
        this.#guides = { x: null, y: null };
        if(!this.#applies(control)) return { x, y };
        const { width, height } = control.size;
        const foundX = this.#nearest(control, 'x', [x, x + width / 2, x + width]);
        const foundY = this.#nearest(control, 'y', [y, y + height / 2, y + height]);
        // A middle may fall between two pixels: the place stays a whole number.
        if(foundX !== null) x = Math.round(x + foundX.delta);
        if(foundY !== null) y = Math.round(y + foundY.delta);
        this.#guide('x', foundX, y, y + height);
        this.#guide('y', foundY, x, x + width);
        return { x, y };
    }
    edge(control, axis, value){
        this.#begin(control);
        this.#guides[axis] = null;
        if(!this.#applies(control)) return value;
        const found = this.#nearest(control, axis, [value]);
        if(found === null) return value;
        const [from, length] = axis === 'x' ? [control.absolute.y, control.size.height] : [control.absolute.x, control.size.width];
        this.#guide(axis, found, from, from + length);
        return Math.round(found.target.at);
    }
    guides(form){
        const transformation = this.#desktop.transformation;
        const control = this.#control;
        if(control === null || transformation.control !== control || transformation.origin !== this.#origin || control.form !== form) return [];
        const lines = [];
        const { x, y } = this.#guides;
        if(x !== null) lines.push({ x1: x.at, y1: x.from, x2: x.at, y2: x.to });
        if(y !== null) lines.push({ x1: y.from, y1: y.at, x2: y.to, y2: y.at });
        return lines;
    }
}
