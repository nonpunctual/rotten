import {parseRule, formatRule, parseRuleList, parseWords} from "./lib/rules.js";
import {previewRules, commitRules, describeItems, hasRule, removeRule} from "./lib/save-rule.js";
import {getRules} from "./lib/store.js";
import {say} from "./lib/ui.js";

const $ = (id) => document.getElementById(id);
const status = $("status");
const dialog = $("confirm");

const label = (rule) => (rule.words ? "the auth words" : formatRule(rule));

// Resolves true when the user clicks the OK button; Cancel and Escape resolve false.
function ask(text, ok) {
    $("confirm-text").textContent = text;
    $("confirm-ok").textContent = ok;
    $("confirm-ok").className = ok === "Remove" ? "danger" : "primary";
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
        dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), {once: true});
    });
}

// Preview, confirm, then save and delete in background.js. Resolves to the pages deleted, or null if cancelled.
async function save(rules, what, replaceId = null) {
    say(status, "Counting...");
    const preview = await previewRules(rules);
    say(status, "");
    if (!(await ask(`Save ${what}? Deletes ${describeItems(preview.items)}.`, "Save"))) {
        return null;
    }
    say(status, "Deleting...");
    return commitRules(preview, replaceId);
}

// One action at a time; errors go to the status line.
let busy = false;
async function run(action) {
    if (busy) {
        return;
    }
    busy = true;
    try {
        await action();
    } catch (error) {
        say(status, `Error: ${error.message}`, "error");
    } finally {
        busy = false;
    }
}

async function edit(rule, text) {
    let next;
    if (rule.words) {
        next = {words: parseWords(text)};
        if (next.words.length === 0) {
            say(status, "No words. To stop matching words, remove the row.", "error");
            return;
        }
        if (next.words.join(" ") === rule.words.join(" ")) {
            say(status, "No change.");
            return;
        }
    } else {
        next = parseRule(text);
        if (!next) {
            say(status, `Not a valid rule: ${text.trim()}`, "error");
            return;
        }
        if (formatRule(next) === formatRule(rule)) {
            say(status, "No change.");
            return;
        }
        const others = (await getRules()).filter((r) => r.id !== rule.id);
        if (hasRule(others, next)) {
            say(status, `${formatRule(next)} is already a rule.`);
            return;
        }
    }
    const deleted = await save([next], label(next), rule.id);
    if (deleted !== null) {
        say(status, `Saved ${label(next)}. Deleted ${deleted} pages.`, "ok");
    }
    await render();
}

async function remove(rule) {
    const note = rule.words ? " The word list can't be added back." : "";
    if (!(await ask(`Remove ${label(rule)}? Its later visits stay in history.${note}`, "Remove"))) {
        return;
    }
    await removeRule(rule.id);
    say(status, `Removed ${label(rule)}.`, "ok");
    await render();
}

function cell(...children) {
    const td = document.createElement("td");
    td.append(...children);
    return td;
}

function button(text, className, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = className;
    b.textContent = text;
    b.addEventListener("click", onClick);
    return b;
}

function tag(text) {
    const span = document.createElement("span");
    span.className = "tag";
    span.textContent = text;
    return span;
}

// Save shows only after the row's text is edited.
function row(rule) {
    const input = document.createElement("input");
    const text = rule.words ? rule.words.join(" ") : formatRule(rule);
    input.value = text;
    input.spellcheck = false;
    input.autocomplete = "off";
    const doSave = () => run(() => edit(rule, input.value));
    const saveButton = button("Save", "primary", doSave);
    saveButton.hidden = true;
    input.addEventListener("input", () => {
        saveButton.hidden = input.value === text;
    });
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            doSave();
        }
    });
    const tags = [rule.builtIn ? tag("built-in") : null, rule.words ? tag("auth words") : null].filter((t) => t);
    const tr = document.createElement("tr");
    tr.append(cell(input), cell(saveButton, " ", button("Remove", "danger", () => run(() => remove(rule)))), cell(...tags));
    return tr;
}

// Added rules first, then built-in; a group with no rules is hidden.
async function render() {
    const rules = await getRules();
    for (const [id, list] of [["added", rules.filter((r) => !r.builtIn)], ["builtin", rules.filter((r) => r.builtIn)]]) {
        $(`rules-${id}`).replaceChildren(...list.map(row));
        $(`group-${id}`).hidden = list.length === 0;
    }
}

function showInvalid(lines) {
    const box = $("invalid");
    box.replaceChildren();
    if (lines.length === 0) {
        return;
    }
    const p = document.createElement("p");
    p.textContent = `Not saved, not valid rules (${lines.length}):`;
    const ul = document.createElement("ul");
    for (const line of lines) {
        const li = document.createElement("li");
        li.textContent = line;
        ul.append(li);
    }
    box.append(p, ul);
}

$("add-form").addEventListener("submit", (event) => {
    event.preventDefault();
    run(async () => {
        const text = $("add").value;
        const rule = parseRule(text);
        if (!rule) {
            say(status, text.trim() === "" ? "Type a rule." : `Not a valid rule: ${text.trim()}`, "error");
            return;
        }
        if (hasRule(await getRules(), rule)) {
            say(status, `${formatRule(rule)} is already a rule.`);
            return;
        }
        const deleted = await save([rule], formatRule(rule));
        if (deleted !== null) {
            say(status, `Saved ${formatRule(rule)}. Deleted ${deleted} pages.`, "ok");
            $("add").value = "";
            await render();
        }
    });
});

$("paste-form").addEventListener("submit", (event) => {
    event.preventDefault();
    run(async () => {
        const {rules, invalid} = parseRuleList($("paste").value);
        showInvalid(invalid);
        const saved = await getRules();
        const fresh = rules.filter((rule) => !hasRule(saved, rule));
        const already = rules.length - fresh.length;
        const note = already > 0 ? ` ${already} already saved.` : "";
        if (fresh.length === 0) {
            say(status, `No new rules to save.${note}`);
            return;
        }
        const deleted = await save(fresh, `${fresh.length} rules`);
        if (deleted !== null) {
            say(status, `Saved ${fresh.length} rules. Deleted ${deleted} pages.${note}`, "ok");
            $("paste").value = invalid.join("\n");
            await render();
        }
    });
});

const add = new URLSearchParams(location.search).get("add");
if (add) {
    $("add").value = add;
    $("add").focus();
}
await render();
