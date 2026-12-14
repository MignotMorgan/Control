/** The actions: a name on an event of a control (control.actions), a function declared under that name (Actions). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Actions } from '../actions.js';
import { Controls } from '../serialize.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { createForm, createControl } from './helpers.js';

let form, button, calls;
function scene(){
    Actions.clear();
    form = createForm();
    button = Object.assign(new FactoryButton().create(20, 20, 100, 30), { id: 'play' });
    form.add(button);
    calls = [];
}

describe('Actions: the names a program declares', () => {
    it('register, has, names, remove, clear', () => {
        scene();
        const start = () => {};
        Actions.register('start', start);
        Actions.register('quit', () => {});
        assert.deepEqual([Actions.has('start'), Actions.has('other'), Actions.names], [true, false, ['start', 'quit']]);
        assert.deepEqual([Actions.remove('start'), Actions.remove('start'), Actions.names], [true, false, ['quit']]);
        Actions.clear();
        assert.deepEqual(Actions.names, []);
    });
    it('a name that is not a text, or an action that is not a function, is refused', () => {
        scene();
        assert.throws(() => Actions.register('', () => {}), /name must be a text/);
        assert.throws(() => Actions.register(3, () => {}), /name must be a text/);
        assert.throws(() => Actions.register('start', 'go'), /must be a function/);
    });
    it('named reads what an event names: a name alone, or a name and a text', () => {
        assert.deepEqual(Actions.named('start'), { action: 'start', value: undefined });
        assert.deepEqual(Actions.named({ action: 'open', value: 'options' }), { action: 'open', value: 'options' });
        assert.deepEqual(Actions.named({ action: 'open', value: '' }), { action: 'open', value: undefined });
        assert.deepEqual([Actions.named(''), Actions.named(null), Actions.named(undefined), Actions.named(3), Actions.named({ value: 'x' }), Actions.named({ action: '' })], [null, null, null, null, null, null]);
    });
    it('run calls the action with the control and the values; an unknown name does nothing', () => {
        scene();
        Actions.register('start', (control, a, b) => calls.push([control.id, a, b]));
        assert.equal(Actions.run('start', button, 1, 2), true);
        assert.equal(Actions.run('other', button), false);
        assert.deepEqual(calls, [['play', 1, 2]]);
    });
    it('the same name again replaces the function', () => {
        scene();
        Actions.register('start', () => calls.push('first'));
        Actions.register('start', () => calls.push('second'));
        Actions.run('start', button);
        assert.deepEqual([calls, Actions.names], [['second'], ['start']]);
    });
});

describe('The actions of a control', () => {
    it('a control has no action by default, and tells its events as before', () => {
        scene();
        assert.deepEqual(button.actions, {});
        button.onClick = () => calls.push('method');
        button.notify('click');
        assert.deepEqual(calls, ['method']);
    });
    it('the event calls the method, then the listeners, then the action', () => {
        scene();
        Actions.register('start', control => calls.push('action ' + control.id));
        button.onClick = () => { calls.push('method'); return 'done'; };
        button.events.on('click', () => calls.push('listener'));
        button.actions = { click: 'start' };
        assert.equal(button.notify('click'), 'done');
        assert.deepEqual(calls, ['method', 'listener', 'action play']);
    });
    it('the action alone is called, and receives what the event tells', () => {
        scene();
        Actions.register('moved', (control, value, before) => calls.push([control.id, value, before]));
        button.actions = { move: 'moved' };
        button.notify('move', { x: 1, y: 2 });
        button.notify('resize', { width: 1, height: 2 });
        assert.deepEqual(calls, [['play', undefined, { x: 1, y: 2 }]]);
    });
    it('the value the screen gives comes after the control, before what the event tells: one action serves two buttons', () => {
        scene();
        const other = Object.assign(new FactoryButton().create(20, 60, 100, 24), { id: 'credits' });
        form.add(other);
        Actions.register('open', (control, value, ...told) => calls.push([control.id, value, told.length]));
        button.actions = { click: { action: 'open', value: 'options' }, move: { action: 'open', value: 'moved' } };
        other.actions = { click: { action: 'open', value: 'credits' }, resize: { action: 'open' } };
        button.notify('click');
        other.notify('click');
        button.notify('move', { x: 1, y: 2 });
        other.notify('resize', { width: 1, height: 2 });
        assert.deepEqual(calls, [['play', 'options', 0], ['credits', 'credits', 0], ['play', 'moved', 1], ['credits', undefined, 1]]);
        assert.equal(button.hears('click'), true);
    });
    it('a check box calls the action of change', () => {
        scene();
        const box = Object.assign(new FactoryCheckBox().create(20, 60, 100, 24), { id: 'sound' });
        form.add(box);
        Actions.register('mute', control => calls.push([control.id, control.checked]));
        box.actions = { change: 'mute' };
        box.onClick();
        assert.deepEqual(calls, [['sound', true]]);
    });
    it('a name that is not declared, or empty, does nothing; hears says whether an action is named', () => {
        scene();
        const plain = createControl(form, 'plain', 0, 0, 10, 10);
        assert.equal(plain.hears('click'), false);
        plain.actions = { click: 'missing' };
        assert.equal(plain.hears('click'), true);
        plain.notify('click');
        plain.actions = { click: '' };
        assert.equal(plain.hears('click'), false);
        plain.actions = null;
        assert.equal(plain.hears('click'), false);
        plain.notify('click');
    });
    it('the action is called even if the method throws, and the first error comes back', () => {
        scene();
        Actions.register('start', () => { calls.push('action'); throw new Error('from the action'); });
        button.actions = { click: 'start' };
        assert.throws(() => button.notify('click'), /from the action/);
        button.onClick = () => { throw new Error('from the method'); };
        assert.throws(() => button.notify('click'), /from the method/);
        assert.deepEqual(calls, ['action', 'action']);
    });
});

describe('The actions in JSON', () => {
    it('a control without action writes none', () => {
        scene();
        assert.ok(!('actions' in button.write()));
    });
    it('the actions are written and read: the screen that comes back acts', () => {
        scene();
        Actions.register('start', control => calls.push(control.id));
        button.actions = { click: 'start' };
        const json = JSON.parse(JSON.stringify(button.write()));
        assert.deepEqual(json.actions, { click: 'start' });
        const again = Controls.fromJSON(json);
        form.add(again);
        assert.deepEqual(again.actions, { click: 'start' });
        assert.notEqual(again.actions, json.actions, 'the control keeps its own copy');
        again.notify('click');
        assert.deepEqual(calls, ['play']);
    });
    it('an action that is not declared yet is kept', () => {
        scene();
        button.actions = { click: 'later' };
        const again = Controls.fromJSON(button.write());
        assert.deepEqual(again.actions, { click: 'later' });
        again.notify('click');
        Actions.register('later', () => calls.push('later'));
        again.notify('click');
        assert.deepEqual(calls, ['later']);
        again.dispose();
    });
    it('what is not { event: name } is refused', () => {
        scene();
        const json = button.write();
        assert.throws(() => Controls.fromJSON({ ...json, actions: ['start'] }), /"actions" must be an object/);
        assert.throws(() => Controls.fromJSON({ ...json, actions: 'start' }), /"actions" must be an object/);
        assert.throws(() => Controls.fromJSON({ ...json, actions: { clik: 'start' } }), /unknown event "clik"/);
        assert.throws(() => Controls.fromJSON({ ...json, actions: { click: 3 } }), /must be a text/);
    });
    it('an action with its value is written and read; the control keeps its own copy', () => {
        scene();
        Actions.register('open', (control, value) => calls.push([control.id, value]));
        const given = { action: 'open', value: 'options' };
        button.actions = { click: given };
        const json = JSON.parse(JSON.stringify(button.write()));
        assert.deepEqual(json.actions, { click: { action: 'open', value: 'options' } });
        assert.notEqual(button.writeState().actions.click, given);
        const again = Controls.fromJSON(json);
        form.add(again);
        assert.deepEqual(again.actions, { click: { action: 'open', value: 'options' } });
        again.notify('click');
        assert.deepEqual(calls, [['play', 'options']]);
        const state = { actions: { click: { action: 'open', value: 'credits' } } };
        button.readState(state);
        assert.notEqual(button.actions.click, state.actions.click);
        assert.deepEqual(button.actions.click, { action: 'open', value: 'credits' });
    });
    it('an action with a value that is not written as expected is refused', () => {
        scene();
        const json = button.write();
        assert.throws(() => Controls.fromJSON({ ...json, actions: { click: { value: 'options' } } }), /must be a text, the name of the action, or/);
        assert.throws(() => Controls.fromJSON({ ...json, actions: { click: { action: 'open', value: 3 } } }), /the value of the action of "click" must be a text/);
        assert.throws(() => Controls.fromJSON({ ...json, actions: { click: { action: 'open', valeu: 'x' } } }), /unknown key "valeu"/);
        assert.throws(() => Controls.fromJSON({ ...json, actions: { click: ['open'] } }), /must be a text/);
    });
    it('readState changes the actions of a control', () => {
        scene();
        button.readState({ actions: { click: 'start' } });
        assert.deepEqual(button.actions, { click: 'start' });
        button.readState({ actions: {} });
        assert.deepEqual(button.actions, {});
    });
});
