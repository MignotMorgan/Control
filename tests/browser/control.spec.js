/**
 * Ce qu'un faux navigateur ne peut pas prouver : les vrais événements, le presse-papiers, la densité,
 * le défilement. La logique de Control, elle, est vérifiée sans navigateur dans tests/*.test.js.
 */
import { test, expect } from '@playwright/test';

const inBox = [80, 80];
const inText = [180, 280];

let errors;
test.beforeEach(({ page }) => {
    errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if(message.type() === 'error') errors.push(message.text()); });
});
test.afterEach(() => expect(errors, 'les erreurs de la page').toEqual([]));

async function openScene(page){
    await page.goto('/tests/browser/page.html');
    await page.waitForFunction(() => window.scene);
}
/** [x, y, largeur, hauteur] du contrôle, dans sa fenêtre. */
function place(page, name){
    return page.evaluate(name => {
        const { Absolute, Size } = window.scene[name];
        return [Absolute.x, Absolute.y, Size.width, Size.height];
    }, name);
}
const textOf = page => page.evaluate(() => window.scene.text.text);
/** Un clic, ou un toucher sur un téléphone. */
const tap = (page, hasTouch, x, y) => hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

test.describe('partout', () => {
    test('la liste des démos s\'ouvre sans erreur', async ({ page }) => {
        await page.goto('/examples/');
        await expect(page.getByRole('link')).toHaveCount(4);
    });

    for(const demo of ['basic-controls.html', 'controls.html', 'rich-text.html', 'embedded.html'])
        test(`la démo ${demo} s'ouvre sans erreur`, async ({ page }) => {
            await page.goto('/examples/' + demo);
            await expect(page.locator('canvas').first()).toBeVisible();
            // Quelques images sont dessinées : une erreur de dessin se verrait.
            await page.evaluate(() => new Promise(done => {
                let left = 10;
                const next = () => --left === 0 ? done() : requestAnimationFrame(next);
                requestAnimationFrame(next);
            }));
        });

    test('le canvas a les pixels de l\'écran, jusqu\'à deux par pixel de page, et garde le doigt pour lui', async ({ page }) => {
        await openScene(page);
        const canvas = await page.evaluate(() => {
            const element = document.querySelector('canvas');
            return { width: element.width, shown: element.offsetWidth, density: devicePixelRatio, touch: getComputedStyle(element).touchAction };
        });
        expect(canvas.shown).toBe(340);
        expect(canvas.width).toBe(Math.round(340 * Math.min(2, canvas.density)));
        expect(canvas.touch).toBe('none');
    });

    test('au repos, rien n\'est peint ; un changement est peint, et l\'image est celle d\'un dessin complet', async ({ page, hasTouch }) => {
        await openScene(page);
        await page.evaluate(() => {
            window.frames_ = count => new Promise(done => {
                const next = () => --count === 0 ? done() : requestAnimationFrame(next);
                requestAnimationFrame(next);
            });
            // Compte tout ce qui est peint sur un canvas.
            window.painted = 0;
            const prototype = CanvasRenderingContext2D.prototype;
            for(const name of ['clearRect', 'fillRect', 'strokeRect', 'fillText', 'stroke', 'drawImage']){
                const real = prototype[name];
                prototype[name] = function(...values){ window.painted++; return real.apply(this, values); };
            }
        });
        /** Ce qui est peint pendant vingt images. */
        const paintedNow = () => page.evaluate(async () => { await window.frames_(3); window.painted = 0; await window.frames_(20); return window.painted; });
        /** L'image montrée est-elle celle qu'un dessin complet donne ? */
        const exact = () => page.evaluate(async () => {
            await window.frames_(3);
            const canvas = document.querySelector('canvas');
            const shown = canvas.toDataURL();
            window.scene.form.Paint.invalidate();
            await window.frames_(2);
            return shown === canvas.toDataURL();
        });
        expect(await paintedNow()).toBe(0);
        expect(await exact()).toBe(true);

        // Un changement fait par le programme, sans aucun événement, est peint.
        expect(await page.evaluate(async () => { window.painted = 0; window.scene.text.setText('abc'); await window.frames_(3); return window.painted; })).toBeGreaterThan(0);
        expect(await exact()).toBe(true);
        expect(await paintedNow()).toBe(0);

        // Un contrôle survolé ou touché, puis un champ qui a le focus : l'image reste exacte.
        await tap(page, hasTouch, ...inBox);
        expect(await exact()).toBe(true);
        await tap(page, hasTouch, ...inText);
        await page.keyboard.type('é');
        // Le curseur clignote : il peut changer entre les deux lectures, d'où le deuxième essai.
        expect(await exact() || await exact()).toBe(true);
    });

    test('les contrôles de base : clic, case à cocher, Espace sans défiler', async ({ page, hasTouch }) => {
        await page.goto('/examples/basic-controls.html');
        // La page peut défiler : Espace le ferait, si le bouton ne s'en servait pas.
        await page.evaluate(async () => {
            document.body.style.height = '4000px';
            const { Core } = await import('/core.js');
            window.find = text => Core.controls[0].children.find(control => String(control.text).startsWith(text));
        });
        const count = () => page.evaluate(() => window.find('Compteur').text);
        const more = [185, 93];
        await tap(page, hasTouch, ...more);
        expect(await count()).toBe('Compteur : 1');
        await page.keyboard.press(' ');
        await page.keyboard.press('Enter');
        expect(await count()).toBe('Compteur : 3');
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);

        // La case désactive les boutons.
        await tap(page, hasTouch, 50, 140);
        expect(await page.evaluate(() => [window.find('Boutons').checked, window.find('+1').enabled])).toEqual([false, false]);
        await tap(page, hasTouch, ...more);
        expect(await count()).toBe('Compteur : 3');
    });

    test('la barre se glisse hors d\'elle-même ; la liste se parcourt au clavier et à la molette', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'à la souris');
        await page.goto('/examples/basic-controls.html');
        await page.evaluate(async () => {
            document.body.style.height = '4000px';
            const { Core } = await import('/core.js');
            window.find = text => Core.controls[0].children.find(control => String(control.text).startsWith(text));
            window.list = Core.controls[0].children.find(control => control.items);
        });
        // La barre : 170 px, une poignée de 16 au moins, à 30 %.
        await page.mouse.move(225, 178);
        await page.mouse.down();
        await page.mouse.move(600, 500, { steps: 4 });
        await page.waitForTimeout(100);
        expect(await page.evaluate(() => window.find('Volume').text)).toBe('Volume : 100');
        await page.mouse.up();

        await page.mouse.click(100, 222);
        await page.keyboard.press('ArrowDown');
        expect(await page.evaluate(() => window.find('Choisie').text)).toBe('Choisie : Ligne 2');
        await page.keyboard.press('End');
        expect(await page.evaluate(() => [window.find('Choisie').text, window.scrollY])).toEqual(['Choisie : Ligne 1000', 0]);
        await page.keyboard.press('Home');
        await page.mouse.wheel(0, 100);
        await expect.poll(() => page.evaluate(() => window.list.scrollBar.value)).toBeGreaterThan(0);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('Tab passe d\'un contrôle à l\'autre, et laisse la page tranquille', async ({ page, hasTouch }) => {
        test.skip(hasTouch, 'au clavier');
        await page.goto('/examples/basic-controls.html');
        const focused = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const control = Core.focus;
            return control.text ?? control.constructor.name;
        });
        await page.mouse.click(80, 93);
        const seen = [await focused()];
        for(let i = 0; i < 5; i++){ await page.keyboard.press('Tab'); seen.push(await focused()); }
        expect(seen).toEqual(['−1', '+1', 'Boutons utilisables', 'ControlScrollBar', 'ControlList', '−1']);
        await page.keyboard.press('Shift+Tab');
        expect(await focused()).toBe('ControlList');
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    });

    test('Espace va au champ de la page qui a le focus, pas au bouton de Control', async ({ page }) => {
        await page.goto('/examples/basic-controls.html');
        await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            Core.controls[0].children.find(control => control.text === '+1').focus();
            const host = document.createElement('input');
            document.body.append(host);
            host.focus();
            window.title = Core.controls[0].children[0];
        });
        await page.keyboard.type('a b');
        expect(await page.evaluate(() => document.querySelector('input').value)).toBe('a b');
        expect(await page.evaluate(() => window.title.text)).toBe('Compteur : 0');
    });

    test('écrire : lettres, accents, émojis, et les touches que le navigateur ne doit pas prendre', async ({ page, hasTouch }) => {
        await openScene(page);
        await tap(page, hasTouch, ...inText);
        await page.keyboard.type('abc');
        await page.keyboard.insertText('é😀');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        await page.keyboard.type('xy');
        await page.keyboard.press('Backspace');
        expect((await textOf(page)).split('\n').map(line => line.trim())).toEqual(['abcé😀', 'x']);
    });

    test('la barre d\'outils de la démo agit sur la sélection, sans la perdre', async ({ page, hasTouch }) => {
        await page.goto('/examples/rich-text.html');
        const editor = () => page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const focus = Core.focus;
            return focus && { selected: focus.selectionEnd - focus.selectionStart, bold: focus.currentStyle().bold };
        });
        const [x, y] = await page.evaluate(async () => {
            const { Core } = await import('/core.js');
            const form = Core.controls[0];
            const control = form.children.find(child => child.insertAtCursor) ?? form;
            return [form.Inside.x + control.Absolute.x + 60, form.Inside.y + control.Absolute.y + 40];
        });
        await tap(page, hasTouch, x, y);
        await page.keyboard.press('Control+a');
        const before = await editor();
        expect(before.selected).toBeGreaterThan(100);
        const bold = page.getByRole('button', { name: 'G', exact: true });
        await (hasTouch ? bold.tap() : bold.click());
        expect(await editor()).toEqual({ selected: before.selected, bold: !before.bold });
    });
});

