import type { Rule } from "./profiles";

// Only explicit game identities can select artwork. Names and generic Gamescope
// associations are not reliable enough to infer a Steam game.
// A Gamescope launch is detected as `steam:<id>`; a Proton window reports
// `steam_app_<id>`. Both name the same game and share the `steam:<id>` artwork.
export function steamApps(rules: Pick<Rule, "app_id">[]): string[] {
  return [...new Set(rules.flatMap(({ app_id }) => {
    const value = /^steam(?::|_app_)([1-9]\d{0,9})$/.exec(app_id ?? "")?.[1];
    return value && Number(value) <= 0xffffffff ? [`steam:${value}`] : [];
  }))];
}
export type SteamCover = { app_id: string; image: string };
export type FindSteamCovers = (appIds: string[]) => Promise<SteamCover[]>;
export function coverFor(rules: Pick<Rule, "app_id">[], covers: SteamCover[]): string | undefined {
  for (const id of steamApps(rules)) {
    const cover = covers.find(cover => cover.app_id === id && cover.image.startsWith("data:image/jpeg;base64,"));
    if (cover) return cover.image;
  }
}
