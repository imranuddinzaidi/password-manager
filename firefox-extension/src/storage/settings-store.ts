const SETTINGS_KEY = "nonSensitiveSettings";

export interface NonSensitiveSettings {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  googleOAuthClientId: string;
}

const defaults: NonSensitiveSettings = { autoLockMinutes: 5, clipboardClearSeconds: 30, googleOAuthClientId: "209691378062-qh9kk77lu2n9qcpk1uc35egd5oleortn.apps.googleusercontent.com" };

export async function getSettings(): Promise<NonSensitiveSettings> {
  const result = await browser.storage.local.get(SETTINGS_KEY);
  const candidate = result[SETTINGS_KEY];
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) return defaults;
  const value = candidate as Partial<NonSensitiveSettings>;
  return {
    autoLockMinutes: validMinutes(value.autoLockMinutes) ? value.autoLockMinutes : defaults.autoLockMinutes,
    clipboardClearSeconds: validSeconds(value.clipboardClearSeconds) ? value.clipboardClearSeconds : defaults.clipboardClearSeconds,
    googleOAuthClientId: typeof value.googleOAuthClientId === "string" && value.googleOAuthClientId.length > 0 ? value.googleOAuthClientId : defaults.googleOAuthClientId
  };
}
export async function setGoogleOAuthClientId(clientId: string): Promise<NonSensitiveSettings> { const settings = { ...(await getSettings()), googleOAuthClientId: clientId.trim() }; await browser.storage.local.set({ [SETTINGS_KEY]: settings }); return settings; }

export async function setAutoLockMinutes(minutes: number): Promise<NonSensitiveSettings> {
  if (!validMinutes(minutes)) throw new Error("Invalid auto-lock duration.");
  const settings = { ...(await getSettings()), autoLockMinutes: minutes };
  await browser.storage.local.set({ [SETTINGS_KEY]: settings });
  return settings;
}

function validMinutes(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1440;
}
function validSeconds(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 5 && value <= 300;
}
