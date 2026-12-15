/** Values (values.js): the values of a program by their names, and the controls that show one (control.shows). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Control } from '../control.js';
import { Factory } from '../factory.js';
import { Dispatcher } from '../dispatcher.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Values } from '../values.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryDropDown } from '../Controls/controldropdown.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryTabs } from '../Controls/controltabs.js';
import { createForm } from './helpers.js';

describe('Values: the values of a program', () => {
    it('set, get, has, names, remove, clear', () => {
        const values = new Values();
        assert.deepEqual([values.get('music'), values.has('music'), values.names], [undefined, false, []]);
        values.set('music', true);
        values.set('volume', 60);
        values.set('player', "Morgan");
        assert.deepEqual([values.get('music'), values.get('volume'), values.get('player'), values.has('music'), values.names], [true, 60, "Morgan", true, ['music', 'volume', 'player']]);
        assert.deepEqual([values.remove('volume'), values.remove('volume'), values.names], [true, false, ['music', 'player']]);
        values.clear();
        assert.deepEqual(values.names, []);
    });
    it('a value is a text, a number or a boolean, under a name', () => {
        const values = new Values();
        assert.throws(() => values.set('', 1), /name must be a text/);
        assert.throws(() => values.set(3, 1), /name must be a text/);
        for(const refused of [null, undefined, NaN, Infinity, {}, [], () => {}]) assert.throws(() => values.set('x', refused), /a text, a number or a boolean/);
        assert.deepEqual(values.names, []);
    });
    it('the listeners are told each change, with the value before; the same value again tells nothing', () => {
        const values = new Values(), told = [];
        const off = values.on((name, value, before) => told.push([name, value, before]));
        values.on(values.on.bind(values, () => {}) && (() => {}));
        values.set('volume', 60);
        values.set('volume', 60);
        values.set('volume', 70);
        values.remove('volume');
        assert.deepEqual(told, [['volume', 60, undefined], ['volume', 70, 60], ['volume', undefined, 70]]);
        off();
        values.set('volume', 10);
        assert.equal(told.length, 3);
        assert.throws(() => values.on('nothing'), /must be a function/);
    });
    it('toJSON gives them all; load sets those it is given, and leaves out what is not a value', () => {
        const values = new Values();
        values.set('music', true);
        values.load({ volume: 60, music: false, bad: null, list: [1], '': 3 });
        assert.deepEqual(values.toJSON(), { music: false, volume: 60 });
        values.load(null);
        values.load([1, 2]);
        values.load('text');
        assert.deepEqual(JSON.parse(JSON.stringify(values)), { music: false, volume: 60 });
    });
    it('keep reads what a place holds, then writes there after each change', () => {
        const held = new Map([['game', { volume: 40 }]]);
        const storage = { get: key => held.get(key) ?? null, set: (key, value) => { held.set(key, JSON.parse(JSON.stringify(value))); return true; } };
        const values = new Values();
        const stop = values.keep(storage, 'game');
        assert.equal(values.get('volume'), 40);
        values.set('music', true);
        assert.deepEqual(held.get('game'), { volume: 40, music: true });
        stop();
        values.set('music', false);
        assert.deepEqual(held.get('game'), { volume: 40, music: true });
        const empty = new Values();
        empty.keep(storage, 'nothing');
        assert.deepEqual(empty.names, []);
    });
    it('each desktop has its values; reset empties them', () => {
        Core.reset();
        Core.values.set('volume', 60);
        Core.reset();
        assert.deepEqual([Core.values instanceof Values, Core.values.names], [true, []]);
    });
});

// A control of the program: it says in which property it shows a value.
class Gauge extends Control {
    value = 30;
    valueKey = 'value';
    writeState(){ return { ...super.writeState(), value: this.value }; }
}
class FactoryGauge extends Factory {
    static type = 'gauge';
    createControl(){ return new Gauge(); }
}

let form, dispatcher;
function scene(){
    form = createForm();
    Core.editing = false;
    Actions.clear();
    dispatcher = new Dispatcher();
}
function put(factory, id, shows, properties = {}){
    const control = Object.assign(factory.create(20, 20, 100, 30), { id, shows }, properties);
    form.add(control);
    return control;
}
const frame = () => dispatcher.frame();

describe('A control shows a value of the program', () => {
    it('a control names no value by default, and then nothing is written nor kept', () => {
        scene();
        const box = put(new FactoryCheckBox(), 'box', "");
        frame();
        assert.deepEqual([box.shows, box.valueKey, 'shows' in box.write(), Core.values.names], ["", 'checked', false, []]);
        assert.equal(new Factory().create(0, 0, 10).valueKey, null);
    });
    it('nobody gave the value yet: the control gives what was drawn', () => {
        scene();
        put(new FactoryCheckBox(), 'box', 'music', { checked: true });
        assert.equal(Core.values.has('music'), false);
        frame();
        assert.equal(Core.values.get('music'), true);
    });
    it('the value is there: the control takes it when its screen opens, without telling change', () => {
        scene();
        let changes = 0;
        Core.values.set('music', false);
        const box = put(new FactoryCheckBox(), 'box', 'music', { checked: true });
        box.onChange = () => changes++;
        frame();
        assert.deepEqual([box.checked, changes, Core.values.get('music')], [false, 0, false]);
    });
    it('the user changes the control: the value follows; the program changes the value: the control follows', () => {
        scene();
        const box = put(new FactoryCheckBox(), 'box', 'music');
        frame();
        box.click();
        frame();
        assert.equal(Core.values.get('music'), true);
        Core.values.set('music', false);
        frame();
        assert.equal(box.checked, false);
        box.checked = true;
        frame();
        assert.equal(Core.values.get('music'), true, 'written by the code too');
    });
    it('two controls that name the same value follow each other', () => {
        scene();
        const first = put(new FactoryScrollBar(), 'first', 'volume', { value: 20 });
        const second = put(new FactoryGauge(), 'second', 'volume');
        const label = put(new FactoryLabel(), 'label', 'volume', { text: "?" });
        frame();
        frame();
        assert.deepEqual([first.value, second.value, label.text, Core.values.get('volume')], [20, 20, "20", 20]);
        second.value = 75;
        frame();
        frame();
        assert.deepEqual([first.value, second.value, label.text], [75, 75, "75"]);
    });
    it('each kind shows it in its own property: checked, value, selectedIndex, text', () => {
        scene();
        const list = put(new FactoryList(), 'list', 'level', { items: ["a", "b", "c"] });
        const drop = put(new FactoryDropDown(), 'drop', 'level', { items: ["a", "b", "c"] });
        const text = put(new FactoryText(), 'text', 'player');
        const tabs = put(new FactoryTabs(), 'tabs', 'page');
        tabs.addPage("One", new Factory().create(0, 0, 10));
        tabs.addPage("Two", new Factory().create(0, 0, 10));
        Core.values.load({ level: 2, player: "Morgan", page: 1 });
        frame();
        assert.deepEqual([list.selectedIndex, drop.selectedIndex, text.text, tabs.selectedIndex], [2, 2, "Morgan", 1]);
        list.select(0);
        text.setText("Ana");
        tabs.select(0);
        frame();
        frame();
        assert.deepEqual([drop.selectedIndex, Core.values.toJSON()], [0, { level: 0, player: "Ana", page: 0 }]);
        assert.deepEqual([list.valueKey, drop.valueKey, text.valueKey, tabs.valueKey, new FactoryScrollBar().create(0, 0, 10).valueKey, new FactoryButton().create(0, 0, 10).valueKey],
            ['selectedIndex', 'selectedIndex', 'text', 'selectedIndex', 'value', null]);
    });
    it('a label only shows: it writes any value as a text, and gives nothing', () => {
        scene();
        const label = put(new FactoryLabel(), 'score', 'score', { text: "Score" });
        frame();
        assert.deepEqual([label.text, Core.values.has('score')], ["Score", false]);
        Core.values.set('score', 120);
        frame();
        assert.equal(label.text, "120");
        Core.values.set('score', true);
        frame();
        label.text = "typed";
        frame();
        assert.deepEqual([label.text, Core.values.get('score')], ["typed", true]);
    });
    it('a value of another kind is not taken: a text is not written in a check box', () => {
        scene();
        Core.values.set('music', "yes");
        const box = put(new FactoryCheckBox(), 'box', 'music', { checked: true });
        frame();
        assert.deepEqual([box.checked, Core.values.get('music')], [true, "yes"]);
        box.click();
        frame();
        assert.equal(Core.values.get('music'), false, 'the user decides');
    });
    it('a control without valueKey, or one that names nothing, takes and gives nothing', () => {
        scene();
        const plain = put(new Factory(), 'plain', 'music');
        Core.values.set('music', true);
        frame();
        assert.deepEqual([plain.shows, Core.values.toJSON()], ['music', { music: true }]);
    });
    it('the name is written in JSON: the screen that comes back shows the value again', () => {
        scene();
        Controls.register(FactoryGauge);
        const gauge = put(new FactoryGauge(), 'gauge', 'volume', { value: 60 });
        frame();
        const json = JSON.parse(JSON.stringify(gauge.write()));
        assert.equal(json.shows, 'volume');
        Core.values.set('volume', 85);
        form.remove(gauge);
        const again = Controls.fromJSON(json);
        form.add(again);
        assert.equal(again.value, 60, 'as it was drawn, until the next frame');
        frame();
        assert.deepEqual([again.shows, again.value], ['volume', 85]);
        assert.throws(() => Controls.fromJSON({ ...json, shows: 3 }), /"shows"/);
    });
    it('another name: the control follows the new value', () => {
        scene();
        Core.values.load({ a: 10, b: 90 });
        const bar = put(new FactoryScrollBar(), 'bar', 'a');
        frame();
        bar.shows = 'b';
        frame();
        assert.deepEqual([bar.value, Core.values.toJSON()], [90, { a: 10, b: 90 }]);
        bar.shows = "";
        bar.value = 5;
        frame();
        assert.deepEqual(Core.values.toJSON(), { a: 10, b: 90 });
    });
    it('while it is designed, a control keeps what was drawn and gives nothing', () => {
        scene();
        Core.editing = true;
        form.selecting = true;
        Core.values.set('music', false);
        const box = put(new FactoryCheckBox(), 'box', 'music', { checked: true });
        frame();
        assert.deepEqual([box.checked, Core.values.get('music')], [true, false]);
        box.checked = false;
        box.checked = true;
        frame();
        assert.equal(Core.values.get('music'), false);
        // Tried, it follows.
        Core.editing = false;
        frame();
        assert.equal(box.checked, false);
    });
});
