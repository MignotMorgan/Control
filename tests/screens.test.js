/** Screens (screens.js): the screens of a program, by their names, one shown at a time. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Screens } from '../screens.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { PaintRecorder } from './helpers.js';

class FactoryWindowRecorder extends FactoryWindow { createPaint(){ return new PaintRecorder(); } }

/** The JSON of a screen with one button, which opens the screen "to". */
function screen(title, to){
    const window = new FactoryWindowRecorder().create(100, 50, 300, 200);
    window.title = title;
    window.add(Object.assign(new FactoryButton().create(20, 20, 120, 32), { id: 'go', text: "Go", actions: { click: { action: 'openScreen', value: to } } }));
    window.add(Object.assign(new FactoryCheckBox().create(20, 80, 120, 24), { id: 'box', text: "Box" }));
    const json = Controls.toJSON(window);
    window.dispose();
    return json;
}
let screens, dispatcher, project;
function scene(){
    Core.reset();
    Core.editing = false;
    Actions.clear();
    Controls.register(FactoryWindowRecorder);
    dispatcher = new Dispatcher();
    project = { project: Screens.version, screens: [{ name: 'menu', screen: screen("Menu", 'options') }, { name: 'options', screen: screen("Options", 'menu') }] };
    screens = new Screens();
}
function click(control){
    const x = control.form.inside.x + control.absolute.x + 5, y = control.form.inside.y + control.absolute.y + 5;
    dispatcher.pointerMove(x, y);
    dispatcher.pointerDown('left', x, y);
    dispatcher.pointerUp('left', x, y);
    dispatcher.frame();
}

describe('Screens: reading a project', () => {
    it('load takes a project and gives its names; nothing is shown yet', () => {
        scene();
        assert.deepEqual([screens.names, screens.current, screens.window], [[], null, null]);
        assert.deepEqual(screens.load(project), ['menu', 'options']);
        assert.deepEqual([screens.names, screens.has('menu'), screens.has('credits'), screens.current, Core.controls.length], [['menu', 'options'], true, false, null, 0]);
    });
    it('a screen alone is a project of one screen, "main"', () => {
        scene();
        assert.deepEqual(screens.load(project.screens[0].screen), ['main']);
        assert.equal(screens.open('main').title, "Menu");
        assert.deepEqual([Screens.isProject(project), Screens.isProject(project.screens[0].screen), Screens.isProject(null), Screens.isProject([])], [true, false, false, false]);
    });
    it('what is not a project is refused, and the screens there were are kept', () => {
        scene();
        screens.load(project);
        const one = project.screens[0];
        assert.throws(() => screens.load(null), /an object is expected/);
        assert.throws(() => screens.load([one]), /an object is expected/);
        assert.throws(() => screens.load({ project: 99, screens: [one] }), /unknown project version 99/);
        assert.throws(() => screens.load({ project: Screens.version, screens: [] }), /at least one screen/);
        assert.throws(() => screens.load({ project: Screens.version, screens: 'menu' }), /at least one screen/);
        assert.throws(() => screens.load({ project: Screens.version, screens: [{ screen: one.screen }] }), /the screen 1 has no name/);
        assert.throws(() => screens.load({ project: Screens.version, screens: [one, { name: ' ', screen: one.screen }] }), /the screen 2 has no name/);
        assert.throws(() => screens.load({ project: Screens.version, screens: [one, one] }), /two screens are named "menu"/);
        assert.throws(() => screens.load({ project: Screens.version, screens: [{ name: 'menu' }] }), /"menu" has no "screen"/);
        assert.deepEqual(screens.names, ['menu', 'options']);
    });
});

