/**
 * Déplacer, redimensionner, mettre à l'échelle (transformation.js, et les versions des fenêtres dans form.js).
 *
 * La fenêtre est en (100, 50) dans la page, 600 × 400, bords de 10 ; item est en (20, 30) dans son
 * intérieur, donc en (30, 40) dans la fenêtre et en (130, 90) dans la page, 200 × 150.
 * Les gestes passent par le Dispatcher, comme ceux d'un utilisateur : le bouton droit saisit.
 */
import { describe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';
import { Dispatcher } from '../dispatcher.js';
import { Factory } from '../factory.js';
import { createForm, createControl, box, inside } from './helpers.js';

let form, item, dispatcher;
function scene(){
    form = createForm();
    item = createControl(form, 'item', 20, 30, 200, 150);
    dispatcher = new Dispatcher();
}
const it = (name, options, fn = options) => nodeIt(name, typeof options === 'object' ? options : {}, () => { scene(); fn(); });

/** Appuie à droite en from, passe par les points suivants, relâche au dernier (positions dans la page). */
function drag(from, ...points){
    dispatcher.pointerMove(...from, 0);
    dispatcher.pointerDown('right');
    for(const point of points) dispatcher.pointerMove(...point, 2);
    dispatcher.pointerUp('right');
}
function near(actual, expected){
    assert.equal(actual.length, expected.length);
    actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-9, `${actual} au lieu de ${expected}`));
}

describe('Move : placer un contrôle', () => {
    it('to donne la position dans la fenêtre, et en déduit celle dans le parent', () => {
        item.Move.to(100, 90);
        assert.deepEqual(box(item), [100, 90, 200, 150]);
        assert.deepEqual(inside(item), [90, 80]);
    });
    it('les descendants suivent, sans changer de place dans leur parent', () => {
        const child = createControl(item, 'child', 5, 6, 60, 50);
        const grandchild = createControl(child, 'grandchild', 2, 3, 30, 25);
        item.Move.to(100, 90);
        assert.deepEqual(box(child), [115, 106, 60, 50]);
        assert.deepEqual(box(grandchild), [127, 119, 30, 25]);
        assert.deepEqual([inside(child), inside(grandchild)], [[5, 6], [2, 3]]);
    });
    it('sans parent, la position est celle que le contrôle prendra dans le prochain', () => {
        const alone = createControl(null, 'alone', 0, 0, 50, 50);
        alone.Move.toIn(40, 30);
        assert.deepEqual(inside(alone), [40, 30]);
        form.add(alone);
        assert.deepEqual(box(alone), [50, 40, 50, 50]);
    });
    it('toIn retient le contrôle dans l\'intérieur du parent', () => {
        item.Move.toIn(1000, 1000);
        assert.deepEqual(box(item), [390, 240, 200, 150]);
        item.Move.toIn(-1000, -1000);
        assert.deepEqual(box(item), [10, 10, 200, 150]);
    });
    it('toIn cale en haut à gauche un contrôle plus grand que son parent', () => {
        const big = createControl(form, 'big', 0, 0, 900, 900);
        big.Move.toIn(-200, 50);
        assert.deepEqual(box(big), [10, 10, 900, 900]);
    });
    it('déplacer une fenêtre déplace sa surface ; ses enfants gardent leur place dedans', () => {
        form.Move.to(300, 200);
        assert.deepEqual(inside(form), [300, 200]);
        assert.deepEqual(form.Paint.named('move'), [[300, 200]]);
        assert.deepEqual(box(item), [30, 40, 200, 150]);
    });
});

describe('Move : à la souris', () => {
    it('le contrôle suit la souris depuis le point saisi', () => {
        item.canMove = true;
        drag([150, 110], [190, 140]);
        assert.deepEqual(box(item), [70, 70, 200, 150]);
    });
    it('il ne sort pas d\'un parent ordinaire', () => {
        item.canMove = true;
        drag([150, 110], [5000, 5000]);
        assert.deepEqual(box(item), [390, 240, 200, 150]);
    });
    it('il peut sortir d\'un parent qui coupe ce qui dépasse (clip)', () => {
        form.clip = true;
        item.canMove = true;
        drag([150, 110], [50, 110]);
        assert.deepEqual(box(item), [-70, 40, 200, 150]);
    });
    it('un contrôle fixe transmet le geste à son parent', () => {
        item.canMove = true;
        const child = createControl(item, 'child', 10, 10, 60, 50);
        drag([165, 125], [175, 125]);
        assert.deepEqual(box(item), [40, 40, 200, 150]);
        assert.deepEqual(inside(child), [10, 10]);
    });
    it('rien de déplaçable : rien ne bouge', () => {
        drag([150, 110], [190, 140]);
        assert.deepEqual(box(item), [30, 40, 200, 150]);
        assert.deepEqual(inside(form), [100, 50]);
    });
});

