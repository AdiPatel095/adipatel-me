// Lifelines' browser code: the record's messages, the section marker and the two live diagrams.
import { markScripted, prefersReducedMotion, setupCopy } from '../shared/dom.js';
import { setupRecord } from '../shared/record.js';
import { mountEngine } from './engine.js';
import { mountLedger } from './ledger.js';

markScripted();

const record = document.querySelector<HTMLElement>('[data-record]');
if (record) {
  const messages = [...record.querySelectorAll<HTMLElement>('.ll-msg')];
  const bars = [...record.querySelectorAll<HTMLElement>('[data-bar]')];
  const speed = 0.6;

  // The one authored moment: the record draws itself in time order.
  if (!prefersReducedMotion()) {
    const month = (item: HTMLElement) => Number(getComputedStyle(item).getPropertyValue('--m')) || 1;
    for (const bar of bars) {
      bar.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 520, delay: month(bar) * 26, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' });
    }
    for (const message of messages) {
      message.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 240 + month(message) * 26, easing: 'linear', fill: 'backwards' });
    }
    // Each head arrives as the drawing reaches the month its lifeline begins.
    for (const head of record.querySelectorAll<HTMLElement>('.ll-head')) {
      head.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: Math.max(0, month(head) * 26 - 60), easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' });
    }
  }

  setupRecord(record, {
    onChange(selection) {
      for (const bar of bars) {
        const id = bar.dataset.bar ?? '';
        if (!selection) delete bar.dataset.state;
        else if (selection.kind === 'row') bar.dataset.state = id === selection.id ? 'selected' : 'muted';
        else bar.dataset.state = selection.related.includes(id) ? 'related' : 'muted';
      }
      for (const message of messages) {
        const on = selection !== null && (selection.kind === 'skill'
          ? message.dataset.msgSkill === selection.id
          : message.dataset.msgTo === selection.id || message.dataset.msgFrom === selection.id);
        // Restart the ride each time a line lights up.
        message.removeAttribute('data-on');
        if (on) {
          message.style.setProperty('--ride', `${Math.max(240, message.offsetWidth / speed)}ms`);
          void message.offsetWidth;
          message.setAttribute('data-on', '');
        }
      }
    },
  });
}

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
