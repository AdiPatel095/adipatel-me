// Paper trail's browser code: loose paper, the planner and tab file, and the two counters.
import { markScripted, setupCopy } from '../shared/dom.js';
import { setupRecord } from '../shared/record.js';
import { mountEngine } from './engine.js';
import { mountLedger } from './ledger.js';
import { loose, squareUp } from './touch.js';

markScripted();

const pieces = [...document.querySelectorAll<HTMLElement>('[data-loose]')];
for (const piece of pieces) loose(piece);
const tidy = document.querySelector<HTMLButtonElement>('[data-tidy]');
if (tidy && pieces.length) {
  tidy.hidden = false;
  tidy.addEventListener('click', () => {
    squareUp();
  });
}

const record = document.querySelector<HTMLElement>('[data-record]');
if (record) setupRecord(record);

const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-section-link]')];
const sections = links.map((link) => document.getElementById(link.dataset.sectionLink ?? '')).filter((section): section is HTMLElement => section !== null);
if (sections.length) {
  const mark = () => {
    const line = innerHeight * 0.35;
    const current = sections.filter((section) => section.getBoundingClientRect().top <= line).pop();
    for (const link of links) {
      if (current && link.dataset.sectionLink === current.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  addEventListener('scroll', mark, { passive: true });
  mark();
}

setupCopy();
for (const figure of document.querySelectorAll<HTMLElement>('[data-model="engine"]')) mountEngine(figure);
for (const figure of document.querySelectorAll<HTMLElement>('[data-model="ledger"]')) mountLedger(figure);