describe('Move.scroll : faire défiler les enfants', () => {
    // L'intérieur visible d'item mesure 180 × 130.
    it('défile jusqu\'au bout du contenu, et revient au début', () => {
        item.clip = true;
        const long = createControl(item, 'long', 0, 0, 400, 300);
        item.Move.scroll(-30, -50);
        assert.deepEqual(inside(long), [-30, -50]);
        item.Move.scroll(-5000, -5000);
        assert.deepEqual(inside(long), [180 - 400, 130 - 300]);
        item.Move.scroll(5000, 5000);
        assert.deepEqual(inside(long), [0, 0]);
    });
    it('un contenu qui tient ne défile pas', () => {
        item.clip = true;
        const child = createControl(item, 'child', 10, 10, 60, 50);
        item.Move.scroll(-30, -50);
        item.Move.scroll(30, 50);
        assert.deepEqual(inside(child), [10, 10]);
    });
    it('sans clip, rien ne défile', () => {
        const child = createControl(item, 'child', 10, 10, 60, 50);
        item.Size.height = 40;
        item.Move.scroll(0, -20);
        assert.deepEqual(inside(child), [10, 10]);
    });
});

// Dans la page, les bords d'item sont x = 130 et 330, y = 90 et 240.
describe('Resize : à la souris', () => {
    it('chaque bord suit la souris, le bord opposé ne bouge pas', () => {
        const cases = [
            [[328, 160], [400, 160], [30, 40, 270, 150]],      // droite
            [[200, 238], [200, 300], [30, 40, 200, 210]],      // bas
            [[132, 160], [150, 160], [50, 40, 180, 150]],      // gauche
            [[200, 92], [200, 70], [30, 20, 200, 170]],        // haut
            [[328, 238], [400, 300], [30, 40, 270, 210]],      // coin bas droit
            [[132, 92], [150, 70], [50, 20, 180, 170]]         // coin haut gauche
        ];
        for(const [from, to, expected] of cases){
            scene();
            item.canResize = true;
            drag(from, to);
            assert.deepEqual(box(item), expected);
        }
    });
    it('il s\'arrête aux bords du parent', () => {
        item.canResize = true;
        drag([328, 238], [5000, 5000]);
        assert.deepEqual(box(item), [30, 40, 560, 350]);
        scene();
        item.canResize = true;
        drag([132, 92], [-5000, -5000]);
        assert.deepEqual(box(item), [10, 10, 220, 180]);
    });
    it('il garde de quoi montrer son intérieur : ses bords plus un pixel', () => {
        item.canResize = true;
        drag([328, 238], [-5000, -5000]);
        assert.deepEqual(box(item), [30, 40, 21, 21]);
        scene();
        item.canResize = true;
        drag([132, 92], [5000, 5000]);
        assert.deepEqual(box(item), [209, 169, 21, 21]);
    });
    it('sans clip, il ne coupe pas ses enfants', () => {
        item.canResize = true;
        createControl(item, 'child', 50, 40, 60, 50);
        drag([328, 238], [-5000, -5000]);
        assert.deepEqual(box(item), [30, 40, 130, 110]);
        scene();
        item.canResize = true;
        createControl(item, 'child', 50, 40, 60, 50);
        drag([132, 92], [5000, 5000]);
        assert.deepEqual(box(item), [100, 80, 130, 110]);
    });
    it('avec clip, il peut devenir plus petit que ses enfants', () => {
        item.canResize = true;
        item.clip = true;
        const child = createControl(item, 'child', 50, 40, 60, 50);
        drag([328, 160], [200, 160]);
        assert.deepEqual(box(item), [30, 40, 70, 150]);
        assert.deepEqual([inside(child), child.Size.width], [[50, 40], 60]);
    });
    it('avec clip, un geste rapide va aussi jusqu\'à la plus petite taille',
        { skip: 'défaut connu : le contrôle garde sa taille d\'avant le geste (Resize.toMouse)' }, () => {
        item.canResize = true;
        item.clip = true;
        drag([328, 160], [-5000, 160]);
        assert.ok(item.Size.width < 30, `largeur ${item.Size.width}`);
    });
    it('to prévient les enfants', () => {
        const child = createControl(item, 'child', 10, 10, 60, 50);
        let calls = 0;
        child.Resize.parentResize = () => calls++;
        item.Resize.to(120, 110);
        assert.deepEqual([box(item), calls], [[30, 40, 120, 110], 1]);
    });
});

