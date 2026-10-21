/**
 * For a radio group: which value an arrow key moves to, or null for any other key.
 * `current` is null while nothing is chosen yet: Down and Right pick the first value, Up and Left the last.
 */
export function nextRadioValue<Value extends string>(key: string, values: Value[], current: Value | null): Value | null {
  const isForward = key === "ArrowRight" || key === "ArrowDown";
  const isBackward = key === "ArrowLeft" || key === "ArrowUp";
  if (!isForward && !isBackward) {
    return null;
  }
  const index = current === null ? -1 : values.indexOf(current);
  if (isForward) {
    return values[(index + 1) % values.length];
  }
  if (index === -1) {
    return values[values.length - 1];
  }
  return values[(index - 1 + values.length) % values.length];
}