describe('Screens: one screen shown at a time', () => {
    it('open shows a screen by its name, in place of the one before; an unknown name changes nothing', () => {
        scene();
        screens.load(project);
        const opened = [];
        screens.onOpen = (name, window) => opened.push([name, window.title]);
        const menu = screens.open('menu');
        assert.deepEqual([menu.title, screens.current, screens.window, Core.controls.length], ["Menu", 'menu', menu, 1]);
        const options = screens.open('options');
        assert.deepEqual([options.title, screens.current, Core.controls.includes(menu), Core.controls.length], ["Options", 'options', false, 1]);
        assert.deepEqual([screens.open('credits'), screens.current, screens.window], [null, 'options', options]);
        assert.deepEqual(opened, [['menu', "Menu"], ['options', "Options"]]);
    });
    it('an action opens the screen its value names: a button of a screen leads to another', () => {
        scene();
        screens.load(project);
        Actions.register('openScreen', (control, value) => screens.open(value));
        screens.open('menu');
        click(screens.window.find('go'));
        assert.deepEqual([screens.current, screens.window.title, Core.controls.length], ['options', "Options", 1]);
        click(screens.window.find('box'));
        assert.equal(screens.window.find('box').checked, true);
        click(screens.window.find('go'));
        click(screens.window.find('go'));
        assert.deepEqual([screens.current, screens.window.find('box').checked], ['options', false], 'a screen is opened as it was drawn');
    });
    it('close closes the screen; a window closed by the user is no longer the current one', () => {
        scene();
        screens.load(project);
        screens.open('menu');
        screens.close();
        assert.deepEqual([screens.current, screens.window, Core.controls.length], [null, null, 0]);
        screens.close();
        screens.open('options').dispose();
        assert.deepEqual([screens.current, screens.window], [null, null]);
        assert.equal(screens.open('menu').title, "Menu");
    });
    it('a screen that cannot be read throws, and the one before stays', () => {
        scene();
        const bad = { version: Controls.version, control: { type: 'rocket', x: 0, y: 0, width: 10, height: 10 } };
        const button = { version: Controls.version, control: { type: 'button', x: 0, y: 0, width: 10, height: 10 } };
        screens.load({ project: Screens.version, screens: [project.screens[0], { name: 'bad', screen: bad }, { name: 'button', screen: button }] });
        const menu = screens.open('menu');
        assert.throws(() => screens.open('bad'), /unknown type "rocket"/);
        assert.throws(() => screens.open('button'), /this screen is not a window/);
        assert.deepEqual([screens.current, screens.window, Core.controls.length], ['menu', menu, 1]);
    });
    it('load while a screen is shown keeps it until another is opened', () => {
        scene();
        screens.load(project);
        const menu = screens.open('menu');
        screens.load(project.screens[1].screen);
        assert.deepEqual([screens.names, screens.window], [['main'], menu]);
        assert.equal(screens.open('main').title, "Options");
        assert.equal(Core.controls.includes(menu), false);
    });
});

describe('Screens: a screen over another', () => {
    it('openOver shows a screen in front of the one that is shown, which waits behind it', () => {
        scene();
        screens.load(project);
        const opened = [];
        screens.onOpen = name => opened.push(name);
        const menu = screens.open('menu');
        const over = screens.openOver('options');
        assert.deepEqual([screens.stack, screens.current, screens.window, over.modal, menu.modal, Core.controls.length], [['menu', 'options'], 'options', over, true, false, 2]);
        assert.deepEqual([Core.modal, Core.blocks(menu), opened], [over, true, ['menu', 'options']]);
        // A click where the screen behind has its check box, beside the one in front, reaches nothing.
        over.move.to(450, 50);
        dispatcher.frame();
        click(menu.find('box'));
        assert.equal(menu.find('box').checked, false);
        click(over.find('box'));
        assert.equal(over.find('box').checked, true);
        assert.deepEqual([screens.openOver('credits'), screens.stack], [null, ['menu', 'options']]);
    });
    it('close closes the screen in front, and the one behind is used again', () => {
        scene();
        screens.load(project);
        const menu = screens.open('menu');
        screens.openOver('options');
        screens.openOver('menu');
        assert.deepEqual(screens.stack, ['menu', 'options', 'menu']);
        assert.equal(screens.close(), true);
        assert.deepEqual([screens.stack, screens.current], [['menu', 'options'], 'options']);
        assert.equal(screens.close(), true);
        assert.deepEqual([screens.stack, screens.window, Core.modal, Core.controls.length], [['menu'], menu, null, 1]);
        click(menu.find('box'));
        assert.equal(menu.find('box').checked, true);
        assert.deepEqual([screens.close(), screens.close(), screens.stack], [true, false, []]);
    });
    it('actions open a screen over another and close it', () => {
        scene();
        project.screens[0].screen.control.children[0].actions = { click: { action: 'openOver', value: 'options' } };
        project.screens[1].screen.control.children[0].actions = { click: 'closeScreen' };
        screens.load(project);
        Actions.register('openOver', (control, value) => screens.openOver(value));
        Actions.register('closeScreen', () => screens.close());
        const menu = screens.open('menu');
        click(menu.find('box'));
        click(menu.find('go'));
        assert.deepEqual(screens.stack, ['menu', 'options']);
        click(screens.window.find('go'));
        assert.deepEqual([screens.stack, screens.window, menu.find('box').checked], [['menu'], menu, true], 'the screen behind kept what was done in it');
    });
    it('open replaces every screen that is shown; closeAll closes them; a window closed by the user leaves the stack', () => {
        scene();
        screens.load(project);
        screens.open('menu');
        screens.openOver('options');
        const alone = screens.open('options');
        assert.deepEqual([screens.stack, screens.window, alone.modal, Core.controls.length], [['options'], alone, false, 1]);
        const over = screens.openOver('menu');
        over.dispose();
        assert.deepEqual([screens.stack, screens.window], [['options'], alone]);
        screens.openOver('menu');
        screens.closeAll();
        assert.deepEqual([screens.stack, screens.current, screens.window, Core.controls.length], [[], null, null, 0]);
    });
    it('nothing is shown: openOver shows the screen all the same', () => {
        scene();
        screens.load(project);
        assert.equal(screens.openOver('menu').title, "Menu");
        assert.deepEqual(screens.stack, ['menu']);
    });
});

