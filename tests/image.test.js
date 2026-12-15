/** The image (Controls/controlimage.js), the image of a button and of a window, and how an image is placed. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Controls } from '../serialize.js';
import { IMAGE_MODES } from '../draw.js';
import { FactoryImage } from '../Controls/controlimage.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { PaintRecorder, createForm } from './helpers.js';

// Without a browser: an image is loaded if its address is in SIZES, which gives its size.
const SIZES = { 'wide.png': [200, 100], 'tall.png': [50, 100] };
globalThis.Image = class {
    src = '';
    get naturalWidth(){ return SIZES[this.src]?.[0] ?? 0; }
    get naturalHeight(){ return SIZES[this.src]?.[1] ?? 0; }
};
class FactoryWindowRecorder extends FactoryWindow { createPaint(){ return new PaintRecorder(); } }

let form, dispatcher;
/** A control of 100 × 30 in a window; x and y: where it is drawn. */
function scene(factory, flags = {}){
    form = createForm();
    dispatcher = new Dispatcher();
    const control = Object.assign(factory.create(20, 20, 100, 30), flags);
    form.add(control);
    return { control, x: control.absolute.x, y: control.absolute.y };
}
/** The drawing orders of a frame, without the image itself: ['drawImage', x, y, width, height]. */
function drawn(){
    form.paint.calls = [];
    dispatcher.frame();
    return form.paint.calls.map(call => call[0] === 'drawImage' ? ['drawImage', call[1].src, ...call.slice(2, 6)] : call);
}
const images = () => drawn().filter(call => call[0] === 'drawImage' || call[0] === 'clip');

describe('ControlImage: an image in the rectangle of the control', () => {
    it('is a type that is saved: "image"; it does not take the focus', () => {
        const { control } = scene(new FactoryImage());
        assert.ok(Controls.types.includes('image'));
        assert.deepEqual([control.type, control.image, control.imageMode, control.canFocus], ['image', '', 'contain', false]);
    });
    it('contain: whole, not deformed, centred in the rectangle', () => {
        const { x, y } = scene(new FactoryImage(), { image: 'wide.png' });
        assert.deepEqual(images(), [['drawImage', 'wide.png', x + 20, y, 60, 30]]);
        const tall = scene(new FactoryImage(), { image: 'tall.png' });
        assert.deepEqual(images(), [['drawImage', 'tall.png', tall.x + 42.5, tall.y, 15, 30]]);
    });
    it('stretch fills the rectangle; cover fills it without deforming, and none keeps the size of the image: both are cut', () => {
        let { x, y } = scene(new FactoryImage(), { image: 'wide.png', imageMode: 'stretch' });
        assert.deepEqual(images(), [['drawImage', 'wide.png', x, y, 100, 30]]);
        ({ x, y } = scene(new FactoryImage(), { image: 'wide.png', imageMode: 'cover' }));
        assert.deepEqual(images(), [['clip', x, y, 100, 30], ['drawImage', 'wide.png', x, y - 10, 100, 50]]);
        ({ x, y } = scene(new FactoryImage(), { image: 'wide.png', imageMode: 'none' }));
        assert.deepEqual(images(), [['clip', x, y, 100, 30], ['drawImage', 'wide.png', x, y, 200, 100]]);
    });
    it('the image adapts to the rectangle when the control is resized', () => {
        const { control, x, y } = scene(new FactoryImage(), { image: 'wide.png' });
        control.resize.to(200, 100);
        assert.deepEqual(images(), [['drawImage', 'wide.png', x, y, 200, 100]]);
    });
    it('draws nothing without an address, or while the image is not loaded', () => {
        scene(new FactoryImage());
        const before = drawn();
        scene(new FactoryImage(), { visible: false });
        assert.deepEqual(before, drawn(), 'as if it were not there');
        scene(new FactoryImage(), { image: 'missing.png' });
        assert.deepEqual(before, drawn());
    });
    it('being designed, it draws a frame with its address instead, to be seen and taken', () => {
        const { control, x, y } = scene(new FactoryImage(), { image: 'missing.png' });
        form.selecting = true;
        Core.editing = true;
        assert.equal(control.designed, true);
        let calls = drawn();
        assert.ok(calls.some(call => call[0] === 'fillRectangle' && call[1] === x && call[2] === y && call[3] === 100 && call[4] === 30));
        assert.ok(calls.some(call => call[0] === 'drawText' && call.includes('missing.png')));
        control.image = '';
        assert.ok(drawn().some(call => call[0] === 'drawText' && call.includes('image')));
        // Loaded, the image alone.
        control.image = 'wide.png';
        calls = drawn();
        assert.ok(!calls.some(call => call[0] === 'drawText'));
        assert.deepEqual(calls.filter(call => call[0] === 'drawImage'), [['drawImage', 'wide.png', x + 20, y, 60, 30]]);
        Core.editing = false;
    });
    it('imageMode is one of four texts; another one is refused and changes nothing', () => {
        const { control } = scene(new FactoryImage());
        assert.deepEqual(IMAGE_MODES, ['contain', 'cover', 'stretch', 'none']);
        assert.deepEqual(control.stateChoices(), { imageMode: IMAGE_MODES });
        assert.throws(() => { control.imageMode = 'big'; }, /imageMode must be "contain", "cover", "stretch" or "none"/);
        assert.throws(() => control.readState({ imageMode: 'big' }), TypeError);
        assert.throws(() => control.readState({ image: 5 }), TypeError);
        assert.equal(control.imageMode, 'contain');
    });
    it('is written in JSON and created again; what was not changed is not written', () => {
        const { control } = scene(new FactoryImage());
        assert.deepEqual(Object.keys(control.toJSON()), ['type', 'x', 'y', 'width', 'height', 'border']);
        control.image = 'wide.png';
        control.imageMode = 'cover';
        const json = JSON.parse(JSON.stringify(Controls.toJSON(control)));
        assert.deepEqual([json.control.image, json.control.imageMode], ['wide.png', 'cover']);
        const copy = Controls.fromJSON(json);
        assert.deepEqual([copy.type, copy.image, copy.imageMode], ['image', 'wide.png', 'cover']);
    });
});

