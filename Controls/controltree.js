import { ControlList, MouseList, KeyboardList, DrawList, FactoryList, MARGIN } from './controllist.js';

const SIGN = 16;          // the width kept for the sign that opens a node
const DOUBLE_CLICK = 400; // the delay between the two clicks of a double click

/** Are these nodes nothing but a text, children and the open sign, all the way down? The tree can then write them. */
export const plainNodes = nodes => Array.isArray(nodes) && nodes.every(node =>
    node !== null && typeof node === 'object' && !Array.isArray(node)
    && Object.keys(node).every(key => key === 'text' || key === 'children' || key === 'expanded')
    && (typeof node.text === 'string' || typeof node.text === 'number')
    && (node.expanded === undefined || typeof node.expanded === 'boolean')
    && (node.children === undefined || plainNodes(node.children)));
const copyNodes = nodes => nodes.map(node => ({ ...node, ...(node.children === undefined ? {} : { children: copyNodes(node.children) }) }));

/**
 * ControlTree: a tree of nodes that open and close, one of which can be chosen. It is a list (ControlList) whose
 * rows are the visible nodes: scrolling, choice, keys and events are those of the list.
 *   - roots ([])          : the first nodes. A node is an ordinary object: { text, children: [...], expanded: false }.
 *                           Changing the nodes is enough, nothing has to be called. They are written in JSON
 *                           when they hold nothing else (see writeState).
 *   - itemText(node)      : the text of a node; node.text by default.
 *   - canExpand(node)     : can it be opened? By default, when it has children. To load them only when needed,
 *                           override it (tree.canExpand = node => node.folder) and fill node.children in onExpand.
 *   - expand(node), collapse(node), toggle(node).
 *   - onExpand(node), onCollapse(node): to override; called before a node opens, and after it closes.
 *   - selectedNode        : the chosen node, or null. Writing it does not call onChange().
 *   - parentOf(node)      : its parent among the visible nodes, or null.
 *   - indent (16)         : the shift of each level, in pixels.
 * With the mouse: a click on the sign, or a double click on the row, opens or closes. With the keyboard:
 * Right opens, then goes to the first child; Left closes, then goes to the parent.
 */
export class ControlTree extends ControlList {
    #depths = [];
    #parents = new Map();
    #selected = null;
    constructor(){
        super();
        this.roots = [];
        this.indent = 16;
    }
    /** To override. */
    onExpand(node){}
    onCollapse(node){}
    itemText(node){ return String(node.text); }
    /**
     * The rows come from the nodes: they are not written. The nodes are written only when they are nothing but
     * { text, children, expanded }, all the way down: a tree drawn in an editor. With anything else in them, they
     * are the data of the program, which gives them again after reading.
     */
    writeState(){
        return { ...super.writeState(), items: undefined, selectedIndex: undefined, indent: this.indent,
            roots: plainNodes(this.roots) ? copyNodes(this.roots) : undefined };
    }
    canExpand(node){ return Array.isArray(node.children) && node.children.length > 0; }
    isExpanded(node){ return node.expanded === true && this.canExpand(node); }

    expand(node){
        if(!this.canExpand(node) || node.expanded === true) return;
        this.notify('expand', node);
        node.expanded = true;
        this.layout();
    }
    collapse(node){
        if(!this.isExpanded(node)) return;
        this.layout();
        const hidden = this.#selected !== null && this.#selected !== node && this.#isUnder(this.#selected, node);
        node.expanded = false;
        this.notify('collapse', node);
        // The chosen node is hidden with the others: the closed node is chosen in its place.
        this.layout();
        if(hidden){
            this.#selected = node;
            this.notify('change');
        }
    }
    toggle(node){
        if(this.isExpanded(node)) this.collapse(node);
        else this.expand(node);
    }
    #isUnder(node, ancestor){
        for(let parent = this.#parents.get(node); parent !== undefined; parent = this.#parents.get(parent))
            if(parent === ancestor) return true;
        return false;
    }