test.describe('à la souris', () => {
    test.skip(({ hasTouch }) => hasTouch, 'un téléphone n\'a pas de souris');
    test.beforeEach(({ page }) => openScene(page));

    test('le bouton droit déplace, puis redimensionne par un bord', async ({ page }) => {
        await page.mouse.move(...inBox);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(100, 110, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        expect(await place(page, 'box')).toEqual([40, 50, 100, 100]);

        await page.mouse.move(148, 110);
        await expect(page.locator('body')).toHaveCSS('cursor', 'ew-resize');
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(170, 110, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        expect(await place(page, 'box')).toEqual([40, 50, 120, 100]);
    });

    test('deux boutons tenus ensemble sont suivis séparément', async ({ page }) => {
        const held = () => page.evaluate(() => [window.scene.Core.mouse.left, window.scene.Core.mouse.right]);
        await page.mouse.move(...inBox);
        await page.mouse.down();
        await page.mouse.down({ button: 'right' });
        expect(await held()).toEqual([true, true]);
        await page.mouse.up();
        expect(await held()).toEqual([false, true]);
        await page.mouse.up({ button: 'right' });
        expect(await held()).toEqual([false, false]);
    });

    test('couper puis coller passe par le presse-papiers du système', async ({ page, browserName }) => {
        // Même une zone de texte ordinaire, sans Control, colle alors un texte vide.
        test.skip(browserName === 'webkit' && process.platform === 'win32', 'WebKit pour Windows perd le texte écrit par la page');
        await page.mouse.click(...inText);
        await page.keyboard.type('abc');
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.press('ControlOrMeta+x');
        expect(await textOf(page)).toBe('');
        await page.keyboard.press('ControlOrMeta+v');
        await page.keyboard.press('ControlOrMeta+v');
        await expect.poll(() => textOf(page)).toBe('abcabc');
    });

    test('la molette fait défiler la page quand le contrôle ne s\'en sert pas', async ({ page }) => {
        await page.mouse.move(...inBox);
        await page.mouse.wheel(0, 200);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    });
});

test.describe('au doigt', () => {
    test.skip(({ hasTouch }) => !hasTouch, 'il faut un écran tactile');
    test.beforeEach(({ page }) => openScene(page));

    test('un toucher est un clic, et ne laisse aucun survol', async ({ page }) => {
        await page.evaluate(() => {
            window.calls = [];
            for(const name of ['leftDown', 'leftUp', 'leave']) window.scene.box.Mouse[name] = () => window.calls.push(name);
        });
        await page.touchscreen.tap(...inBox);
        expect(await page.evaluate(() => [window.calls, window.scene.Core.mousehover.control])).toEqual([['leftDown', 'leftUp', 'leave'], null]);
    });

    test('un toucher dans un champ de texte donne le focus à la zone de saisie', async ({ page }) => {
        await page.touchscreen.tap(...inText);
        await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('TEXTAREA');
    });

    test('glisser un contrôle, puis en déplacer un autre par un appui long', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Playwright ne sait faire glisser un doigt que dans Chromium');
        const session = await page.context().newCDPSession(page);
        const finger = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });

        await finger('touchStart', [190, 50]);
        for(let i = 1; i <= 5; i++) await finger('touchMove', [190 + i * 8, 50 + i * 4]);
        expect(await page.evaluate(() => window.scene.Core.dragdrop.dragging)).toBe(true);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        await finger('touchEnd');

        await finger('touchStart', inBox);
        await page.waitForFunction(() => window.scene.Core.mouse.right);
        await finger('touchMove', [105, 80]);
        await finger('touchMove', [110, 100]);
        await finger('touchEnd');
        expect(await place(page, 'box')).toEqual([50, 40, 100, 100]);
    });
});
