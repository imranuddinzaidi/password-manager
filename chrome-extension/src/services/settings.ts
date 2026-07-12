export interface LocalSettings { autoLockMinutes: number; }

const SETTINGS_KEY = "nonSensitiveSettings";
const DEFAULT_SETTINGS: LocalSettings = { autoLockMinutes: 5 };

export async function loadSettings(): Promise<LocalSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  const value = result[SETTINGS_KEY];
  if (typeof value !== "object" || value === null || Array.isArray(value)) return DEFAULT_SETTINGS;
  const minutes = (value as Record<string, unknown>).autoLockMinutes;
  return typeof minutes === "number" && Number.isInteger(minutes) && minutes >= 1 && minutes <= 60
    ? { autoLockMinutes: minutes }
    : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: LocalSettings): Promise<void> {
  if (!Number.isInteger(settings.autoLockMinutes) || settings.autoLockMinutes < 1 || settings.autoLockMinutes > 60) {
    throw new Error("Invalid auto-lock duration.");
  }
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}
