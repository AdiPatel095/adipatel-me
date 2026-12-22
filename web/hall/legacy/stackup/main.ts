import { markScripted, prefersReducedMotion, setupCopy } from '../shared/dom.js';
import { setupDepth } from './depth.js';
import { mountEngine } from './engine.js';
import { mountLedger } from './ledger.js';
import { orbit } from './orbit.js';
import { setupNets } from './record.js';

markScripted();
for (const hidden of document.querySelectorAll<HTMLElement>('[data-js-only]')) hidden.hidden = false;

const stack = document.querySelector<HTMLElement>('[data-stack]');
const apart = stack?.querySelector<HTMLButtonElement>('[data-stack-apart]');
const words = { apart: apart?.textContent ?? '', together: apart?.dataset.together ?? '' };
const setApart = (open: boolean) => {
  if (!stack || !apart) return;
  stack.dataset.apart = String(open);
  apart.setAttribute('aria-pressed', String(open));
  apart.textContent = open ? words.together : words.apart;

};

let control: ReturnType<typeof orbit> | null = null;
function startOrbit() {
  if (!stack || control) return;
  control = orbit(stack.querySelector<HTMLElement>('.st-stack__scene')!, stack.querySelector<HTMLElement>('[data-stack-planes]')!, { rx: 60, rz: -36 });
}

if (stack && apart) {
  startOrbit();
  // The one authored moment: the board arrives as one piece and comes apart.
  setApart(prefersReducedMotion());
  if (!prefersReducedMotion()) setTimeout(() => setApart(true), 380);
  apart.addEventListener('click', () => setApart(stack.dataset.apart !== 'true'));
  for (const button of stack.querySelectorAll<HTMLButtonElement>('[data-stack-turn]')) {
    button.addEventListener('click', () => {
      const degrees = Number(button.dataset.stackTurn) * 24;
      control?.turn(degrees);
    });
  }
}

setupDepth();
setupCopy();
const record = document.querySelector<HTMLElement>('[data-record]');
if (record) setupNets(record);
for (const figure of document.querySelectorAll<HTMLElement>('[data-model="engine"]')) mountEngine(figure);
for (const figure of document.querySelectorAll<HTMLElement>('[data-model="ledger"]')) mountLedger(figure);
