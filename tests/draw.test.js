/** The drawing (draw.js, form.js): a painter records the calls; the tests read what is painted, where and in which order. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Paint } from '../paint.js';
import { createForm, createControl } from './helpers.js';

/** The order of the drawings: the controls whose drawBackground is followed. */
function order(form, ...controls){
    const drawn = [];
    for(const control of controls) control.drawing.drawBackground = () => drawn.push(control.id);
    form.draw();
    return drawn;
}

describe('Draw: the order', () => {
    it('the parent, then its children, from first to last', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const a1 = createControl(a, 'a1', 0, 0, 50, 50);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        assert.deepEqual(order(form, form, a, a1, b), ['form', 'a', 'a1', 'b']);
    });
    it('an invisible control is not drawn, nor are its children', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100, { visible: false });
        const a1 = createControl(a, 'a1', 0, 0, 50, 50);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        assert.deepEqual(order(form, form, a, a1, b), ['form', 'b']);
    });
    it('the dragged control is drawn last, transparent and tinted', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80);
        const b = createControl(form, 'b', 200, 0, 100, 100);
        Object.assign(Core.dragdrop, { dragging: true, control: a });
        assert.deepEqual(order(form, form, a, b), ['form', 'b', 'a']);
        assert.deepEqual(form.paint.named('withAlpha'), [[a.theme.drag.alpha]]);
        const calls = form.paint.calls;
        assert.deepEqual(calls.at(-2), ['fillRectangle', 30, 40, 100, 80, a.theme.drag.color]);
        assert.deepEqual(calls.at(-1), ['endAlpha']);
    });
});

describe('Draw: the background and the borders', () => {
    it('the background fills the inside, the four borders surround it', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80);
        a.customTheme().background.color = 'fond';
        a.customTheme().background.border.color = 'bord';
        form.draw();
        const fills = form.paint.named('fillRectangle');
        assert.deepEqual(fills.filter(call => call[4] === 'fond'), [[40, 50, 80, 60, 'fond']]);
        assert.deepEqual(fills.filter(call => call[4] === 'bord').map(call => call.slice(0, 4)),
            [[30, 40, 100, 10], [30, 40, 10, 80], [120, 40, 10, 80], [30, 110, 100, 10]]);
    });
    it('a line of width 0 is not drawn', () => {
        const form = createForm();
        form.customTheme().background.rectangle.lineWidth = 0;
        form.customTheme().background.border.rectangle.lineWidth = 0;
        form.draw();
        assert.deepEqual([form.paint.named('strokeRectangleStyled'), form.paint.named('strokeRectangle')], [[], []]);
    });
    it('with clip, the children are cut to the inside', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80, { clip: true });
        createControl(a, 'a1', 0, 0, 500, 500);
        form.draw();
        assert.deepEqual(form.paint.named('clip'), [[40, 50, 80, 60]]);
        const calls = form.paint.calls.map(call => call[0]);
        assert.ok(calls.slice(calls.indexOf('clip'), calls.indexOf('endClip')).includes('fillRectangle'));
    });
    it('the eight handles only show on the hovered or grabbed control, if it can be resized', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80, { canResize: true });
        const handles = () => { form.paint.calls.length = 0; form.draw(); return form.paint.named('fillRectangle').filter(call => call[2] === 8 && call[3] === 8).length; };
        assert.equal(handles(), 0);
        Core.mousehover.control = a;
        assert.equal(handles(), 8);
        Core.mousehover.control = null;
        Core.transformation.control = a;
        assert.equal(handles(), 8);
        a.canResize = false;
        assert.equal(handles(), 0);
    });
});

describe('Draw: the background image', () => {
    const drawn = (mode, image) => {
        const form = createForm();
        form.drawing.drawBackgroundImage(10, 20, 200, 100, image, mode);
        return form.paint.named('drawImage').map(call => call.slice(1));
    };
    const square = { naturalWidth: 100, naturalHeight: 100 };
    const wide = { naturalWidth: 400, naturalHeight: 100 };
    it('stretch fills the frame by distorting', () => {
        assert.deepEqual(drawn('stretch', square), [[10, 20, 200, 100]]);
    });
    it('none keeps the size of the image', () => {
        assert.deepEqual(drawn('none', wide), [[10, 20, 400, 100]]);
    });
    it('cover covers the whole frame, centred, without distorting', () => {
        assert.deepEqual(drawn('cover', square), [[10, -30, 200, 200]]);
        assert.deepEqual(drawn('cover', wide), [[-90, 20, 400, 100]]);
    });
    it('contain shows the whole image, centred, without distorting', () => {
        assert.deepEqual(drawn('contain', square), [[60, 20, 100, 100]]);
        assert.deepEqual(drawn('contain', wide), [[10, 45, 200, 50]]);
    });
    it('an image not loaded yet is not drawn', () => {
        assert.deepEqual(drawn('stretch', { naturalWidth: 0, naturalHeight: 0 }), []);
    });
    it('cover and none are cut to the frame, so as not to cover the neighbours', () => {
        for(const mode of ['cover', 'none']){
            const form = createForm();
            form.drawing.drawBackgroundImage(10, 20, 200, 100, wide, mode);
            assert.deepEqual(form.paint.calls.map(call => call[0]), ['clip', 'drawImage', 'endClip'], mode);
            assert.deepEqual(form.paint.named('clip'), [[10, 20, 200, 100]]);
        }
    });
});

describe('Draw: the painter', () => {
    it('a control draws with the one of its window; outside every window, it has none', () => {
        const form = createForm();
        const a = createControl(null, 'a', 0, 0, 100, 100);
        const a1 = createControl(a, 'a1', 0, 0, 50, 50);
        assert.equal(a1.paint, null);
        form.add(a);
        assert.deepEqual([a.paint === form.paint, a1.paint === form.paint], [true, true]);
    });
    it('Paint is a contract: each method a surface must provide throws an error that names it', () => {
        const paint = new Paint();
        // What Paint does itself: recording the frame, and the drawing orders, which call a render… method.
        const own = ['constructor', 'begin', 'end', 'invalidate', 'direct', 'imageVersion', 'clear', 'strokeRectangle', 'fillRectangle',
            'drawLine', 'drawText', 'strokeRectangleStyled', 'withAlpha', 'clipRectangle', 'drawImage', 'drawImagePart'];
        const names = Object.getOwnPropertyNames(Paint.prototype).filter(name => !own.includes(name));
        assert.ok(names.length >= 19);
        for(const name of names) assert.throws(() => paint[name](), new RegExp('Paint\\.' + name + '\\('));
    });
    it('outside a frame, a drawing order calls the render… method of the surface right away', () => {
        const paint = new Paint();
        const orders = { clear: 'renderClear', strokeRectangle: 'renderStrokeRectangle', fillRectangle: 'renderFillRectangle', drawLine: 'renderLine',
            strokeRectangleStyled: 'renderStrokeRectangleStyled', drawImage: 'renderImage', drawImagePart: 'renderImagePart' };
        for(const [order, render] of Object.entries(orders)) assert.throws(() => paint[order](), new RegExp('Paint\\.' + render + '\\('));
        assert.throws(() => paint.drawText(0, 0, 'a'), /Paint\.renderText\(/);
        assert.throws(() => paint.withAlpha(0.5, () => {}), /Paint\.renderAlpha/);
        assert.throws(() => paint.clipRectangle(0, 0, 1, 1, () => {}), /Paint\.renderClip/);
    });
});
