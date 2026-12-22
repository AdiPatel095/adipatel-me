export const ON_OFF = { on: 'On', off: 'Off' } as const;
export const RESET_LOG = 'Reset.';
export const EMPTY_WINDOW = 'None';

export function shownStatement(statement: string) {
  return `Shown: ${statement}`;
}
