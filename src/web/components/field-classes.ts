/**
 * How a text field looks, as class names: TextInput and Textarea use them, and
 * so does the help centre's contact form the Worker renders. No React here,
 * so the Worker can import it.
 */

export const controlBase =
  "w-full rounded-control border bg-surface text-ink placeholder:text-muted transition-[border-color,box-shadow] duration-150 " +
  "focus:border-brand-500 focus:shadow-focus focus:outline-none disabled:cursor-not-allowed disabled:bg-sunken disabled:text-faint";

export function borderFor(hasError: boolean): string {
  return hasError ? "border-danger" : "border-line-strong hover:border-muted";
}
