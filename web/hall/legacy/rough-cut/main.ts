// Rough cut's browser code: the stage, the career sequence and the two models.
import { markScripted, setupCopy } from '../shared/dom.js';
import { setupRecord } from '../shared/record.js';
import { mountEngine } from './engine.js';
import { mountLedger } from './ledger.js';
import { setupStage } from './stage.js';

markScripted();

const record = document.querySelector<HTMLElement>('[data-record]');
if (record) setupRecord(record);
setupCopy();
for (const figure of document.querySelectorAll<HTMLElement>('[data-model="engine"]')) mountEngine(figure);
for (const figure of document.querySelectorAll<HTMLElement>('[data-model="ledger"]')) mountLedger(figure);
// Last, so the shots are measured with the models mounted.
setupStage();
