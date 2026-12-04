import test from "node:test";
import assert from "node:assert/strict";
import { updateProfile, conflictingProfiles } from "./profiles.ts";
const config = () => ({ version: 1, revision: 3, fallback_id: "default", profiles: [
  { id: "default", name: "Padrão", enabled: true, priority: 0, rules: [], bindings: [{ device_id: null, input: { MouseButton: 8 }, action: { KeyChord: ["Alt", "Left"] } }] },
  { id: "browser", name: "Browser", enabled: true, priority: 10, rules: [{ app_id: "firefox", executable: null, title_contains: null }], bindings: [] },
] });
const draft = () => ({ id: null, name: "Trabalho", apps: "firefox\norg.kde.konsole\nfirefox", priority: "20", enabled: true, source: "default" });
test("creation copies independently, deduplicates apps, and reports overlap", () => {
  const c = config(); const d = draft();
  assert.deepEqual(conflictingProfiles(c, d).map(p => p.id), ["browser"]);
  const next = updateProfile(c, d, "new");
  assert.equal(next.revision, 3);
  assert.deepEqual(next.profiles[2].rules.map(r => r.app_id), ["firefox", "org.kde.konsole"]);
  next.profiles[2].bindings[0].action.KeyChord.push("Shift");
  assert.equal(c.profiles[0].bindings[0].action.KeyChord.length, 2);
  assert.equal(updateProfile(c, { ...d, source: "" }, "empty").profiles[2].bindings.length, 0);
});
test("editing preserves actions and fallback invariants", () => {
  const c = config();
  const next = updateProfile(c, { ...draft(), id: "default", enabled: false }, "unused");
  assert.equal(next.profiles.length, 2);
  assert.equal(next.profiles[0].enabled, true);
  assert.deepEqual(next.profiles[0].rules, []);
  assert.deepEqual(next.profiles[0].bindings, c.profiles[0].bindings);
  assert.throws(() => updateProfile(c, { ...draft(), apps: " " }, "new"));
  assert.throws(() => updateProfile(c, { ...draft(), priority: "1.5" }, "new"));
});
test("an association can be narrowed to one program of an application", async () => {
  const { associations, appIds, ruleLines, addAssociation, narrowAssociation, advancedRules, conflictingProfiles } = await import("./profiles.ts");
  const text = "com.modrinth.ModrinthApp | java\n firefox \ncom.modrinth.ModrinthApp | java\ncom.modrinth.ModrinthApp\nkonsole | \n\n";
  assert.deepEqual(associations(text), [
    { app_id: "com.modrinth.ModrinthApp", executable: "java" }, { app_id: "firefox", executable: null },
    { app_id: "com.modrinth.ModrinthApp", executable: null }, { app_id: "konsole", executable: null },
  ]);
  assert.deepEqual(appIds(text), ["com.modrinth.ModrinthApp", "firefox", "konsole"]);
  assert.equal(addAssociation("firefox", "launcher"), "firefox\nlauncher");
  assert.equal(addAssociation("launcher | java", "launcher"), "launcher | java", "a detection never widens a narrowed association");
  assert.equal(narrowAssociation("firefox\nlauncher", "launcher", "java"), "firefox\nlauncher | java");
  assert.equal(narrowAssociation("launcher | java\nlauncher", "launcher", "java"), "launcher | java");
  assert.equal(narrowAssociation("firefox", "launcher", "java"), "firefox\nlauncher | java");
  const c = config();
  const saved = updateProfile(c, { ...draft(), apps: "launcher | java\nfirefox" }, "game");
  const rules = saved.profiles.at(-1).rules;
  assert.deepEqual(rules, [{ app_id: "launcher", executable: "java", title_contains: null }, { app_id: "firefox", executable: null, title_contains: null }]);
  assert.equal(ruleLines(rules), "launcher | java\nfirefox");
  assert.equal(advancedRules(rules), false);
  assert.equal(advancedRules([{ app_id: "a", executable: null, title_contains: "x" }]), true);
  assert.equal(advancedRules([{ app_id: null, executable: "java", title_contains: null }]), true);
  const edited = updateProfile(saved, { ...draft(), id: "game", apps: "launcher" }, "unused");
  assert.deepEqual(edited.profiles.at(-1).rules, [{ app_id: "launcher", executable: null, title_contains: null }]);
  assert.deepEqual(conflictingProfiles(saved, { ...draft(), apps: "launcher" }).map(p => p.id), [], "the whole application and one of its programs do not overlap");
  assert.deepEqual(conflictingProfiles(saved, { ...draft(), apps: "launcher | java" }).map(p => p.id), ["game"]);
  assert.deepEqual(conflictingProfiles(saved, { ...draft(), apps: "firefox" }).map(p => p.id).sort(), ["browser", "game"]);
});
test("advanced predicates survive editing without app IDs", () => {
  const c = config(); c.profiles[1].rules = [{ app_id: null, executable: "/bin/editor", title_contains: "Work" }];
  const next = updateProfile(c, { ...draft(), id: "browser", apps: "", name: "Editor" }, "unused");
  assert.deepEqual(next.profiles[1].rules, c.profiles[1].rules);
});
test("deletion preserves the fallback and other profiles without mutating the loaded config", async () => {
  const { removeProfile } = await import("./profiles.ts");
  const c = config(); const next = removeProfile(c, "browser");
  assert.deepEqual(next.profiles.map(p => p.id), ["default"]);
  assert.deepEqual(next.profiles[0].bindings, c.profiles[0].bindings);
  assert.equal(c.profiles.length, 2);
  assert.equal(next.revision, c.revision, "the store owns revision changes");
  assert.throws(() => removeProfile(c, c.fallback_id), /Padrão/);
  assert.throws(() => removeProfile(c, "missing"), /não existe/);
});
test("profile icons survive edits and binding copies and can return to the default", () => {
  const icon = "data:image/png;base64,iVBORw0KGgo=";
  const c = config(); c.profiles[1].icon = icon;
  const edited = updateProfile(c, { ...draft(), id: "browser", icon }, "unused");
  assert.equal(edited.profiles[1].icon, icon);
  assert.equal(updateProfile(edited, { ...draft(), id: "browser" }, "unused").profiles[1].icon, icon);
  assert.equal(updateProfile(edited, { ...draft(), id: "browser", icon: null }, "unused").profiles[1].icon, null);
  assert.equal(updateProfile(c, { ...draft(), source: "browser" }, "new").profiles[2].icon, null, "copy actions without inheriting the source icon");
  assert.equal(c.profiles[1].icon, icon);
});
