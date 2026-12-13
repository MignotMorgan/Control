import '../runtime.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryControlInfo } from '../Controls/controlinfo.js';

window.addEventListener('load', () => {
    let factory = new Factory();
    let form = (new FactoryForm).create(100, 10, 1750, 750);
    form.id = "form";
    form.canMove = true;
    form.canResize = true;
    form.canScale = true;
    form.customTheme().background.color = "#05f053ff";
    form.customTheme().background.border.color = "#0515f0ff";

    let factoryInfo = new FactoryControlInfo();
    let controlInfo = factoryInfo.create(10, 10, 575, 155);
    controlInfo.id = "info";
    controlInfo.canMove = true;
    controlInfo.canResize = true;
    form.add(controlInfo);

    let control = factory.create(200, 200, 350, 250);
    control.id = "01";
    control.canMove = true;
    control.canResize = true;
    control.canDrop = true;
    control.clip = true;
    form.add(control);

    let control11 = factory.create(205, 10, 150, 150);
    control11.id = "11";
    control11.canMove = true;
    control11.canResize = true;
    control11.canDrag = true;
    control11.canDrop = true;
    control11.customTheme().background.border.color = "#f0a605ff";
    control.add(control11);

    let control12 = factory.create(20, 10, 50, 50);
    control12.id = "12";
    control12.canMove = true;
    control12.canResize = true;
    control12.canDrag = true;
    control12.customTheme().background.border.color = "#f0a605ff";
    control11.add(control12);

    let control2 = factory.create(-25, -5, 200, 600); 
    control2.id = "02";
    control2.canMove = true;
    control2.canDrag = true;
    control2.customTheme().background.border.color = "#f0a605ff"; 
    control.add(control2);
    
    let control25 = factory.create(20, 0, 100, 100);
    control25.id = "25";
    control25.canMove = true;
    control2.add(control25);

    let control3 = factory.create(10, 400, 250, 250);
    control3.id = "03";
    control3.canMove = true;
    control3.canResize = true;
    form.add(control3);

    let control4 = factory.create(0, 0, 150, 150);
    control4.id = "04";
    control4.canMove = true;
    control4.canDrop = true; 
    control3.add(control4);

    let control5 = factory.create(5, 5, 50, 50);
    control5.id = "05";
    control5.canMove = true;
    control5.canDrag = true; 
    control5.customTheme().background.border.color = "#f0a605ff";
    control4.add(control5);

    let control6 = factory.create(700,325, 500, 400);
    control6.id = "06";
    control6.canMove = true;
    control6.canResize = true;
    control6.canDrop = true; 
    form.add(control6);

    let control7 = factory.create(50,50, 50, 40);
    control7.id = "07";
    control6.add(control7);

    // With options (several lines)
    const factorytext = new FactoryText();
    const textArea = factorytext.create(700, 20, 500, 300);
    textArea.id = "textArea";
    textArea.canMove = true;
    textArea.canResize = true;

    // Set the initial content (not the placeholder)
    const initialText = "Hello ControlText!\n" +
        "Type some text, select, copy and paste…\n\n" +
        "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed non risus. Suspendisse lectus tortor, dignissim sit amet, adipiscing nec, ultricies sed, dolor.\n" +
        "Cras elementum ultrices diam. Maecenas ligula massa, varius a, semper congue, euismod non, mi.\n" +
        "Proin porttitor, orci nec nonummy molestie, enim est eleifend mi, non fermentum diam nisl sit amet erat.\n" +
        "Duis semper. Duis arcu massa, scelerisque vitae, consequat in, pretium a, enim.\n" +
        "Pellentesque congue. Ut in risus volutpat libero pharetra tempor. Cras vestibulum bibendum augue.\n" +
        "Praesent egestas leo in pede. Praesent blandit odio eu enim. Pellentesque sed dui ut augue blandit sodales.\n" +
        "Vestibulum ante ipsum primis in faucibus orci luctus et ultrices posuere cubilia Curae; Aliquam nibh.\n" +
        "Mauris ac mauris sed pede pellentesque fermentum. Maecenas adipiscing ante non diam sodales hendrerit.\n" +
        "Ut velit mauris, egestas sed, gravida nec, ornare ut, mi. Aenean ut orci vel massa suscipit pulvinar.\n" +
        "Nulla sollicitudin. Fusce varius, ligula non tempus aliquam, nunc turpis ullamcorper nibh, in tempus sapien eros vitae ligula.\n" +
        "Pellentesque rhoncus nunc et augue. Integer id felis. Curabitur aliquet pellentesque diam. Integer quis metus vitae elit lobortis egestas.\n" +
        "Lorem ipsum dolor sit amet, consectetur adipiscing elit.";

    textArea.text = initialText;
    form.add(textArea);

    const themedBgCtrl = factory.create(1250, 20, 500, 350);
    themedBgCtrl.id = "themedBg";
    themedBgCtrl.canMove = true;
    themedBgCtrl.canResize = true;
    themedBgCtrl.customTheme().background.image.url = "background.svg";
    form.add(themedBgCtrl);

    const themedBorderCtrl = factory.create(1200, 400, 500, 350);
    themedBorderCtrl.id = "themedBorder";
    themedBorderCtrl.canMove = true;
    themedBorderCtrl.canResize = true;
    form.add(themedBorderCtrl);
});