describe('An image on a button, and as the background of a window', () => {
    it('a button draws its image over its background and under its text', () => {
        const { control, x, y } = scene(new FactoryButton(), { text: "Play", image: 'wide.png' });
        const names = drawn().map(call => call[0]);
        assert.ok(names.indexOf('fillRectangle') < names.indexOf('drawImage') && names.indexOf('drawImage') < names.indexOf('drawText'));
        assert.deepEqual(images().filter(call => call[0] === 'drawImage'), [['drawImage', 'wide.png', x + 20, y, 60, 30]]);
        control.imageMode = 'stretch';
        assert.deepEqual(images().filter(call => call[0] === 'drawImage'), [['drawImage', 'wide.png', x, y, 100, 30]]);
        assert.deepEqual(control.stateChoices(), { imageMode: IMAGE_MODES });
    });
    it('a button without an image is drawn as before, and writes nothing more', () => {
        const { control } = scene(new FactoryButton(), { text: "Play" });
        assert.ok(!drawn().some(call => call[0] === 'drawImage'));
        assert.deepEqual(Object.keys(control.toJSON()), ['type', 'x', 'y', 'width', 'height', 'border', 'text']);
    });
    it('a button keeps its image through JSON, and still clicks', () => {
        const { control } = scene(new FactoryButton(), { image: 'wide.png', imageMode: 'cover' });
        const copy = Controls.fromJSON(JSON.parse(JSON.stringify(Controls.toJSON(control))));
        assert.deepEqual([copy.image, copy.imageMode], ['wide.png', 'cover']);
        let clicks = 0;
        copy.onClick = () => { clicks++; };
        form.add(copy);
        copy.click();
        assert.equal(clicks, 1);
    });
    it('a window draws its image in its content, stretched unless it says otherwise, and keeps it through JSON', () => {
        Core.reset();
        Controls.register(FactoryWindowRecorder);
        dispatcher = new Dispatcher();
        form = new FactoryWindowRecorder().create(10, 10, 300, 200);
        assert.deepEqual([form.image, form.imageMode], ['', 'stretch']);
        assert.ok(!drawn().some(call => call[0] === 'drawImage'));
        form.image = 'wide.png';
        const rect = form.rectangle.rectangleBackground();
        assert.deepEqual(images(), [['drawImage', 'wide.png', rect.x, rect.y, rect.width, rect.height]]);
        form.imageMode = 'contain';
        const copy = Controls.fromJSON(JSON.parse(JSON.stringify(Controls.toJSON(form))));
        assert.deepEqual([copy.image, copy.imageMode], ['wide.png', 'contain']);
    });
});

describe('ThemeImages: an image by a name the program gave', () => {
    it('define(name, source): the name stands for the address; the control that names it draws that image', async () => {
        const { ThemeImages } = await import('../theme.js');
        const { control, x, y } = scene(new FactoryImage(), { image: 'hero' });
        assert.deepEqual(images(), [], 'no image has this address');
        ThemeImages.define('hero', 'wide.png');
        assert.deepEqual([ThemeImages.defined('hero'), ThemeImages.names.includes('hero'), ThemeImages.get('hero'), ThemeImages.get('hero').src], ['wide.png', true, ThemeImages.get('wide.png'), 'wide.png']);
        assert.deepEqual(images(), [['drawImage', 'wide.png', x + 20, y, 60, 30]]);
        // Defined again: the same name shows the other image at the next frame.
        ThemeImages.define('hero', 'tall.png');
        assert.deepEqual(images(), [['drawImage', 'tall.png', x + 42.5, y, 15, 30]]);
        assert.deepEqual([ThemeImages.forget('hero'), ThemeImages.forget('hero'), ThemeImages.defined('hero')], [true, false, null]);
        assert.deepEqual(images(), []);
        assert.equal(control.image, 'hero');
    });
    it('a name and a source are texts that are not empty', async () => {
        const { ThemeImages } = await import('../theme.js');
        assert.throws(() => ThemeImages.define('', 'wide.png'), /the name must be a text/);
        assert.throws(() => ThemeImages.define('hero', ''), /the source must be an address/);
        assert.throws(() => ThemeImages.define('hero', null), TypeError);
    });
});
