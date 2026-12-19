import {parseRule, formatRule, ruleFromUrl} from "./lib/rules.js";
import {previewRules, commitRules, describeItems, hasRule} from "./lib/save-rule.js";
import {getRules, getFirstRunDone} from "./lib/store.js";
import {say} from "./lib/ui.js";

const form = document.getElementById("form");
const field = document.getElementById("rule");
const save = document.getElementById("save");
const confirmBox = document.getElementById("confirm");
const preview = document.getElementById("preview");
const yes = document.getElementById("yes");
const no = document.getElementById("no");
const status = document.getElementById("status");

let pending = null;

function setEditing(on) {
    field.disabled = !on;
    save.disabled = !on;
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const rule = parseRule(field.value);
    if (!rule) {
        say(status, "Not a valid rule.", "error");
        return;
    }
    setEditing(false);
    say(status, "Counting...");
    try {
        if (hasRule(await getRules(), rule)) {
            say(status, `${formatRule(rule)} is already a rule.`);
            setEditing(true);
            return;
        }
        pending = await previewRules([rule]);
    } catch (error) {
        say(status, `Error: ${error.message}`, "error");
        setEditing(true);
        return;
    }
    preview.textContent = `Deletes ${describeItems(pending.items)}.`;
    say(status, "");
    yes.disabled = false;
    no.disabled = false;
    confirmBox.hidden = false;
});

yes.addEventListener("click", async () => {
    yes.disabled = true;
    no.disabled = true;
    say(status, "Deleting...");
    try {
        const deleted = await commitRules(pending);
        confirmBox.hidden = true;
        say(status, `Saved. Deleted ${deleted} pages.`, "ok");
    } catch (error) {
        say(status, `Error: ${error.message}`, "error");
        no.disabled = false;
    }
});

no.addEventListener("click", () => {
    pending = null;
    confirmBox.hidden = true;
    say(status, "");
    setEditing(true);
});

for (const link of document.querySelectorAll("nav a, #firstrun a")) {
    link.addEventListener("click", async (event) => {
        event.preventDefault();
        await chrome.tabs.create({url: chrome.runtime.getURL(link.getAttribute("href"))});
        window.close();
    });
}

const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
field.value = ruleFromUrl(tab?.url ?? "");
field.focus();

// First run is offered until its delete is confirmed (or it found nothing to delete).
document.getElementById("firstrun").hidden = await getFirstRunDone();
