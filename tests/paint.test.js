/**
 * PaintCanvas and the density of the screen: the canvas keeps its size in the page,
 * gets as many real pixels as the screen has, and the drawing stays in page pixels.
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// A fake canvas: it records the scale given to the context and the cleared rectangles.
function fakeCanvas(){
    const calls = { transform: null, cleared: [] };
    const context = new Proxy({
        setTransform(a, b, c, d, e, f){ calls.transform = [a, b, c, d, e, f]; },
        clearRect(x, y, width, height){ calls.cleared.push([x, y, width, height]); }
    }, { get: (target, key) => key in target ? target[key] : () => undefined });
    return { style: {}, width: 0, height: 0, calls, getContext(){ return context; } };
}
globalThis.document = {
    body: { appendChild(){}, style: {} },
    createElement(){ return fakeCanvas(); }
};

const { PaintCanvas } = await import('../paint.js');

function setDensity(value){
    if(value === undefined) delete globalThis.devicePixelRatio;
    else globalThis.devicePixelRatio = value;
}
/** What can be read from the canvas: its real pixels, its size in the page, the scale of the context. */
function state(paint){
    const canvas = paint.canvas;
    return {
        pixels: [canvas.width, canvas.height],
        page: [canvas.style.width, canvas.style.height],
        scale: [canvas.calls.transform[0], canvas.calls.transform[3]]
    };
}

describe('PaintCanvas: the density of the screen', () => {
    afterEach(() => { setDensity(undefined); PaintCanvas.maxDensity = 2; });

    it('without a known density, one real pixel per page pixel', () => {
        setDensity(undefined);
        const paint = new PaintCanvas(10, 20, 300, 200);
        assert.deepEqual(state(paint), { pixels: [300, 200], page: ['300px', '200px'], scale: [1, 1] });
        assert.equal(paint.canvas.style.left, '10px');
        assert.equal(paint.canvas.style.top, '20px');
    });

    it('a density that is not a positive number counts as 1', () => {
        for(const value of [0, -2, NaN, '2', null]){
            setDensity(value);
            const paint = new PaintCanvas(0, 0, 300, 200);
            assert.deepEqual(state(paint).pixels, [300, 200], String(value));
        }
    });

    it('at density 2, twice as many pixels in each direction, the same size in the page', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        assert.deepEqual(state(paint), { pixels: [600, 400], page: ['300px', '200px'], scale: [2, 2] });
    });

    it('at density 1.25, the pixels are rounded and the scale fills the canvas exactly', () => {
        setDensity(1.25);
        const paint = new PaintCanvas(0, 0, 333, 101);
        const { pixels, page, scale } = state(paint);
        assert.deepEqual(pixels, [416, 126]);
        assert.deepEqual(page, ['333px', '101px']);
        assert.deepEqual(scale, [416 / 333, 126 / 101]);
    });

    it('the density is capped by maxDensity', () => {
        setDensity(3);
        const paint = new PaintCanvas(0, 0, 300, 200);
        assert.deepEqual(state(paint), { pixels: [600, 400], page: ['300px', '200px'], scale: [2, 2] });
        PaintCanvas.maxDensity = 1;
        const plain = new PaintCanvas(0, 0, 300, 200);
        assert.deepEqual(state(plain).pixels, [300, 200]);
    });

    it('resize sizes the canvas for the density of the screen', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        paint.resize(500, 250);
        assert.deepEqual(state(paint), { pixels: [1000, 500], page: ['500px', '250px'], scale: [2, 2] });
    });

    it('clear clears the whole surface, in page pixels', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        paint.clear();
        assert.deepEqual(paint.canvas.calls.cleared, [[0, 0, 300, 200]]);
    });

    it('the density changes between two frames: clear resizes the canvas, then clears it', () => {
        setDensity(1);
        const paint = new PaintCanvas(0, 0, 300, 200);
        setDensity(1.5);
        assert.deepEqual(state(paint).pixels, [300, 200]);
        paint.clear();
        assert.deepEqual(state(paint), { pixels: [450, 300], page: ['300px', '200px'], scale: [1.5, 1.5] });
        assert.deepEqual(paint.canvas.calls.cleared, [[0, 0, 300, 200]]);
    });

    it('a density that does not change does not resize the canvas', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        paint.canvas.calls.transform = null;
        paint.clear();
        paint.clear();
        assert.equal(paint.canvas.calls.transform, null);
    });

    it('a canvas keeps at least one pixel', () => {
        setDensity(1);
        const paint = new PaintCanvas(0, 0, 0.2, 0.2);
        assert.deepEqual([paint.canvas.width, paint.canvas.height], [1, 1]);
    });
});

describe('PaintCanvas: the finger', () => {
    it('the page does not scroll under a finger on the canvas, which browser.js can recognise', () => {
        const { canvas } = new PaintCanvas(0, 0, 100, 50);
        assert.deepEqual([canvas.style.touchAction, canvas.className], ['none', 'control-canvas']);
    });
});
