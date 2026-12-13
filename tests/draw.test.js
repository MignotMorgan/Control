/** Le dessin (draw.js, form.js) : un pinceau note les appels, on lit ce qui est peint, où et dans quel ordre. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Paint } from '../paint.js';
import { createForm, createControl } from './helpers.js';

/** L'ordre des dessins : les contrôles dont on suit drawBackground. */
function order(form, ...controls){
    const drawn = [];
    for(const control of controls) control.Draw.drawBackground = () => drawn.push(control.id);
    form.draw();
    return drawn;
}

describe('Draw : l\'ordre', () => {
    it('le parent, puis ses enfants, du premier au dernier', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100);
        const a1 = createControl(a, 'a1', 0, 0, 50, 50);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        assert.deepEqual(order(form, form, a, a1, b), ['form', 'a', 'a1', 'b']);
    });
    it('un contrôle invisible n\'est pas dessiné, ses enfants non plus', () => {
        const form = createForm();
        const a = createControl(form, 'a', 0, 0, 100, 100, { visible: false });
        const a1 = createControl(a, 'a1', 0, 0, 50, 50);
        const b = createControl(form, 'b', 0, 0, 100, 100);
        assert.deepEqual(order(form, form, a, a1, b), ['form', 'b']);
    });
    it('le contrôle glissé est dessiné en dernier, transparent et teinté', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80);
        const b = createControl(form, 'b', 200, 0, 100, 100);
        Object.assign(Core.dragdrop, { dragging: true, control: a });
        assert.deepEqual(order(form, form, a, b), ['form', 'b', 'a']);
        assert.deepEqual(form.Paint.named('withAlpha'), [[a.Theme.drag.alpha]]);
        const calls = form.Paint.calls;
        assert.deepEqual(calls.at(-2), ['fillRectangle', 30, 40, 100, 80, a.Theme.drag.color]);
        assert.deepEqual(calls.at(-1), ['endAlpha']);
    });
});

