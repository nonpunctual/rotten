// Page helpers. Touches the DOM only when called.

// Sets a status banner (see style.css .status): kind "" (neutral), "ok" (done), or "error".
export function say(element, text, kind = "") {
    element.textContent = text;
    element.className = kind === "" ? "status" : `status ${kind}`;
}
