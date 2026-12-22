export function appendModelLog(log: HTMLElement, text: string) {
  const line = document.createElement('div');
  line.setAttribute('data-log-line', '');
  line.textContent = text;
  if (log.childElementCount === 3) log.firstElementChild?.remove();
  log.append(line);
}
