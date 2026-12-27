import { modifier } from "ember-modifier";

/**
 * Space plays and pauses, like in other players.
 *
 * A user who moves with Tab uses Space to press buttons, so then it does not.
 * `:focus-visible` can not tell, because any key press turns it on.
 */
export const onSpace = modifier((_: Element, [callback]: [() => void]) => {
  let isTabbing = false;

  const handlePointer = () => (isTabbing = false);

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Tab") isTabbing = true;
    if (event.key !== " " || event.repeat) return;

    const usesSpace = isTabbing ? "input, dialog, button" : "input, dialog";
    // Space does nothing in a slider
    const isSlider = event.target instanceof HTMLInputElement && event.target.type === "range";

    if (!isSlider && event.target instanceof Element && event.target.closest(usesSpace)) return;

    event.preventDefault();
    callback();
  };

  window.addEventListener("pointerdown", handlePointer);
  window.addEventListener("keydown", handleKey);

  return () => {
    window.removeEventListener("pointerdown", handlePointer);
    window.removeEventListener("keydown", handleKey);
  };
});