describe('Screens: the values of the program, as soon as a screen opens', () => {
    /** A project whose two screens each hold a box that shows a value. */
    function valued(){
        scene();
        for(const [entry, name, checked] of [[project.screens[0], 'sound', true], [project.screens[1], 'music', false]])
            Object.assign(entry.screen.control.children[1], { shows: name, checked });
        screens.load(project);
    }
    it('a screen gives what was drawn when it opens, without waiting for a frame: left at once, it has given it', () => {
        valued();
        const seen = [];
        screens.onOpen = (name, window) => seen.push([name, Core.values.toJSON()]);
        screens.open('menu');
        assert.deepEqual(Core.values.toJSON(), { sound: true });
        // No frame between the two: the first screen is left before it was ever updated.
        screens.open('options');
        assert.deepEqual(Core.values.toJSON(), { sound: true, music: false });
        assert.deepEqual(seen, [['menu', { sound: true }], ['options', { sound: true, music: false }]], 'onOpen already finds them');
    });
    it('a screen takes the values there are when it opens, before its first frame; so does a screen over another', () => {
        valued();
        Core.values.set('sound', false);
        Core.values.set('music', true);
        assert.equal(screens.open('menu').find('box').checked, false);
        assert.equal(screens.openOver('options').find('box').checked, true);
        assert.deepEqual(Core.values.toJSON(), { sound: false, music: true });
    });
    it('followValues() does it for any control and what it contains; a frame later changes nothing more', () => {
        valued();
        const window = Controls.fromJSON(project.screens[0].screen);
        assert.deepEqual(Core.values.toJSON(), {}, 'created outside Screens: at its first frame');
        window.followValues();
        assert.deepEqual(Core.values.toJSON(), { sound: true });
        const told = [];
        Core.values.on(name => told.push(name));
        dispatcher.frame();
        assert.deepEqual(told, []);
    });
});

describe('Screens: the images a project carries with it', () => {
    const PNG = 'data:image/png;base64,AAAA';
    it('images(json) gives them, checked; a screen alone or a project without images has none', async () => {
        scene();
        assert.deepEqual(Screens.images({ ...project, images: { 'logo.png': PNG } }), { 'logo.png': PNG });
        assert.deepEqual([Screens.images(project), Screens.images(project.screens[0].screen), Screens.images({ ...project, images: null })], [{}, {}, {}]);
        assert.throws(() => Screens.images({ ...project, images: [PNG] }), /"images" must be an object/);
        assert.throws(() => Screens.images({ ...project, images: { 'logo.png': 5 } }), /the image "logo.png" must have a name and an address/);
        assert.throws(() => Screens.images({ ...project, images: { 'logo.png': '' } }), TypeError);
    });
    it('load(json) gives their names to the images: a control shows one by its name', async () => {
        const { ThemeImages } = await import('../theme.js');
        scene();
        assert.deepEqual(screens.load({ ...project, images: { 'logo.png': PNG, 'play.png': PNG + 'BB' } }), ['menu', 'options']);
        assert.deepEqual([screens.images, ThemeImages.defined('logo.png'), ThemeImages.defined('play.png'), ThemeImages.defined('other.png')], [['logo.png', 'play.png'], PNG, PNG + 'BB', null]);
        ThemeImages.forget('logo.png');
        ThemeImages.forget('play.png');
    });
    it('a project whose images cannot be read is refused whole: the screens there were are kept', () => {
        scene();
        screens.load(project);
        assert.throws(() => screens.load({ project: Screens.version, screens: [project.screens[0]], images: 'logo.png' }), TypeError);
        assert.deepEqual([screens.names, screens.images], [['menu', 'options'], []]);
    });
});
