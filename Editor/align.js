/**
 * Lining up controls that are designed together: the screen editor calls arrange() with those that are selected.
 * Everything is measured in the window (control.absolute), so that controls of different parents line up too; each
 * one is then moved as the user would move it (nudge, transformation.js): it stays inside its parent, and is told
 * onMove, or onResize.
 *
 *     arrange(controls, 'left');            // their left edges on the one furthest to the left
 *
 * The reference is always an end of the group: the left edge furthest to the left, the right edge furthest to the
 * right, the middle of the rectangle around them all, the largest width or height. A control keeps its limits
 * (minWidth, maxWidth…): "Same width" may then leave it narrower.
 */
import { byUser, nudge } from '../transformation.js';

/**
 * What arrange() knows: how → [the text of the list, what the status line says was done]. In this order in the list
 * of the editor. A spread needs three controls, the others two.
 */
export const ALIGNMENTS = {
    left: ["Left", "aligned left"],
    centre: ["Centre", "centred"],
    right: ["Right", "aligned right"],
    top: ["Top", "aligned at the top"],
    middle: ["Middle", "centred vertically"],
    bottom: ["Bottom", "aligned at the bottom"],
    width: ["Same width", "given the same width"],
    height: ["Same height", "given the same height"],
    size: ["Same size", "given the same size"],
    across: ["Spread across", "spread across"],
    down: ["Spread down", "spread down"]
};
/** How many controls this alignment needs at least. */
export const fewest = how => how === 'across' || how === 'down' ? 3 : 2;

/** A size kept within the limits of the control. */
const within = (value, least, most) => Math.max(least ?? 0, Math.min(most ?? Infinity, value));

/** Lines up these controls (how: a key of ALIGNMENTS). Returns false, and changes nothing, if how is unknown or they are too few. */
export function arrange(controls, how){
    if(!(how in ALIGNMENTS) || controls.length < fewest(how)) return false;
    const box = control => ({ control, x: control.absolute.x, y: control.absolute.y, width: control.size.width, height: control.size.height });
    const boxes = controls.map(box);
    const left = Math.min(...boxes.map(b => b.x)), right = Math.max(...boxes.map(b => b.x + b.width));
    const top = Math.min(...boxes.map(b => b.y)), bottom = Math.max(...boxes.map(b => b.y + b.height));
    const move = (b, x, y) => nudge(b.control, Math.round(x) - b.x, Math.round(y) - b.y);
    const size = (b, width, height) => byUser(b.control, () => b.control.resize.to(
        within(width, b.control.minWidth, b.control.maxWidth), within(height, b.control.minHeight, b.control.maxHeight)));
    // Each one is placed on its own: those selected with it do not follow it (core.js).
    controls[0].desktop.apart(() => place(how, boxes, { left, right, top, bottom }, move, size));
    return true;
}
function place(how, boxes, { left, right, top, bottom }, move, size){
    switch(how){
        case 'left': boxes.forEach(b => move(b, left, b.y)); break;
        case 'right': boxes.forEach(b => move(b, right - b.width, b.y)); break;
        case 'centre': boxes.forEach(b => move(b, (left + right - b.width) / 2, b.y)); break;
        case 'top': boxes.forEach(b => move(b, b.x, top)); break;
        case 'bottom': boxes.forEach(b => move(b, b.x, bottom - b.height)); break;
        case 'middle': boxes.forEach(b => move(b, b.x, (top + bottom - b.height) / 2)); break;
        case 'width': { const most = Math.max(...boxes.map(b => b.width)); boxes.forEach(b => size(b, most, b.height)); break; }
        case 'height': { const most = Math.max(...boxes.map(b => b.height)); boxes.forEach(b => size(b, b.width, most)); break; }
        case 'size': {
            const width = Math.max(...boxes.map(b => b.width)), height = Math.max(...boxes.map(b => b.height));
            boxes.forEach(b => size(b, width, height));
            break;
        }
        // Equal gaps between neighbours, in their order along the axis: the first and the last stay.
        case 'across': spread(boxes, 'x', 'width', move); break;
        case 'down': spread(boxes, 'y', 'height', move); break;
    }
}
function spread(boxes, axis, length, move){
    const sorted = boxes.slice().sort((a, b) => a[axis] - b[axis]);
    const first = sorted[0], last = sorted.at(-1);
    const gap = (last[axis] + last[length] - first[axis] - sorted.reduce((sum, b) => sum + b[length], 0)) / (sorted.length - 1);
    let at = first[axis] + first[length] + gap;
    for(const b of sorted.slice(1, -1)){
        move(b, axis === 'x' ? at : b.x, axis === 'y' ? at : b.y);
        at += b[length] + gap;
    }
}
