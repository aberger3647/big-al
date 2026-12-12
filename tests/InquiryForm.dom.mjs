// Optional DOM suite: node --test tests/InquiryForm.dom.mjs with happy-dom 20 available.
// The real form and React Hook Form run here. The service module is never loaded.
import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { Window } from "happy-dom";
import { createJiti } from "jiti";
import { act, createElement } from "react";

const window = new Window();
const { document } = window;
Object.assign(globalThis, {
  window, document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
});
const { createRoot } = await import("react-dom/client");
let prepare, respond, root, calls;
const jiti = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  fsCache: false,
  virtualModules: {
    "../utils/submitInquiry": {
      getInquiryChallenge: () => prepare(),
      submitInquiry(payload) {
        calls.push(payload);
        return respond();
      },
    },
  },
});
const { InquiryForm } = jiti("../src/components/InquiryForm.tsx");

beforeEach(() => {
  root = createRoot(document.body);
  calls = [];
  prepare = async () => ({ challenge: "local-test" });
  respond = async () => ({ success: false });
});
afterEach(async () => act(() => root.unmount()));
after(async () => {
  await window.happyDOM.close();
  for (const key of ["document", "window", "HTMLElement", "IS_REACT_ACT_ENVIRONMENT"]) {
    delete globalThis[key];
  }
});

const mount = () => act(async () => root.render(createElement(InquiryForm)));
const field = id => document.getElementById(id);
const button = () => document.querySelector("button");
const alert = () => document.querySelector('[role="alert"]');
const required = { fname: " Ab ", lname: " 𠮷 ", email: "x@a.b" };

