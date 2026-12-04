import { invoke } from "@tauri-apps/api/core";

// name_known is false when the name is only a placeholder built from the ID.
export type ApplicationIcon = { app_id: string; name: string; icon: string; name_known?: boolean };
export type FindApplicationIcons = (appIds: string[]) => Promise<ApplicationIcon[]>;
export const findApplicationIcons: FindApplicationIcons = appIds => invoke("find_application_icons", { appIds });
