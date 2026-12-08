import { placeWindowButtons, type WindowButtonLayout } from '@shared/window/windowButtonLayout';

/*
 * COSMIC stores two title bar settings in its `com.system76.CosmicTk` settings folder:
 * `show_minimize` and `show_maximize`. Each setting is a separate file that contains `true`
 * or `false`. When a file is missing, COSMIC shows that button. COSMIC always places
 * minimise, maximise and close on the right, in that order.
 */

/** Each field holds the text of one setting's file, or `undefined` when the file is missing. */
export interface CosmicButtonSwitches {
  showMinimizeText: string | undefined;
  showMaximizeText: string | undefined;
}

/** Returns the window buttons that COSMIC's two settings show. */
export function parseCosmicButtonLayout(switches: CosmicButtonSwitches): WindowButtonLayout {
  const right = [
    isSwitchOn(switches.showMinimizeText) ? 'minimize' : '',
    isSwitchOn(switches.showMaximizeText) ? 'maximize' : '',
    'close',
  ];
  return placeWindowButtons({ left: [], right });
}

/** COSMIC shows a button unless its file contains `false`. */
function isSwitchOn(fileText: string | undefined): boolean {
  return fileText?.trim() !== 'false';
}
