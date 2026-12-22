// The essay's browser code: live words, the caption that re-sets itself, and the two models.
import { markScripted, prefersReducedMotion, setupCopy } from '../shared/dom.js';
import { setupRecord } from '../shared/record.js';
import { mountEngine } from './engine.js';
import { mountLedger } from './ledger.js';
import { resetText } from './words.js';

markScripted();
for (const hidden of document.querySelectorAll<HTMLElement>('[data-js-only]')) hidden.hidden = false;

// The one authored moment: the highlighter passes over the words that can be pressed.
const live = [...document.querySelectorAll<HTMLElement>('.es-open .es-live')];
if (live.length && !prefersReducedMotion()) {
  live.forEach((word, index) => {
    word.style.setProperty('--drawn', '0%');
    word.style.transitionDelay = `${Math.min(index, 14) * 55}ms`;
  });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const word of live) word.style.removeProperty('--drawn');
    setTimeout(() => { for (const word of live) word.style.transitionDelay = ''; }, 1400);
  }));
}

const record = document.querySelector<HTMLElement>('[data-record]');
if (record) {
  setupRecord(record, {
    writeCaption: (caption, parts) => resetText(caption, parts),
  });
}

// The running head marks the section being read.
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