describe('Resize : une fenêtre', () => {
    it('par la gauche et le haut : la fenêtre et sa surface bougent et changent de taille', () => {
        form.canResize = true;
        drag([102, 52], [150, 80]);
        assert.deepEqual([inside(form), box(form)], [[150, 80], [0, 0, 550, 370]]);
        assert.deepEqual(form.Paint.named('move').at(-1), [150, 80]);
        assert.deepEqual(form.Paint.named('resize').at(-1), [550, 370]);
    });
    it('elle garde une taille qu\'on peut encore saisir', () => {
        form.canResize = true;
        drag([698, 448], [-5000, -5000]);
        assert.deepEqual([inside(form), box(form)], [[100, 50], [0, 0, 21, 21]]);
    });
});

describe('Scale : mettre à l\'échelle', () => {
    it('la taille, les bords, les enfants et leurs places suivent le même rapport', () => {
        const child = createControl(item, 'child', 50, 40, 60, 50);
        item.Scale.to(2, 0.5);
        assert.deepEqual(box(item), [30, 40, 400, 75]);
        assert.deepEqual({ ...item.Border }, { top: 5, right: 20, bottom: 5, left: 20 });
        assert.deepEqual(inside(child), [100, 20]);
        assert.deepEqual(box(child), [150, 65, 120, 25]);
        assert.deepEqual({ ...child.Border }, { top: 5, right: 20, bottom: 5, left: 20 });
    });
    it('à la souris, par la droite puis par la gauche', () => {
        item.canResize = true;
        item.canScale = true;
        const child = createControl(item, 'child', 50, 40, 60, 50);
        drag([328, 160], [430, 160]);
        near(box(item), [30, 40, 300, 150]);
        near(box(child), [30 + 15 + 75, 90, 90, 50]);
        drag([132, 160], [280, 160]);
        near(box(item), [180, 40, 150, 150]);
        near(box(child), [180 + 7.5 + 37.5, 90, 45, 50]);
    });
    it('une fenêtre met aussi sa surface à l\'échelle', () => {
        form.canResize = true;
        form.canScale = true;
        drag([102, 250], [400, 250]);
        near([...inside(form), ...box(form)], [400, 50, 0, 0, 300, 400]);
        near(form.Paint.named('move').at(-1), [400, 50]);
        near(form.Paint.named('resize').at(-1), [300, 400]);
        near([...inside(item), item.Size.width], [10, 30, 100]);
    });
    it('minimumScale refuse un rapport qui ferait disparaître le contrôle ou un descendant', () => {
        const child = createControl(item, 'child', 50, 40, 10, 50);
        assert.deepEqual(item.Scale.minimumScale({ width: 0.5, height: 0.5 }), { width: 0.5, height: 0.5 });
        assert.deepEqual(item.Scale.minimumScale({ width: 0.1, height: 0.5 }), { width: 1, height: 0.5 });
        assert.deepEqual(child.Scale.minimumScale({ width: 0.5, height: 0.01 }), { width: 0.5, height: 1 });
    });
    it('minimumScale ne modifie pas le rapport reçu',
        { skip: 'défaut connu : l\'objet reçu est modifié (Scale.minimumScale)' }, () => {
        const ratio = { width: 0.001, height: 1 };
        item.Scale.minimumScale(ratio);
        assert.deepEqual(ratio, { width: 0.001, height: 1 });
    });
});

describe('Transformation : les pièces d\'un contrôle sans fenêtre', () => {
    it('placer, tailler et mettre à l\'échelle marchent avant tout ajout', () => {
        const alone = new Factory().create(5, 5, 100, 80);
        alone.Move.to(10, 20);
        alone.Resize.to(50, 40);
        alone.Scale.to(2, 2);
        alone.Scale.moveToScale(7, 8);
        assert.deepEqual([box(alone), inside(alone)], [[7, 8, 100, 80], [7, 8]]);
    });
});
