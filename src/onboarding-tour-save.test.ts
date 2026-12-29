import assert from "node:assert/strict";
import test from "node:test";
import { JOURNEY_HOME } from "./onboarding";
import { forcedTourHandlers } from "./onboarding-tour";
import type { TourSaveFailure } from "./onboarding-tour-save-notice";

const base = { tour: "nordbank", next: JOURNEY_HOME, retryDelayMs: 1 };

test("kan rundturen ikke gemmes, sendes eleven først videre, når den er gemt", async () => {
  let down = true;
  let calls = 0;
  const visited: string[] = [];
  const failures: TourSaveFailure[] = [];
  const h = forcedTourHandlers({
    ...base,
    onCompleted: async () => { calls++; if (down) throw new Error("db nede"); },
    navigate: (url) => visited.push(url),
    onSaveFailed: (f) => failures.push(f),
  });
  await h.onComplete("nordbank");
  assert.deepEqual([calls, visited, failures.length, failures[0]?.leaves], [3, [], 1, true]);
  assert.equal(await failures[0].retry(), false);
  assert.deepEqual(visited, []);
  down = false;
  assert.equal(await failures[0].retry(), true);
  assert.deepEqual(visited, [JOURNEY_HOME.url]);
});

/** Lige nok DOM til beskeden. */
class El {
  id = ""; type = ""; textContent = ""; disabled = false; style = {}; children: El[] = []; attrs: Record<string, string> = {};
  parent: El | null = null; on: Record<string, () => void> = {};
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(k: string, f: () => void) { this.on[k] = f; }
  append(...c: El[]) { for (const x of c) { x.parent = this; this.children.push(x); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  focus() {}
  all(): El[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}
async function withDom(lang: string, run: (body: El) => Promise<void>) {
  const body = new El("body");
  const g = globalThis as { document?: unknown };
  g.document = {
    body, documentElement: { lang },
    createElement: (t: string) => new El(t),
    getElementById: (id: string) => body.all().find((e) => e.id === id) ?? null,
  };
  try { await run(body); } finally { delete g.document; }
}
const buttons = (body: El) => body.all().filter((e) => e.tag === "button");
const tick = () => new Promise((r) => setTimeout(r, 30));

test("standard: en besked med Prøv igen og Fortsæt uden at gemme, aldrig en blindgyde", async () => {
  let down = true;
  const visited: string[] = [];
  const h = forcedTourHandlers({
    ...base,
    onCompleted: async () => { if (down) throw new Error("db nede"); },
    navigate: (url) => visited.push(url),
  });
  await withDom("da", async (body) => {
    await h.onComplete("nordbank");
    await h.onComplete("nordbank");
    assert.equal(body.children.length, 1, "kun én besked ad gangen");
    assert.deepEqual(buttons(body).map((b) => b.textContent), ["Prøv igen", "Fortsæt uden at gemme"]);
    assert.ok(!body.all().some((e) => /[–—]/.test(e.textContent)));
    buttons(body)[0].on.click();
    await tick();
    assert.deepEqual([body.children.length, buttons(body)[0].disabled, visited.length], [1, false, 0]);
    down = false;
    buttons(body)[0].on.click();
    await tick();
    assert.deepEqual([body.children.length, visited], [0, [JOURNEY_HOME.url]]);
  });
  down = true;
  await withDom("en", async (body) => {
    await h.onComplete("nordbank");
    assert.equal(buttons(body)[0].textContent, "Try again");
    buttons(body)[1].on.click();
    assert.deepEqual([body.children.length, visited.length], [0, 2]);
  });
});

test("rejsens sidste rundtur: beskeden kan lukkes, og uden browser sker der ikke noget", async () => {
  const h = forcedTourHandlers({ ...base, next: null, onCompleted: async () => { throw new Error("db nede"); } });
  await h.onComplete("nordbank");
  await withDom("da", async (body) => {
    await h.onComplete("nordbank");
    assert.equal(buttons(body)[1].textContent, "Luk");
    buttons(body)[1].on.click();
    assert.equal(body.children.length, 0);
  });
});
