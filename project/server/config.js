// Central server config: level hierarchy and per-severity deadline windows.
// Levels are config, never DB text — officer names come from i18n translation files.

export const LEVELS = [1, 2, 3, 4];

export const CATEGORIES = ['POTHOLE', 'GARBAGE', 'STREETLIGHT'];
export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'];

export const WINDOWS_MS = {
  HIGH: 24 * 60 * 60 * 1000,
  MEDIUM: 48 * 60 * 60 * 1000,
  LOW: 72 * 60 * 60 * 1000,
};

export function windowFor(severity) {
  const ms = WINDOWS_MS[severity];
  if (!ms) throw new Error(`Unknown severity: ${severity}`);
  return ms;
}
