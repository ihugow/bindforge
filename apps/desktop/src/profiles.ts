import type { ConfiguredDevice } from "./configured-devices";
export type Rule = { app_id: string | null; executable: string | null; title_contains: string | null };
export type Binding = {
  device_id: string | null;
  input: { Key: string } | { MouseButton: number };
  action: { KeyChord: string[] } | { MouseButton: number } | "Disabled";
};
export type Profile = { id: string; name: string; icon?: string | null; enabled: boolean; priority: number; rules: Rule[]; bindings: Binding[] };
export type Config = { devices?: ConfiguredDevice[]; version: number; revision: number; fallback_id: string; profiles: Profile[] };
export type Draft = { icon?: string | null; id: string | null; name: string; apps: string; priority: string; enabled: boolean; source: string };
// An association line is an application ID, optionally narrowed to one program
// of that application: "com.modrinth.ModrinthApp | java".
const PROGRAM = " | ";
export type Association = { app_id: string; executable: string | null };
export function associations(value: string): Association[] {
  const seen = new Set<string>();
  return value.split(/\r?\n/).flatMap(line => {
    const at = line.indexOf(PROGRAM);
    const app_id = (at < 0 ? line : line.slice(0, at)).trim();
    const executable = at < 0 ? null : line.slice(at + PROGRAM.length).trim() || null;
    const key = JSON.stringify([app_id, executable]);
    if (!app_id || seen.has(key)) return [];
    seen.add(key);
    return [{ app_id, executable }];
  });
}
const line = ({ app_id, executable }: Association) => executable ? `${app_id}${PROGRAM}${executable}` : app_id;
export function appIds(value: string): string[] {
  return [...new Set(associations(value).map(a => a.app_id))];
}
// Title rules and rules without an application ID have no line form; the editor preserves them untouched.
export function advancedRules(rules: Rule[]): boolean {
  return rules.some(r => r.title_contains !== null || r.app_id === null);
}
export function ruleLines(rules: Rule[]): string {
  return rules.flatMap(r => r.app_id ? [line({ app_id: r.app_id, executable: r.executable })] : []).join("\n");
}
/** Add a detected application unless the list already has it, narrowed or not. */
export function addAssociation(value: string, app_id: string): string {
  const current = associations(value);
  return (current.some(a => a.app_id === app_id) ? current : [...current, { app_id, executable: null }]).map(line).join("\n");
}
/** Limit an application's association to one of its programs. */
export function narrowAssociation(value: string, app_id: string, executable: string): string {
  const narrowed = associations(value).map(a => a.app_id === app_id && a.executable === null ? { app_id, executable } : a);
  if (!narrowed.some(a => a.app_id === app_id && a.executable === executable)) narrowed.push({ app_id, executable });
  return associations(narrowed.map(line).join("\n")).map(line).join("\n");
}
export function updateProfile(config: Config, draft: Draft, newId: string): Config {
  const existing = config.profiles.find(p => p.id === draft.id);
  const fallback = existing?.id === config.fallback_id;
  const name = draft.name.trim();
  const apps = associations(draft.apps);
  if (!name || new TextEncoder().encode(name).length > 128 || /[\x00-\x1f\x7f]/.test(name)) throw new Error("Informe um nome de até 128 bytes.");
  if (!fallback && !apps.length && !(existing && advancedRules(existing.rules))) throw new Error("Informe pelo menos um ID de aplicativo.");
  const priority = Number(draft.priority);
  if (!draft.priority.trim() || !Number.isInteger(priority) || priority < -2147483648 || priority > 2147483647) throw new Error("A prioridade deve ser um número inteiro de 32 bits.");
  const source = existing ?? config.profiles.find(p => p.id === draft.source);
  const advanced = !!existing && advancedRules(existing.rules);
  const profile: Profile = {
    id: existing?.id ?? newId, name, icon: draft.icon === undefined ? existing?.icon ?? null : draft.icon, enabled: fallback ? true : draft.enabled, priority,
    // Preserve advanced predicates when editing an existing rule's application list.
    rules: fallback ? [] : advanced ? structuredClone(existing!.rules) : apps.map(({ app_id, executable }) => existing?.rules.find(r => r.app_id === app_id && r.executable === executable) ?? { app_id, executable, title_contains: null }),
    bindings: structuredClone(source?.bindings ?? []),
  };
  if (!existing && config.profiles.some(p => p.id === newId)) throw new Error("ID de perfil duplicado.");
  return { ...config, profiles: existing ? config.profiles.map(p => p.id === existing.id ? profile : p) : [...config.profiles, profile] };
}
export function conflictingProfiles(config: Config, draft: Draft): Profile[] {
  // The same application narrowed to different programs does not overlap.
  const apps = associations(draft.apps);
  return config.profiles.filter(p => p.id !== draft.id && p.enabled && p.rules.some(r => apps.some(a => a.app_id === r.app_id && a.executable === r.executable)));
}

export function removeProfile(config: Config, id: string): Config {
  if (id === config.fallback_id) throw new Error("O perfil Padrão não pode ser excluído.");
  if (!config.profiles.some(p => p.id === id)) throw new Error("Este perfil não existe mais. Recarregue a lista.");
  return { ...config, profiles: config.profiles.filter(p => p.id !== id) };
}