describe('Draw : le fond et les bords', () => {
    it('le fond remplit l\'intérieur, les quatre bords l\'entourent', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80);
        a.customTheme().background.color = 'fond';
        a.customTheme().background.border.color = 'bord';
        form.draw();
        const fills = form.Paint.named('fillRectangle');
        assert.deepEqual(fills.filter(call => call[4] === 'fond'), [[40, 50, 80, 60, 'fond']]);
        assert.deepEqual(fills.filter(call => call[4] === 'bord').map(call => call.slice(0, 4)),
            [[30, 40, 100, 10], [30, 40, 10, 80], [120, 40, 10, 80], [30, 110, 100, 10]]);
    });
    it('un trait de largeur 0 n\'est pas dessiné', () => {
        const form = createForm();
        form.customTheme().background.rectangle.lineWidth = 0;
        form.customTheme().background.border.rectangle.lineWidth = 0;
        form.draw();
        assert.deepEqual([form.Paint.named('strokeRectangleStyled'), form.Paint.named('strokeRectangle')], [[], []]);
    });
    it('avec clip, les enfants sont coupés à l\'intérieur', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80, { clip: true });
        createControl(a, 'a1', 0, 0, 500, 500);
        form.draw();
        assert.deepEqual(form.Paint.named('clip'), [[40, 50, 80, 60]]);
        const calls = form.Paint.calls.map(call => call[0]);
        assert.ok(calls.slice(calls.indexOf('clip'), calls.indexOf('endClip')).includes('fillRectangle'));
    });
    it('les huit poignées ne se voient que sur le contrôle survolé ou saisi, s\'il est redimensionnable', () => {
        const form = createForm();
        const a = createControl(form, 'a', 20, 30, 100, 80, { canResize: true });
        const handles = () => { form.Paint.calls.length = 0; form.draw(); return form.Paint.named('fillRectangle').filter(call => call[2] === 8 && call[3] === 8).length; };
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

describe('Draw : l\'image de fond', () => {
    const drawn = (mode, image) => {
        const form = createForm();
        form.Draw.drawBackgroundImage(10, 20, 200, 100, image, mode);
        return form.Paint.named('drawImage').map(call => call.slice(1));
    };
    const square = { naturalWidth: 100, naturalHeight: 100 };
    const wide = { naturalWidth: 400, naturalHeight: 100 };
    it('stretch remplit le cadre en déformant', () => {
        assert.deepEqual(drawn('stretch', square), [[10, 20, 200, 100]]);
    });
    it('none garde la taille de l\'image', () => {
        assert.deepEqual(drawn('none', wide), [[10, 20, 400, 100]]);
    });
    it('cover couvre tout le cadre, centré, sans déformer', () => {
        assert.deepEqual(drawn('cover', square), [[10, -30, 200, 200]]);
        assert.deepEqual(drawn('cover', wide), [[-90, 20, 400, 100]]);
    });
    it('contain montre toute l\'image, centrée, sans déformer', () => {
        assert.deepEqual(drawn('contain', square), [[60, 20, 100, 100]]);
        assert.deepEqual(drawn('contain', wide), [[10, 45, 200, 50]]);
    });
    it('une image pas encore chargée n\'est pas dessinée', () => {
        assert.deepEqual(drawn('stretch', { naturalWidth: 0, naturalHeight: 0 }), []);
    });
    it('cover et none sont coupés au cadre, pour ne pas couvrir les voisins', () => {
        for(const mode of ['cover', 'none']){
            const form = createForm();
            form.Draw.drawBackgroundImage(10, 20, 200, 100, wide, mode);
            assert.deepEqual(form.Paint.calls.map(call => call[0]), ['clip', 'drawImage', 'endClip'], mode);
            assert.deepEqual(form.Paint.named('clip'), [[10, 20, 200, 100]]);
        }
    });
});

describe('Draw : le pinceau', () => {
    it('un contrôle dessine avec celui de sa fenêtre ; hors de toute fenêtre, il n\'en a pas', () => {
        const form = createForm();
        const a = createControl(null, 'a', 0, 0, 100, 100);
        const a1 = createControl(a, 'a1', 0, 0, 50, 50);
        assert.equal(a1.Paint, null);
        form.add(a);
        assert.deepEqual([a.Paint === form.Paint, a1.Paint === form.Paint], [true, true]);
    });
    it('Paint est un contrat : chaque méthode qu\'un support doit fournir lève une erreur qui la nomme', () => {
        const paint = new Paint();
        // Ce que Paint fait lui-même : noter l'image, et les ordres de dessin, qui appellent une méthode render….
        const own = ['constructor', 'begin', 'end', 'invalidate', 'direct', 'imageVersion', 'clear', 'strokeRectangle', 'fillRectangle',
            'drawLine', 'drawText', 'strokeRectangleStyled', 'withAlpha', 'clipRectangle', 'drawImage', 'drawImagePart'];
        const names = Object.getOwnPropertyNames(Paint.prototype).filter(name => !own.includes(name));
        assert.ok(names.length >= 19);
        for(const name of names) assert.throws(() => paint[name](), new RegExp('Paint\\.' + name + '\\('));
    });
    it('hors d\'une image, un ordre de dessin appelle tout de suite la méthode render… du support', () => {
        const paint = new Paint();
        const orders = { clear: 'renderClear', strokeRectangle: 'renderStrokeRectangle', fillRectangle: 'renderFillRectangle', drawLine: 'renderLine',
            strokeRectangleStyled: 'renderStrokeRectangleStyled', drawImage: 'renderImage', drawImagePart: 'renderImagePart' };
        for(const [order, render] of Object.entries(orders)) assert.throws(() => paint[order](), new RegExp('Paint\\.' + render + '\\('));
        assert.throws(() => paint.drawText(0, 0, 'a'), /Paint\.renderText\(/);
        assert.throws(() => paint.withAlpha(0.5, () => {}), /Paint\.renderAlpha/);
        assert.throws(() => paint.clipRectangle(0, 0, 1, 1, () => {}), /Paint\.renderClip/);
    });
});
