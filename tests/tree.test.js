/** The tree (ControlTree): a list whose rows are the visible nodes. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { Dispatcher } from '../dispatcher.js';
import { FactoryTree } from '../Controls/controltree.js';
import { createForm } from './helpers.js';

// The tree is at (110, 60) in the page, 200 × 164, borders of 2: eight rows of 20; row i is at y = 72 + 20 i.
// The sign of a row of level d is at x from 112 + 16 d, on 22 pixels; its text comes after.
let form, dispatcher, tree, log, nodes;
function scene(flags = {}){
    form = createForm();
    dispatcher = new Dispatcher();
    nodes = {};
    const node = (text, children) => (nodes[text] = children === undefined ? { text } : { text, children });
    const roots = [node('A', [node('A1'), node('A2', [node('A2a')])]), node('B'), node('C', [])];
    tree = Object.assign(new FactoryTree().create(0, 0, 200, 164), { rowHeight: 20, roots, ...flags });
    log = [];
    tree.onChange = () => log.push('change ' + (tree.selectedNode === null ? null : tree.selectedNode.text));
    tree.onExpand = node => log.push('expand ' + node.text);
    tree.onCollapse = node => log.push('collapse ' + node.text);
    form.add(tree);
    dispatcher.frame();
}
const rows = () => { dispatcher.frame(); return tree.items.map(node => node.text); };
const keys = key => ({ key, keyCode: 0, shift: false, ctrl: false, alt: false, meta: false, capslock: null, repeat: false });
const press = (...list) => list.map(key => dispatcher.keyDown(keys(key)));
function click(x, row){ dispatcher.pointerDown('left', x, 72 + 20 * row); dispatcher.pointerUp('left', x, 72 + 20 * row); }
const SIGN = 120, TEXT = 220;
const realNow = Date.now;

describe('ControlTree: the rows', () => {
    it('are the roots, and the children of the open nodes, in order', () => {
        scene();
        assert.deepEqual(rows(), ['A', 'B', 'C']);
        tree.expand(nodes.A);
        assert.deepEqual(rows(), ['A', 'A1', 'A2', 'B', 'C']);
        tree.expand(nodes.A2);
        assert.deepEqual(rows(), ['A', 'A1', 'A2', 'A2a', 'B', 'C']);
        assert.deepEqual([0, 1, 2, 3, 4].map(i => tree.depthOf(i)), [0, 1, 1, 2, 0]);
        assert.deepEqual([tree.parentOf(nodes.A2a), tree.parentOf(nodes.A1), tree.parentOf(nodes.B)], [nodes.A2, nodes.A, null]);
        tree.collapse(nodes.A);
        assert.deepEqual(rows(), ['A', 'B', 'C']);
        tree.toggle(nodes.A);
        assert.deepEqual(rows(), ['A', 'A1', 'A2', 'A2a', 'B', 'C'], 'A2 was left open');
        assert.deepEqual(log, ['expand A', 'expand A2', 'collapse A', 'expand A']);
    });
    it('a node without children does not open; opening or closing twice does nothing', () => {
        scene();
        for(const node of [nodes.B, nodes.C]){ tree.expand(node); tree.toggle(node); tree.collapse(node); }
        tree.expand(nodes.A); tree.expand(nodes.A);
        tree.collapse(nodes.A); tree.collapse(nodes.A);
        assert.deepEqual(log, ['expand A', 'collapse A']);
        assert.equal(nodes.B.expanded, undefined);
    });
    it('the nodes changed by the program are followed, with nothing to call', () => {
        scene();
        nodes.B.children = [{ text: 'B1' }];
        nodes.B.expanded = true;
        tree.roots.push({ text: 'D' });
        assert.deepEqual(rows(), ['A', 'B', 'B1', 'C', 'D']);
    });
    it('children can be loaded when the node opens', () => {
        scene();
        tree.canExpand = node => node.folder === true;
        tree.roots = [{ text: 'F', folder: true }, { text: 'G' }];
        tree.onExpand = node => { node.children = [{ text: 'loaded' }]; };
        assert.deepEqual(rows(), ['F', 'G']);
        click(SIGN, 0);
        assert.deepEqual(rows(), ['F', 'loaded', 'G']);
    });
});

describe('ControlTree: the mouse and the keys', () => {
    it('a click on the sign opens or closes, without choosing; a click on the text chooses', () => {
        scene();
        click(SIGN, 0);
        assert.deepEqual([rows(), tree.selectedNode], [['A', 'A1', 'A2', 'B', 'C'], null]);
        click(TEXT, 2);
        assert.equal(tree.selectedNode, nodes.A2);
        click(SIGN + 16, 2);
        assert.deepEqual(rows(), ['A', 'A1', 'A2', 'A2a', 'B', 'C']);
        click(SIGN, 0);
        assert.deepEqual(rows(), ['A', 'B', 'C']);
        click(SIGN, 1);
        assert.equal(tree.selectedNode, nodes.B, 'B has no sign: it is its row');
        assert.equal(Core.focus, tree);
    });
    it('a double click on a row opens or closes it; two slow clicks, or on two rows, do not', () => {
        try{
            scene();
            let now = 1000;
            Date.now = () => now;
            click(TEXT, 0); now += 100; click(TEXT, 0);
            assert.deepEqual(rows(), ['A', 'A1', 'A2', 'B', 'C']);
            now += 1000; click(TEXT, 0); now += 500; click(TEXT, 0);
            assert.equal(nodes.A.expanded, true, 'too slow');
            now += 1000; click(TEXT, 1); now += 100; click(TEXT, 0);
            assert.equal(nodes.A.expanded, true, 'two rows');
            now += 100; click(TEXT, 0);
            assert.equal(nodes.A.expanded, false);
        } finally { Date.now = realNow; }
    });
    it('Right opens, then goes to the first child; Left closes, then goes to the parent', () => {
        scene();
        tree.focus();
        assert.deepEqual(press('ArrowRight'), [false], 'no node chosen: the key is not used');
        press('ArrowDown');
        assert.deepEqual(press('ArrowRight', 'ArrowRight', 'ArrowRight'), [true, true, true]);
        assert.deepEqual([rows(), tree.selectedNode], [['A', 'A1', 'A2', 'B', 'C'], nodes.A1]);
        press('ArrowDown', 'ArrowRight', 'ArrowRight');
        assert.equal(tree.selectedNode, nodes.A2a);
        press('ArrowLeft');
        assert.equal(tree.selectedNode, nodes.A2);
        press('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft');
        assert.deepEqual([rows(), tree.selectedNode], [['A', 'B', 'C'], nodes.A]);
        press('End', 'Home', 'PageDown');
        assert.equal(tree.selectedNode, nodes.C, 'the keys of the list');
    });
});

describe('ControlTree: the chosen node', () => {
    it('stays chosen when rows open or close above it', () => {
        scene();
        tree.selectedNode = nodes.B;
        assert.equal(tree.selectedIndex, 1);
        tree.expand(nodes.A);
        dispatcher.frame();
        assert.deepEqual([tree.selectedIndex, tree.selectedNode, log], [3, nodes.B, ['expand A']]);
    });
    it('closing a node above it chooses that node, and tells', () => {
        scene();
        tree.expand(nodes.A); tree.expand(nodes.A2);
        tree.selectedNode = nodes.A2a;
        log.length = 0;
        tree.collapse(nodes.A);
        assert.deepEqual([tree.selectedNode, log], [nodes.A, ['collapse A', 'change A']]);
    });
    it('a chosen node that leaves the tree is no longer chosen; an unknown node neither', () => {
        scene();
        tree.selectedNode = nodes.B;
        tree.roots.splice(1, 1);
        assert.deepEqual([tree.selectedNode, tree.selectedIndex], [null, -1]);
        tree.selectedNode = { text: 'stranger' };
        assert.equal(tree.selectedNode, null);
        tree.selectedIndex = 1;
        assert.equal(tree.selectedNode, nodes.C);
        tree.selectedNode = null;
        assert.equal(tree.selectedIndex, -1);
    });
});

describe('ControlTree: the drawing', () => {
    it('each level is shifted, and only the nodes that can open have a sign', () => {
        scene();
        tree.expand(nodes.A);
        form.paint.calls = [];
        dispatcher.frame();
        const texts = form.paint.named('drawText').map(call => [call[2], call[0]]);
        assert.deepEqual(texts, [['A', 34], ['A1', 50], ['A2', 50], ['B', 34], ['C', 34]]);
        assert.equal(form.paint.named('drawLine').length, 4, 'two lines for A, two for A2');
    });
});

describe('ControlTree: the rows follow at once', () => {
    it('expand and collapse update items without waiting for the next frame', () => {
        scene();
        const texts = () => tree.items.map(node => node.text);
        tree.expand(nodes.A);
        assert.deepEqual(texts(), ['A', 'A1', 'A2', 'B', 'C']);
        tree.toggle(nodes.A2);
        assert.deepEqual(texts(), ['A', 'A1', 'A2', 'A2a', 'B', 'C']);
        tree.collapse(nodes.A);
        assert.deepEqual(texts(), ['A', 'B', 'C']);
    });
});
