//
// Copyright 2026 DXOS.org
//

import { KeyBinding, type Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

/**
 * Escape leaves the text, as in the other Composer editors: the focus moves to the editor's scroller, whose focus
 * ring shows the editor still has the keyboard, and Enter there (`returnFocus`) puts the caret back.
 * At the lowest precedence, so an Escape that closes something in the editor (a link tooltip) does only that.
 */
export const escapeFocus = (): GardState.Extension =>
  GardState.prec.lowest(
    KeyBinding.of({
      key: 'Escape',
      run: (editor) => {
        editor.scrollDOM.focus({ focusVisible: true });
        return true;
      },
    }).extension,
  );

/**
 * Lets Enter on the focused scroller return the focus to the text, where its selection is kept; returns a disposer.
 * A listener on the element, since Wordgard's DOM handlers are registered on its content only.
 */
export const returnFocus = (editor: Wordgard): (() => void) => {
  const scroller = editor.scrollDOM;
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && event.target === scroller) {
      event.preventDefault();
      editor.focus();
    }
  };
  scroller.addEventListener('keydown', handleKeyDown);
  return () => scroller.removeEventListener('keydown', handleKeyDown);
};
