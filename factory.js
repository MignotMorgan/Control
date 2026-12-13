import { Control } from './control.js';
import { Geometric, Rectangle, Point, Size, Border } from './geometric.js';
import { Transformation, Move, Resize, Scale } from './transformation.js';
import { Draw } from './draw.js';
import { Themes } from './theme.js';
import { Lineage } from './lineage.js';
import { Drag, Drop } from './dragdrop.js';
import { Input, Mouse, Keyboard } from './input.js';

export class Factory {
    /**
     * The name of the kind of control this factory makes, written in the JSON of a control (control.toJSON) and
     * read back by Controls.fromJSON (serialize.js). A factory of your own gives its name and is registered:
     * static type = 'gauge', then Controls.register(FactoryGauge). Without a name of its own, a factory keeps the
     * one it inherits. null: its controls are not written (a menu, a dialogue box: the program opens them).
     */
    static type = 'control';
    create(x, y, width, height=width, top=10, right=top, bottom=top, left=right){

        const control = this.createControl();

        control.geometric = this.createGeometric(control);
        control.geometric.rectangle = this.createRectangle(control);
        control.geometric.rectangle.absolute = this.createAbsolute(x, y);
        control.geometric.rectangle.inside = this.createInside(x, y);
        control.geometric.rectangle.size = this.createSize(width, height);
        control.geometric.rectangle.border = this.createBorder(top, right, bottom, left);
        control.geometric.transformation = this.createTransformation(control);
        control.geometric.transformation.move = this.createMove(control);
        control.geometric.transformation.resize = this.createResize(control);
        control.geometric.transformation.scale = this.createScale(control);
        control.lineage = this.createLineage(control);
        control.lineage.drag = this.createDrag(control);
        control.lineage.drop = this.createDrop(control);
        control.input = this.createInput(control);
        control.input.mouse = this.createMouse(control);
        control.input.keyboard = this.createKeyboard(control);
        control.drawing = this.createDraw(control);
        control.drawing.theme = this.createTheme();
        control.drawing.paint = this.createPaint(control.inside.x, control.inside.y, control.size.width, control.size.height);
        control.initialize();
        control.type = this.constructor.type;
        // What it is at its creation: toJSON only writes what changed since.
        control.noteDefaults();

        return control;
    }
    
    createControl(){ return new Control(); }
    createGeometric(control){ return new Geometric(control); }
    createRectangle(control){ return new Rectangle(control); }
    createAbsolute(x, y){ return new Point(x, y); }
    createInside(x, y){ return new Point(x, y); }
    createSize(width, height){ return new Size(width, height); }
    createBorder(top, right, bottom, left){ return new Border(top, right, bottom, left); }
    createTransformation(control){ return new Transformation(control); }
    createMove(control){return new Move(control); }
    createResize(control){return new Resize(control); }
    createScale(control){return new Scale(control); }
    createLineage(control){ return new Lineage(control); }
    createDrag(control){ return new Drag(control); }
    createDrop(control){ return new Drop(control); }
    createInput(control){ return new Input(control); }
    createMouse(control){ return new Mouse(control); }
    createKeyboard(control){ return new Keyboard(control); }
    createDraw(control){ return new Draw(control); }
    createTheme(){ return Themes.default; }
    createPaint(x, y, width, height){ return null; }

}


