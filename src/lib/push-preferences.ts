export type PushPreferences = { dispatch: boolean; payment: boolean };

export const defaultPushPreferences: PushPreferences = { dispatch: true, payment: true };

export function readPushPreferences(value: unknown): PushPreferences | null {
  if (!value || typeof value !== "object") return null;
  const { dispatch, payment } = value as Partial<PushPreferences>;
  if (typeof dispatch !== "boolean" || typeof payment !== "boolean" || (!dispatch && !payment)) return null;
  return { dispatch, payment };
}
