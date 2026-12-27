import type { KeyboardEvent } from "react";

/** Enter przechodzi do następnego pola w grupie, w ostatnim chowa klawiaturę. */
export function onFieldsEnter(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  const fields = [...e.currentTarget.querySelectorAll<HTMLInputElement>("input:not([type=file])")];
  const next = fields[fields.indexOf(e.target) + 1];
  if (next) next.focus(); else e.target.blur();
}
