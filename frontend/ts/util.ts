import { Collapse } from "bootstrap";

type RequestData = Record<string, unknown>;

/** Get an element that is required for the page to work. */
export function getElement<T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Required element not found: ${selector}`);
  }
  return element;
}

/** Show or hide a Bootstrap collapse without toggling on initialization. */
export function setCollapse(element: HTMLElement, show: boolean) {
  const collapse = Collapse.getOrCreateInstance(element, { toggle: false });
  if (show) {
    collapse.show();
  } else {
    collapse.hide();
  }
}

/** Runs a callback after the document has been parsed. */
export function whenReady(callback: () => void) {
  if (document.readyState == "loading") {
    document.addEventListener("DOMContentLoaded", callback, { once: true });
  } else {
    callback();
  }
}

async function readResponse(response: Response) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `${response.status} ${response.statusText}`);
  }
  if (response.headers.get("content-type")?.includes("application/json")) {
    return JSON.parse(text);
  }
  return text;
}

/** Performs a GET request with URL-encoded query parameters. */
export function get(url: string, data: RequestData = {}) {
  const target = new URL(url, window.location.href);
  for (const [key, value] of Object.entries(data)) {
    target.searchParams.set(key, String(value));
  }
  return fetch(target).then(readResponse);
}

/** Performs a CSRF-protected POST request with URL-encoded form data. */
export function post(url: string, data: RequestData = {}) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) {
    body.set(key, String(value));
  }
  body.set("csrfmiddlewaretoken", CSRF_TOKEN);
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  }).then(readResponse);
}

/** Transform the given string from camel case to kebab case
 * @param {string} str the string to be transformed
 * @return {string} the transformed string */
export function kebabize(str: string) {
  return str
    .split("")
    .map((letter: string, idx: number) => {
      return letter.toUpperCase() === letter
        ? `${idx !== 0 ? "-" : ""}${letter.toLowerCase()}`
        : letter;
    })
    .join("");
}
