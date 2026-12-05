/**
 * The window buttons that Mosaic draws on Linux use these methods to control the window. They
 * are part of `window.mosaic.app`, and each call acts on the window the page is in.
 */
export interface MosaicWindowControls {
  minimizeWindow(): Promise<void>;
  /** Maximises the window, or restores it if it is already maximised. */
  toggleMaximizeWindow(): Promise<void>;
  /** Closes the window. Mosaic saves the draft first, as it does for the system's close button. */
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<boolean>;
  /**
   * Calls `onChange` whenever the window is maximised or restored, including by a double click
   * on the top bar or by the desktop. Returns a function that stops these calls.
   */
  onWindowMaximizedChange(onChange: (isMaximized: boolean) => void): () => void;
}
