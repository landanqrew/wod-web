import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

export async function render(ui: ReactElement) {
  if (!root) root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(ui));
}

export async function unmount() {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
}

export function buttons(name: string): HTMLButtonElement[] {
  return [...document.querySelectorAll("button")].filter(
    (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === name,
  );
}

export async function click(name: string, index = 0) {
  const button = buttons(name)[index];
  if (!button) throw new Error(`No button "${name}"`);
  if (button.disabled) throw new Error(`"${name}" is disabled`);
  await act(async () => button.click());
}

export async function type(field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  // React tracks the value it set, so go through the native setter.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
  const event = field instanceof HTMLSelectElement ? "change" : "input";
  await act(async () => {
    field.dispatchEvent(new Event(event, { bubbles: true }));
  });
}

/** The select holding an option with this value. */
export function selectOffering(value: string): HTMLSelectElement {
  const select = [...document.querySelectorAll("select")].find((candidate) =>
    [...candidate.options].some((option) => option.value === value),
  );
  if (!select) throw new Error(`No select offers "${value}"`);
  return select;
}