const fill = (values, toggle = []) => act(async () => {
  for (const [id, value] of Object.entries(values)) {
    const input = field(id);
    // Drive the DOM setter, bypassing React's own value tracker as typing does.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value").set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  }
  for (const id of toggle) field(id).click();
});

const submit = (count = 1) => act(async () => {
  for (let i = 0; i < count; i++) {
    const event = new window.Event("submit", { bubbles: true, cancelable: true });
    document.querySelector("form").dispatchEvent(event);
    assert.ok(event.defaultPrevented);
  }
});

test("each invalid field describes its own error and focus moves in form order", async () => {
  await mount();
  assert.ok(document.querySelector("form").noValidate);
  await fill({ fname: " ", lname: " 李 ", email: "x@a.b c", phone: "0".repeat(41), message: "x".repeat(3001) });
  const corrections = { ...required, phone: "(123) 456-7890", message: " ok " };
  for (const [id, value] of Object.entries(corrections)) {
    await submit();
    const input = field(id);
    assert.equal(document.activeElement.id, id);
    assert.equal(input.getAttribute("aria-invalid"), "true");
    const message = field(input.getAttribute("aria-describedby")).textContent;
    assert.ok(message);
    assert.equal(document.querySelector("[aria-live]").textContent, message);
    await fill({ [id]: value });
    assert.equal(input.getAttribute("aria-invalid"), "false");
    assert.ok(!input.hasAttribute("aria-describedby"));
    assert.equal(calls.length, 0);
  }
  await submit();
  assert.deepEqual(calls, [{
    fname: "Ab", lname: "𠮷", email: "x@a.b", phone: "(123) 456-7890",
    message: "ok", goals: "", interests: "", "bot-field": "", challenge: "local-test",
  }]);
});

test("escaped request size above 12,000 is local and the exact limit is allowed", async () => {
  await mount();
  await fill(required);
  await submit();
  const space = 12_000 - JSON.stringify(calls[0]).length;
  const exact = "\u0001".repeat(Math.floor(space / 6)) + "x".repeat(space % 6);
  await fill({ message: exact + "x" });
  await submit();
  assert.equal(calls.length, 1);
  assert.equal(document.activeElement.id, "message");
  assert.match(field("message-error").textContent, /too large/);
  await fill({ message: exact });
  await submit();
  assert.equal(JSON.stringify(calls[1]).length, 12_000);
});

test("duplicate events share one attempt, failure preserves answers, success clears them", async () => {
  const pending = Promise.withResolvers();
  respond = () => pending.promise;
  await mount();
  const answers = { ...required, phone: " +1 234 ", message: " line 1\nline 2 " };
  const checked = ["weight", "health", "learn", "handstands"];
  await fill(answers, checked);
  await submit(2);
  assert.equal(calls.length, 1);
  assert.equal(button().getAttribute("aria-busy"), "true");
  assert.match(document.querySelector("[aria-live]").textContent, /Joining/);
  assert.ok(button().disabled && document.querySelector("fieldset").disabled);
  await submit();
  assert.equal(calls.length, 1);
  await act(async () => pending.resolve({ success: false, error: "internal details" }));
  assert.ok(alert() === document.activeElement);
  assert.doesNotMatch(alert().textContent, /internal details/);
  assert.ok(!button().disabled && !document.querySelector("fieldset").disabled);
  for (const [id, answer] of Object.entries(answers)) assert.equal(field(id).value, answer);
  for (const id of checked) assert.ok(field(id).checked);

  respond = async () => ({ success: true });
  await submit(2);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(calls[1].goals, "Health & Longevity, Lose Weight");
  assert.equal(calls[1].interests, "Learn to Lift, Learn Handstands");
  assert.equal(calls[1].message, "line 1\nline 2");
  assert.ok(!alert());
  assert.equal(document.activeElement.getAttribute("role"), "status");
  assert.match(document.activeElement.textContent, /on the list/);
  for (const id of Object.keys(answers)) assert.equal(field(id).value, "");
  assert.equal(document.querySelectorAll(":checked").length, 0);
  await submit(2);
  assert.equal(calls.length, 2);
  assert.ok(button().disabled && document.querySelector('[role="status"]'));

  await fill(required);
  assert.ok(!button().disabled && !document.querySelector('[role="status"]'));
  await submit();
  assert.equal(calls.length, 3);
  for (const key of ["goals", "interests", "message", "phone"]) assert.equal(calls[2][key], "");
});

test("preparation failures and expiry allow a manual retry without sending or losing data", async () => {
  const pending = Promise.withResolvers();
  prepare = () => pending.promise;
  await mount();
  assert.ok(button().disabled);
  field("fname").focus();
  await fill(required);
  await submit();
  await act(async () => pending.reject(new Error("offline")));
  assert.equal(document.activeElement.id, "fname");
  assert.match(alert().textContent, /prepared/);
  await submit();
  assert.equal(calls.length, 0);

  for (const challenge of ["first", "renewed"]) {
    prepare = async () => ({ challenge });
    button().focus();
    await act(async () => button().click());
    assert.ok(!alert() && button() === document.activeElement);
    assert.equal(calls.length, challenge === "first" ? 0 : 1);
    assert.equal(field("fname").value, required.fname);
    respond = async () => ({ success: false, error: "This form session expired. Refresh the page and try again." });
    await submit();
    assert.equal(calls.at(-1).challenge, challenge);
    assert.match(alert().textContent, /expired/);
    await submit();
    assert.equal(calls.length, challenge === "first" ? 1 : 2);
  }
});

test("preparation retry never takes focus back from someone typing", async () => {
  prepare = async () => ({ error: "offline" });
  await mount();
  const pending = Promise.withResolvers();
  prepare = () => pending.promise;
  button().focus();
  await act(async () => button().click());
  field("lname").focus();
  await fill({ lname: "new" });
  await act(async () => pending.resolve({ challenge: "local-test" }));
  assert.equal(document.activeElement.id, "lname");
  assert.ok(!button().disabled);
  assert.equal(calls.length, 0);
});

test("a rejected attempt releases the guard and a rate limit gives specific guidance", async () => {
  await mount();
  await fill(required);
  respond = async () => { throw new Error("offline"); };
  for (let attempt = 1; attempt <= 2; attempt++) {
    button().focus();
    await act(async () => button().click());
    assert.equal(calls.length, attempt);
    assert.ok(document.activeElement === alert());
    assert.match(alert().textContent, /try again/);
  }
  respond = async () => ({ success: false, error: "Too many submissions. Please try again later." });
  await submit();
  assert.deepEqual(calls[2], calls[0]);
  assert.match(alert().textContent, /try again later/);
});

test("each goal and interest subset serializes in display order within 500 units", async () => {
  await mount();
  await fill(required);
  const choices = {
    goals: ["Get Stronger", "Health & Longevity", "Build Muscle", "Athletic Performance", "Lose Weight"],
    interests: ["Learn to Lift", "Compete in Powerlifting", "Work on Calisthenics Skills", "Learn Handstands"],
  };
  for (const [name, labels] of Object.entries(choices)) {
    const inputs = [...document.querySelectorAll(`input[name="${name}"]`)];
    assert.equal(inputs.length, labels.length);
    for (let mask = 0; mask < 2 ** labels.length; mask++) {
      const selected = (_, index) => Boolean(mask & (1 << index));
      const changes = inputs.filter((input, i) => input.checked !== selected(input, i));
      await fill({}, changes.map(input => input.id).reverse());
      const before = calls.length;
      await submit(2);
      assert.equal(calls.length, before + 1);
      const value = calls.at(-1)[name];
      assert.equal(value, labels.filter(selected).join(", "), `${name} subset ${mask}`);
      assert.ok(value.length <= 500);
    }
  }
});

test("a delayed response leaves focus outside the form if the user already moved on", async () => {
  const pending = Promise.withResolvers();
  respond = () => pending.promise;
  await mount();
  await fill(required);
  await submit();
  const outside = document.createElement("button");
  document.body.append(outside);
  outside.focus();
  await act(async () => pending.resolve({ success: true }));
  assert.ok(document.activeElement === outside);
  assert.ok(document.querySelector('[role="status"]'));
  outside.remove();
});
