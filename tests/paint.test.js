/**
 * PaintCanvas et la densité de l'écran : le canvas garde sa taille dans la page,
 * reçoit autant de pixels réels que l'écran en a, et le dessin reste en pixels de page.
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// Un faux canvas : il note l'échelle donnée au contexte et les rectangles effacés.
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
/** Ce qu'on peut lire du canvas : ses pixels réels, sa taille dans la page, l'échelle du contexte. */
function state(paint){
    const canvas = paint.canvas;
    return {
        pixels: [canvas.width, canvas.height],
        page: [canvas.style.width, canvas.style.height],
        scale: [canvas.calls.transform[0], canvas.calls.transform[3]]
    };
}

describe('PaintCanvas : la densité de l\'écran', () => {
    afterEach(() => { setDensity(undefined); PaintCanvas.maxDensity = 2; });

    it('sans densité connue, un pixel réel par pixel de page', () => {
        setDensity(undefined);
        const paint = new PaintCanvas(10, 20, 300, 200);
        assert.deepEqual(state(paint), { pixels: [300, 200], page: ['300px', '200px'], scale: [1, 1] });
        assert.equal(paint.canvas.style.left, '10px');
        assert.equal(paint.canvas.style.top, '20px');
    });

    it('une densité qui n\'est pas un nombre positif vaut 1', () => {
        for(const value of [0, -2, NaN, '2', null]){
            setDensity(value);
            const paint = new PaintCanvas(0, 0, 300, 200);
            assert.deepEqual(state(paint).pixels, [300, 200], String(value));
        }
    });

    it('à densité 2, deux fois plus de pixels dans chaque sens, la même taille dans la page', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        assert.deepEqual(state(paint), { pixels: [600, 400], page: ['300px', '200px'], scale: [2, 2] });
    });

    it('à densité 1,25, les pixels sont arrondis et l\'échelle remplit exactement le canvas', () => {
        setDensity(1.25);
        const paint = new PaintCanvas(0, 0, 333, 101);
        const { pixels, page, scale } = state(paint);
        assert.deepEqual(pixels, [416, 126]);
        assert.deepEqual(page, ['333px', '101px']);
        assert.deepEqual(scale, [416 / 333, 126 / 101]);
    });

    it('la densité est plafonnée par maxDensity', () => {
        setDensity(3);
        const paint = new PaintCanvas(0, 0, 300, 200);
        assert.deepEqual(state(paint), { pixels: [600, 400], page: ['300px', '200px'], scale: [2, 2] });
        PaintCanvas.maxDensity = 1;
        const plain = new PaintCanvas(0, 0, 300, 200);
        assert.deepEqual(state(plain).pixels, [300, 200]);
    });

    it('resize retaille le canvas à la densité de l\'écran', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        paint.resize(500, 250);
        assert.deepEqual(state(paint), { pixels: [1000, 500], page: ['500px', '250px'], scale: [2, 2] });
    });

    it('clear efface toute la surface, en pixels de page', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        paint.clear();
        assert.deepEqual(paint.canvas.calls.cleared, [[0, 0, 300, 200]]);
    });

    it('la densité change entre deux images : clear retaille le canvas, puis efface', () => {
        setDensity(1);
        const paint = new PaintCanvas(0, 0, 300, 200);
        setDensity(1.5);
        assert.deepEqual(state(paint).pixels, [300, 200]);
        paint.clear();
        assert.deepEqual(state(paint), { pixels: [450, 300], page: ['300px', '200px'], scale: [1.5, 1.5] });
        assert.deepEqual(paint.canvas.calls.cleared, [[0, 0, 300, 200]]);
    });

    it('une densité qui ne change pas ne retaille pas le canvas', () => {
        setDensity(2);
        const paint = new PaintCanvas(0, 0, 300, 200);
        paint.canvas.calls.transform = null;
        paint.clear();
        paint.clear();
        assert.equal(paint.canvas.calls.transform, null);
    });

    it('un canvas garde au moins un pixel', () => {
        setDensity(1);
        const paint = new PaintCanvas(0, 0, 0.2, 0.2);
        assert.deepEqual([paint.canvas.width, paint.canvas.height], [1, 1]);
    });
});

describe('PaintCanvas : le doigt', () => {
    it('la page ne défile pas sous un doigt posé sur le canvas, que runtime.js sait reconnaître', () => {
        const { canvas } = new PaintCanvas(0, 0, 100, 50);
        assert.deepEqual([canvas.style.touchAction, canvas.className], ['none', 'control-canvas']);
    });
});
