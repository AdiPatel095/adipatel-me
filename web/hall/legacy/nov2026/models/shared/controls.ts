export function isControlDisabled(control: HTMLElement): boolean {
  return control.getAttribute('aria-disabled') === 'true';
}

export function setControlDisabled(control: HTMLElement, reasonId: string | null) {
  if (reasonId) {
    control.setAttribute('aria-disabled', 'true');
    control.setAttribute('aria-describedby', reasonId);
  } else if (isControlDisabled(control)) {
    control.removeAttribute('aria-disabled');
    control.removeAttribute('aria-describedby');
  }
}
