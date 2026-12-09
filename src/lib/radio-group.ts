import type { KeyboardEvent } from "react";

/**
 * Arrow keys for a row of `role="radio"` buttons, the way a radio group
 * works with a screen reader or the keyboard: Left or Up picks the one
 * before, Right or Down the one after (round the ends), Home and End the
 * first and last. The choice follows the focus. Put it on the
 * radiogroup's onKeyDown, and give each radio `rovingTabIndex(...)`, so
 * Tab stops on the group once instead of on every choice.
 */
export function radioGroupKeyDown(e: KeyboardEvent<HTMLElement>): void {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const radios = [
    ...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)'),
  ];
  const at = radios.findIndex((r) => r.contains(e.target as Node));
  if (at < 0) return;
  let to: number;
  switch (e.key) {
    case "ArrowLeft":
    case "ArrowUp":
      to = (at - 1 + radios.length) % radios.length;
      break;
    case "ArrowRight":
    case "ArrowDown":
      to = (at + 1) % radios.length;
      break;
    case "Home":
      to = 0;
      break;
    case "End":
      to = radios.length - 1;
      break;
    default:
      return;
  }
  e.preventDefault();
  radios[to].focus();
  if (radios[to].getAttribute("aria-checked") !== "true") radios[to].click();
}

/**
 * The radio Tab stops on: the chosen one, or the first while nothing is
 * chosen (so the group can still be reached).
 */
export function rovingTabIndex(checked: boolean, first: boolean, anyChecked: boolean): 0 | -1 {
  return checked || (first && !anyChecked) ? 0 : -1;
}