    // The choice is kept as a node, not as a row: the rows change when a node opens above it.
    get selectedIndex(){ return this.#selected === null ? -1 : this.items.indexOf(this.#selected); }
    set selectedIndex(index){
        const valid = Number.isInteger(index) && index >= 0 && index < this.items.length;
        this.#selected = valid ? this.items[index] : null;
        if(valid) this.reveal(index);
    }
    get selectedNode(){
        this.layout();
        return this.selectedItem;
    }
    set selectedNode(node){
        this.#selected = node ?? null;
        this.layout();
        const index = this.selectedIndex;
        if(index !== -1) this.reveal(index);
    }
    /** The level of this row: 0 for a root. */
    depthOf(index){ return this.#depths[index] ?? 0; }
    parentOf(node){ return this.#parents.get(node) ?? null; }

    /** The rows are the visible nodes, read again from the roots: the tree may have changed. */
    layout(){
        const items = this.items, depths = this.#depths, parents = this.#parents;
        items.length = 0;
        depths.length = 0;
        parents.clear();
        const walk = (nodes, depth, parent) => {
            for(const node of nodes){
                items.push(node);
                depths.push(depth);
                if(parent !== null) parents.set(node, parent);
                if(this.isExpanded(node)) walk(node.children, depth + 1, node);
            }
        };
        walk(this.roots, 0, null);
        super.layout();
    }
    /** Is the mouse on the sign of this row? */
    signAtMouse(index){
        const node = this.items[index];
        if(node === undefined || !this.canExpand(node)) return false;
        const x = this.mouse.position().x + this.absolute.x - this.rowsRectangle().x - this.depthOf(index) * this.indent;
        return x >= 0 && x < SIGN + MARGIN;
    }
}

export class MouseTree extends MouseList {
    #last = null; // the last click on a row: { time, node }
    click(){
        const control = this.control;
        const index = control.rowAtMouse();
        if(index === -1) return;
        const node = control.items[index];
        if(control.signAtMouse(index)){
            this.#last = null;
            control.toggle(node);
            return;
        }
        control.select(index);
        const now = Date.now();
        if(this.#last !== null && this.#last.node === node && now - this.#last.time < DOUBLE_CLICK){
            this.#last = null;
            control.toggle(node);
        }
        else this.#last = { time: now, node };
    }
}

export class KeyboardTree extends KeyboardList {
    /** Left or Right, alone, when a node is chosen. */
    #side(keys){
        return (keys.key === 'ArrowLeft' || keys.key === 'ArrowRight') && !keys.ctrl && !keys.alt && !keys.meta && this.control.selectedNode !== null;
    }
    accepts(keys){ return this.#side(keys) || super.accepts(keys); }
    keyDown(){
        const control = this.control;
        const keys = control.desktop.modifiers;
        if(!this.#side(keys)){ super.keyDown(); return; }
        const node = control.selectedNode;
        if(keys.key === 'ArrowRight'){
            if(!control.canExpand(node)) return;
            if(!control.isExpanded(node)) control.expand(node);
            else control.select(control.selectedIndex + 1);
        }
        else if(control.isExpanded(node)) control.collapse(node);
        else {
            const parent = control.parentOf(node);
            if(parent !== null) control.select(control.items.indexOf(parent));
        }
    }
}

export class DrawTree extends DrawList {
    drawRow(node, index, x, y, width, height, color){
        const control = this.control;
        const paint = this.paint;
        const left = x + MARGIN + control.depthOf(index) * control.indent;
        if(control.canExpand(node)){
            const cx = left + SIGN / 2 - 2, cy = y + Math.round(height / 2);
            if(control.isExpanded(node)){
                paint.drawLine(cx - 4, cy - 2, cx, cy + 2, color, 1);
                paint.drawLine(cx, cy + 2, cx + 4, cy - 2, color, 1);
            } else {
                paint.drawLine(cx - 2, cy - 4, cx + 2, cy, color, 1);
                paint.drawLine(cx + 2, cy, cx - 2, cy + 4, color, 1);
            }
        }
        this.drawLabel(control.itemText(node), left + SIGN, y, x + width - MARGIN - left - SIGN, height, 'left', color);
    }
}

export class FactoryTree extends FactoryList {
    static type = 'tree';
    createControl(){ return new ControlTree(); }
    createMouse(control){ return new MouseTree(control); }
    createKeyboard(control){ return new KeyboardTree(control); }
    createDraw(control){ return new DrawTree(control); }
}
