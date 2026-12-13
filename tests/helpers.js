/** Tools shared by the tests: a window without a browser, whose painter records what it is asked. */
import { Core } from '../core.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { Paint } from '../paint.js';

/** A painter that draws nothing: it records its calls, [['fillRectangle', x, y, …], …]. */
export class PaintRecorder extends Paint {
    calls = [];
    #note(name, values){ this.calls.push([name, ...values]); }
    clear(){ this.#note('clear', []); }
    move(...values){ this.#note('move', values); }
    resize(...values){ this.#note('resize', values); }
    measureText(text){ return { width: text.length * 8 }; }
    strokeRectangle(...values){ this.#note('strokeRectangle', values); }
    fillRectangle(...values){ this.#note('fillRectangle', values); }
    drawLine(...values){ this.#note('drawLine', values); }
    drawText(...values){ this.#note('drawText', values); }
    strokeRectangleStyled(...values){ this.#note('strokeRectangleStyled', values); }
    withAlpha(alpha, fn){ this.#note('withAlpha', [alpha]); fn(); this.#note('endAlpha', []); }
    clipRectangle(x, y, width, height, fn){ this.#note('clip', [x, y, width, height]); fn(); this.#note('endClip', []); }
    drawImage(...values){ this.#note('drawImage', values); }
    drawImagePart(...values){ this.#note('drawImagePart', values); }
    reset(){}
    dispose(){ this.#note('dispose', []); }
    open(){ this.#note('open', []); }
    close(){ this.#note('close', []); }
    /** The calls with this name, without the name. */
    named(name){ return this.calls.filter(call => call[0] === name).map(call => call.slice(1)); }
}

class FactoryFormRecorder extends FactoryForm {
    createPaint(){ return new PaintRecorder(); }
}

/** Resets Core and creates a window of 600 × 400 at (100, 50), borders of 10. */
export function createForm(flags = {}){
    Core.reset();
    return configure(new FactoryFormRecorder().create(100, 50, 600, 400), 'form', flags);
}
/** A control of the given size, borders of 10, put in parent if it is given. */
export function createControl(parent, id, x, y, width, height, flags = {}){
    const control = configure(new Factory().create(x, y, width, height), id, flags);
    if(parent !== null) parent.add(control);
    return control;
}
function configure(control, id, flags){
    control.id = id;
    return Object.assign(control, flags);
}

/** [x, y, width, height] in the window. */
export function box(control){ return [control.Absolute.x, control.Absolute.y, control.Size.width, control.Size.height]; }
/** [x, y] in the parent. */
export function inside(control){ return [control.Inside.x, control.Inside.y]; }
export function ids(list){ return list.map(control => control.id); }
