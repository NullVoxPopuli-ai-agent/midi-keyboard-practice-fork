const PREFIX = "midi-keyboard-practice:";

/**
 * Reads a setting from localStorage.
 *
 * The stored value can be from an older version of the app, or changed by hand,
 * so `isValid` decides if it is still good.
 */
export function readSetting<Value>(
  key: string,
  fallback: Value,
  isValid: (value: unknown) => value is Value,
): Value {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null");

    return isValid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writeSetting(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // storage is full or turned off: the setting lasts until the page closes
  }
}
