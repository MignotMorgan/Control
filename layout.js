/**
 * The layout by docking: a control whose dock is not 'none' is placed and sized by its parent, at each frame.
 *   - 'top', 'bottom': against that edge of what is left, as wide as it; the control keeps its height.
 *   - 'left', 'right': against that edge of what is left, as high as it; the control keeps its width.
 *   - 'fill'         : all that is left.
 * The children are served in their order in the parent: the first takes its edge whole, the next ones
 * share what is left. An invisible child takes no room. The other children ('none') stay where they are.
 * There is nothing to call: a window that changes size, a child added, hidden or resized are followed.
 */
export const DOCKS = ['top', 'bottom', 'left', 'right', 'fill'];

/** Places the docked children of this control inside it. */
export function arrange(control){
    const children = control.children;
    let x = 0, y = 0, width = -1, height = 0;
    for(let i = 0; i < children.length; i++){
        const child = children[i];
        if(!child.visible || !DOCKS.includes(child.dock)) continue;
        // What is inside the borders, read at the first docked child only: most controls have none.
        if(width === -1){
            const border = control.border;
            width = Math.max(0, control.size.width - border.left - border.right);
            height = Math.max(0, control.size.height - border.top - border.bottom);
        }
        const size = child.size;
        if(child.dock === 'top' || child.dock === 'bottom'){
            const taken = Math.min(size.height, height);
            place(control, child, x, child.dock === 'top' ? y : y + height - taken, width, size.height);
            if(child.dock === 'top') y += taken;
            height -= taken;
        }
        else if(child.dock === 'left' || child.dock === 'right'){
            const taken = Math.min(size.width, width);
            place(control, child, child.dock === 'left' ? x : x + width - taken, y, size.width, height);
            if(child.dock === 'left') x += taken;
            width -= taken;
        }
        else place(control, child, x, y, width, height);
    }
}

/** Gives the child this place inside its parent and this size, if they are not already its own. */
function place(parent, child, x, y, width, height){
    if(child.size.width !== width || child.size.height !== height) child.resize.to(width, height);
    const left = parent.absolute.x + parent.border.left + x;
    const top = parent.absolute.y + parent.border.top + y;
    if(child.absolute.x !== left || child.absolute.y !== top || child.inside.x !== x || child.inside.y !== y) child.move.to(left, top);
}
