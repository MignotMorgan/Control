/**
 * The painter only paints what changes: between begin() and end(), the drawing orders are recorded and compared
 * with those of the previous frame; the frame is only painted if it differs.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// A fake canvas: its context records what is painted, [['fillRect', x, y, …], …].
let fontListeners = [];
function fakeCanvas(){
    const calls = [];
    const listeners = {};
    const target = { globalAlpha: 1, getLineDash(){ return []; } };
    const context = new Proxy(target, {
        get: (object, key) => key in object ? object[key] : (...values) => { calls.push([key, ...values]); },
        set: (object, key, value) => { object[key] = value; return true; }
    });
    return { style: {}, width: 0, height: 0, calls, context, getContext(){ return context; },
        addEventListener(type, listener){ listeners[type] = listener; },
        removeEventListener(type, listener){ if(listeners[type] === listener) delete listeners[type]; },
        fire(type){ if(listeners[type]) listeners[type](); },
        listening(type){ return type in listeners; } };
}
globalThis.document = {
    body: { appendChild(){}, style: {} },
    createElement(){ return fakeCanvas(); },
    fonts: {
        addEventListener(type, listener){ fontListeners.push(listener); },
        removeEventListener(type, listener){ fontListeners = fontListeners.filter(other => other !== listener); }
    }
};

const { Paint, PaintCanvas } = await import('../paint.js');

/** A test surface: each render… method records its call in painted. */
class PaintList extends Paint {
    painted = [];
    failing = false;
    #note(name, values){ if(this.failing) throw new Error('paint failed'); this.painted.push([name, ...values]); }
    renderClear(...values){ this.#note('clear', values); }
    renderStrokeRectangle(...values){ this.#note('strokeRectangle', values); }
    renderFillRectangle(...values){ this.#note('fillRectangle', values); }
    renderLine(...values){ this.#note('line', values); }
    renderText(...values){ this.#note('text', values); }
    renderStrokeRectangleStyled(...values){ this.#note('styled', values); }
    renderAlpha(...values){ this.#note('alpha', values); }
    renderAlphaEnd(){ this.#note('alphaEnd', []); }
    renderClip(...values){ this.#note('clip', values); }
    renderClipEnd(){ this.#note('clipEnd', []); }
    renderImage(...values){ this.#note('image', values); }
    renderImagePart(...values){ this.#note('imagePart', values); }
    /** A frame: draw draws; returns what was painted. */
    frame(draw){
        this.painted = [];
        this.begin();
        try{ this.clear(); draw(this); }
        finally{ this.end(); }
        return this.painted;
    }
}

describe('Paint: a frame is recorded, then painted only if it differs', () => {
    let paint;
    const scene = (color = 'red') => p => { p.fillRectangle(1, 2, 3, 4, color); p.drawLine(0, 0, 5, 5); };
    beforeEach(() => { paint = new PaintList(); });

    it('nothing is painted before end(); the first frame is painted in full, in order', () => {
        paint.begin();
        paint.clear();
        paint.fillRectangle(1, 2, 3, 4, 'red');
        assert.deepEqual(paint.painted, []);
        paint.end();
        assert.deepEqual(paint.painted, [['clear'], ['fillRectangle', 1, 2, 3, 4, 'red']]);
    });

    it('a frame identical to the previous one is not painted', () => {
        assert.equal(paint.frame(scene()).length, 3);
        assert.deepEqual(paint.frame(scene()), []);
        assert.deepEqual(paint.frame(scene()), []);
    });

    it('a single changed value has the whole frame painted', () => {
        paint.frame(scene());
        assert.deepEqual(paint.frame(scene('blue')), [['clear'], ['fillRectangle', 1, 2, 3, 4, 'blue'], ['line', 0, 0, 5, 5, 'black', 1]]);
        assert.deepEqual(paint.frame(scene('blue')), []);
    });

    it('one order more, one less, or another order with the same values have the frame painted', () => {
        paint.frame(scene());
        assert.equal(paint.frame(p => { scene()(p); p.drawLine(1, 1, 2, 2); }).length, 4);
        assert.equal(paint.frame(scene()).length, 3);
        assert.deepEqual(paint.frame(scene()), []);
        assert.equal(paint.frame(p => { p.strokeRectangle(1, 2, 3, 4, 'red'); p.drawLine(0, 0, 5, 5); }).length, 3);
        assert.deepEqual(paint.frame(() => {}), [['clear']]);
        assert.deepEqual(paint.frame(() => {}), []);
    });

    it('a font modified in place is noticed; an empty text is not an order', () => {
        const font = { family: 'Arial', size: 12, style: 'bold', color: '#000' };
        const text = p => { p.drawText(5, 6, 'abc', font); p.drawText(0, 0, '', font); p.drawText(7, 8, 'def'); };
        assert.deepEqual(paint.frame(text), [['clear'], ['text', 5, 6, 'abc', 'bold', 12, 'Arial', '#000'], ['text', 7, 8, 'def']]);
        assert.deepEqual(paint.frame(text), []);
        font.size = 14;
        assert.deepEqual(paint.frame(text)[1], ['text', 5, 6, 'abc', 'bold', 14, 'Arial', '#000']);
        font.color = '#f00';
        assert.equal(paint.frame(text).length, 3);
        assert.deepEqual(paint.frame(text), []);
    });

    it('a styled frame is recorded with its dashes', () => {
        const options = { color: 'blue', lineWidth: 3, dash: [4, 2], dashOffset: 1 };
        const frame = p => p.strokeRectangleStyled(1, 2, 3, 4, options);
        assert.deepEqual(paint.frame(frame)[1], ['styled', 1, 2, 3, 4, 'blue', 3, 1, 4, 2]);
        assert.deepEqual(paint.frame(frame), []);
        options.dash = [4, 3];
        assert.deepEqual(paint.frame(frame)[1], ['styled', 1, 2, 3, 4, 'blue', 3, 1, 4, 3]);
        assert.deepEqual(paint.frame(p => p.strokeRectangleStyled(1, 2, 3, 4))[1], ['styled', 1, 2, 3, 4, 'black', 2, 0]);
    });

    it('the opacity and the clip surround what they contain, even if the drawing throws', () => {
        const painted = paint.frame(p => {
            p.withAlpha(0.5, () => p.fillRectangle(0, 0, 1, 1, 'red'));
            p.clipRectangle(1, 2, 3, 4, () => p.fillRectangle(0, 0, 2, 2, 'blue'));
        });
        assert.deepEqual(painted.map(order => order[0]), ['clear', 'alpha', 'fillRectangle', 'alphaEnd', 'clip', 'fillRectangle', 'clipEnd']);
        assert.throws(() => paint.frame(p => p.clipRectangle(0, 0, 1, 1, () => p.withAlpha(0.2, () => { throw new Error('draw failed'); }))), /draw failed/);
        assert.deepEqual(paint.painted.map(order => order[0]), ['clear', 'clip', 'alpha', 'alphaEnd', 'clipEnd']);
    });

    it('invalidate() has the next frame painted, once', () => {
        paint.frame(scene());
        paint.invalidate();
        assert.equal(paint.frame(scene()).length, 3);
        assert.deepEqual(paint.frame(scene()), []);
    });

    it('outside a frame, an order is painted right away, and the next frame is repainted', () => {
        paint.frame(scene());
        paint.painted = [];
        paint.fillRectangle(9, 9, 1, 1, 'green');
        assert.deepEqual(paint.painted, [['fillRectangle', 9, 9, 1, 1, 'green']]);
        assert.equal(paint.frame(scene()).length, 3);
        assert.deepEqual(paint.frame(scene()), []);
    });

    it('direct() paints what is recorded, then each order right away; the next frame is repainted', () => {
        paint.frame(scene());
        paint.painted = [];
        paint.begin();
        paint.clear();
        paint.fillRectangle(1, 2, 3, 4, 'red');
        paint.direct();
        assert.deepEqual(paint.painted, [['clear'], ['fillRectangle', 1, 2, 3, 4, 'red']]);
        paint.drawLine(0, 0, 5, 5);
        assert.equal(paint.painted.length, 3);
        paint.end();
        assert.equal(paint.painted.length, 3, 'end() does not repaint a frame already painted');
        assert.equal(paint.frame(scene()).length, 3);
        assert.deepEqual(paint.frame(scene()), []);
        paint.direct();
        assert.deepEqual(paint.painted, [], 'outside a frame, direct() does nothing');
    });

    it('an image nothing is known about is considered as always changed; a surface can tell its version', () => {
        const image = { src: 'a.png' };
        const picture = p => { p.drawImage(image, 1, 2, 3, 4); p.drawImagePart(image, 0, 0, 8, 8, 1, 2, 3, 4); };
        assert.equal(paint.frame(picture).length, 3);
        assert.equal(paint.frame(picture).length, 3);
        paint.imageVersion = img => img.src;
        assert.deepEqual(paint.frame(picture), [['clear'], ['image', image, 1, 2, 3, 4, 'a.png'], ['imagePart', image, 0, 0, 8, 8, 1, 2, 3, 4, 'a.png']]);
        assert.deepEqual(paint.frame(picture), []);
        image.src = 'b.png';
        assert.equal(paint.frame(picture).length, 3, 'the same image, at another address');
        const other = { src: 'b.png' };
        assert.equal(paint.frame(p => { p.drawImage(other, 1, 2, 3, 4); p.drawImagePart(image, 0, 0, 8, 8, 1, 2, 3, 4); }).length, 3, 'another image, at the same address');
    });

    it('a paint that fails is done again at the next frame', () => {
        paint.failing = true;
        assert.throws(() => paint.frame(scene()), /paint failed/);
        paint.failing = false;
        assert.equal(paint.frame(scene()).length, 3);
        assert.deepEqual(paint.frame(scene()), []);
    });

    it('a surface that replaces a drawing order paints right away, as before', () => {
        paint.fillRectangle = (...values) => paint.painted.push(['mine', ...values]);
        paint.begin();
        paint.fillRectangle(1, 2, 3, 4, 'red');
        assert.deepEqual(paint.painted, [['mine', 1, 2, 3, 4, 'red']]);
        paint.end();
    });
});

describe('PaintCanvas: the canvas is only repainted if the frame changes', () => {
    let paint, calls;
    const named = name => calls.filter(call => call[0] === name);
    function frame(draw = p => p.fillRectangle(1, 2, 3, 4, 'red')){
        calls.length = 0;
        paint.begin();
        try{ paint.clear(); draw(paint); }
        finally{ paint.end(); }
        return calls.map(call => call[0]);
    }
    beforeEach(() => {
        delete globalThis.devicePixelRatio;
        fontListeners = [];
        paint = new PaintCanvas(0, 0, 300, 200);
        calls = paint.canvas.calls;
    });

    it('at rest, nothing is cleared nor painted', () => {
        assert.deepEqual(frame(), ['clearRect', 'fillRect']);
        assert.deepEqual(frame(), []);
        assert.deepEqual(frame(), []);
        assert.deepEqual(frame(p => p.fillRectangle(1, 2, 3, 5, 'red')), ['clearRect', 'fillRect']);
    });

    it('a resized canvas, or a screen density that changes, causes a repaint', () => {
        frame();
        paint.resize(320, 200);
        assert.deepEqual(frame().filter(name => name === 'fillRect'), ['fillRect']);
        assert.deepEqual(frame(), []);
        globalThis.devicePixelRatio = 2;
        assert.deepEqual(frame().filter(name => name === 'fillRect'), ['fillRect']);
        assert.deepEqual([paint.canvas.width, paint.canvas.height], [640, 400]);
        assert.deepEqual(frame(), []);
    });

    it('reading context means painting yourself: what is recorded is painted, and the rest right away', () => {
        frame();
        calls.length = 0;
        paint.begin();
        paint.clear();
        paint.fillRectangle(1, 2, 3, 4, 'red');
        assert.deepEqual(calls, []);
        assert.equal(paint.context, paint.canvas.context);
        assert.deepEqual(calls.map(call => call[0]), ['clearRect', 'fillRect']);
        paint.fillRectangle(5, 5, 1, 1, 'blue');
        assert.equal(named('fillRect').length, 2);
        paint.end();
        assert.deepEqual(frame(), ['clearRect', 'fillRect'], 'the next frame is repainted');
        assert.deepEqual(frame(), []);
    });

    it('a font of the page that finishes loading causes a repaint', () => {
        frame();
        assert.equal(fontListeners.length, 1);
        fontListeners[0]();
        assert.deepEqual(frame(), ['clearRect', 'fillRect']);
        assert.deepEqual(frame(), []);
    });

    it('a context given back by the browser is scaled again and repainted', () => {
        globalThis.devicePixelRatio = 2;
        frame();
        frame();
        paint.canvas.fire('contextrestored');
        assert.deepEqual(named('setTransform'), [['setTransform', 2, 0, 0, 2, 0, 0]]);
        assert.deepEqual(frame(), ['clearRect', 'fillRect']);
    });

    it('the opacity is restored after withAlpha, nested ones included', () => {
        const context = paint.canvas.context;
        const seen = [];
        frame(p => p.withAlpha(0.5, () => p.withAlpha(0.2, () => p.fillRectangle(0, 0, 1, 1))));
        assert.equal(context.globalAlpha, 1);
        paint.withAlpha(0.5, () => { seen.push(context.globalAlpha); paint.withAlpha(0.2, () => seen.push(context.globalAlpha)); seen.push(context.globalAlpha); });
        assert.deepEqual([...seen, context.globalAlpha], [0.5, 0.2, 0.5, 1]);
    });

    it('a paint interrupted by an error leaves neither opacity nor clip in place', () => {
        const context = paint.canvas.context;
        context.drawImage = () => { throw new Error('broken image'); };
        assert.throws(() => frame(p => p.withAlpha(0.3, () => p.clipRectangle(0, 0, 5, 5, () => p.drawImage({}, 0, 0, 5, 5)))), /broken image/);
        assert.equal(context.globalAlpha, 1);
        assert.deepEqual([named('save').length, named('restore').length], [1, 1]);
    });

    it('destroyed during its frame, the painter no longer paints nor listens', () => {
        const canvas = paint.canvas;
        assert.ok(canvas.listening('contextrestored'));
        calls.length = 0;
        paint.begin();
        paint.clear();
        paint.dispose();
        paint.end();
        assert.deepEqual([canvas.calls.length, canvas.listening('contextrestored'), fontListeners.length, paint.canvas], [0, false, 0, null]);
        paint.begin();
        paint.end();
    });
});
