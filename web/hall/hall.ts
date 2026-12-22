export {};

// The catalogue is a list of ordinary links before enhancement.
const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const shelf = find('#shelf');
const viewer = find('#viewer');
const stage = find('#stage');
const dialog = find<HTMLDialogElement>('dialog');
const links = [...shelf.querySelectorAll<HTMLAnchorElement>('a[data-id]')];
const compact = matchMedia('(max-width: 900px)');
const modes = { desktop: find('#desktop'), mobile: find('#mobile') };
let mode: keyof typeof modes = compact.matches ? 'mobile' : 'desktop';
let selected = -1;
let frame: HTMLIFrameElement | undefined;

function layout() {
  if (!frame || !stage.clientWidth) return;
  // Zoom keeps the small, fixed typography of old sites legible on a 4K display.
  const zoom = mode === 'desktop' ? Math.max(1, stage.clientWidth / 1560)
    : Math.max(1, Math.min(stage.clientHeight / 956, stage.clientWidth / 440));
  frame.style.zoom = String(zoom);
  const width = stage.clientWidth / zoom;
  // Narrow displays still get a true desktop layout. Scale the embedded document to fit.
  const viewport = mode === 'mobile' ? Math.min(440, width) : Math.max(1200, width);
  const scale = Math.min(1, width / viewport);
  frame.style.width = viewport + 'px';
  frame.style.height = Math.ceil(stage.clientHeight / (scale * zoom)) + 'px';
  frame.style.transform = 'translateX(-50%) scale(' + scale + ')';
}

function setMode(next: keyof typeof modes) {
  mode = next;
  for (const [name, button] of Object.entries(modes)) {
    button.setAttribute('aria-pressed', String(name === mode));
  }
  layout();
}

function reveal() {
  links[selected]?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function select(index: number) {
  links[selected]?.removeAttribute('aria-current');
  selected = index;
  const link = links[index];
  const title = link.textContent.trim();
  link.setAttribute('aria-current', 'true');
  find('#position').textContent = (index + 1) + ' / ' + links.length;
  find('#title').textContent = title;
  find('#edition-name').textContent = title;
  for (const key of ['model', 'date', 'thesis']) find('#' + key).textContent = link.dataset[key]!;
  find('#palette').replaceChildren(...link.dataset.palette!.split(' ').map(color => {
    const swatch = document.createElement('span');
    swatch.style.backgroundColor = color;
    swatch.title = color;
    swatch.setAttribute('role', 'img');
    swatch.setAttribute('aria-label', color);
    return swatch;
  }));
  // A fresh frame releases the previous edition's timers and keeps its history out of the switch.
  const next = document.createElement('iframe');
  next.title = title + ' · Adi Patel';
  next.sandbox.add('allow-scripts', 'allow-downloads', 'allow-popups', 'allow-popups-to-escape-sandbox');
  next.src = link.href;
  next.addEventListener('load', () => next.classList.add('ready'), { once: true });
  frame = next;
  stage.replaceChildren(next);
  layout();
  reveal();
}

function fromUrl() {
  const index = Math.max(0, links.findIndex(link => '#' + link.dataset.id === location.hash));
  if (index !== selected) select(index);
}

function navigate(index: number) {
  const next = (index + links.length) % links.length;
  if (dialog.open) dialog.close();
  if (next !== selected) history.pushState(null, '', '#' + links[next].dataset.id);
  select(next);
}

function setupShelf() {
  dialog.close();
  if (compact.matches) dialog.append(shelf);
  else viewer.before(shelf);
  reveal();
}

function expand(on: boolean) {
  document.body.classList.toggle('expanded', on);
  const button = find('#expand');
  button.setAttribute('aria-pressed', String(on));
  button.title = on ? 'Exit expanded preview' : 'Expand preview';
  button.setAttribute('aria-label', button.title);
  if (!on) reveal();
}

links.forEach((link, index) => link.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(index);
}));
find('.skip').onclick = event => {
  event.preventDefault();
  viewer.focus();
};
find('#count').textContent = links.length + (links.length === 1 ? ' edition' : ' editions');
find('#prev').onclick = () => navigate(selected - 1);
find('#next').onclick = () => navigate(selected + 1);
find('#browse').onclick = () => {
  dialog.showModal();
  links[selected].focus({ preventScroll: true });
  reveal();
};
find('#close').onclick = () => dialog.close();
find('#expand').onclick = () => expand(!document.body.classList.contains('expanded'));
modes.desktop.onclick = () => setMode('desktop');
modes.mobile.onclick = () => setMode('mobile');
addEventListener('keydown', event => {
  if (find('#details').matches(':popover-open')) return;
  if (event.key === 'Escape' && !dialog.open) expand(false);
  if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!direction || dialog.open) return;
  event.preventDefault();
  navigate(selected + direction);
  if (shelf.contains(document.activeElement)) links[selected].focus();
});
addEventListener('hashchange', fromUrl);
compact.addEventListener('change', setupShelf);
new ResizeObserver(layout).observe(stage);
viewer.hidden = false;
setupShelf();
setMode(mode);
fromUrl();
