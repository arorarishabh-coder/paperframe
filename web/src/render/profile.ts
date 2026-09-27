export type PanelMode = "1bit";

export type PanelProfile = {
  id: string;
  width: number;
  height: number;
  mode: PanelMode;
};

export const PROFILES: Record<string, PanelProfile> = {
  ws75v2: { id: "ws75v2", width: 800, height: 480, mode: "1bit" },
};

export const DEFAULT_PROFILE = PROFILES.ws75v2;

/** Page margin on the 8px grid. */
export const MARGIN = 32;
