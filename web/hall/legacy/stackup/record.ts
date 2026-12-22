// Net highlighting on the timeline layer: selecting a skill or a role draws an airwire from it to
// everything on the other side it connects to.
import { setupRecord, type Selection } from '../shared/record.js';

const SVG = 'http://www.w3.org/2000/svg';

export function setupNets(root: HTMLElement, onSelect?: (selection: Selection | null) => void): void {
  const wires = root.querySelector<SVGSVGElement>('[data-wires]');
  let current: Selection | null = null;

  function centre(element: Element, box: DOMRect): [number, number] {
    const rect = element.getBoundingClientRect();
    return [rect.left + rect.width / 2 - box.left, rect.top + rect.height / 2 - box.top];
  }

  function draw() {
    if (!wires) return;
    wires.replaceChildren();
    if (!current) return;
    const box = root.getBoundingClientRect();
    const from = current.element.querySelector('.st-pad, .st-rec__trace') ?? current.element;
    const [x1, y1] = centre(from, box);
    for (const id of current.related) {
      const other = root.querySelector(current.kind === 'row' ? `[data-skill="${id}"] .st-pad` : `[data-row="${id}"] .st-rec__trace`);
      if (!other) continue;
      const [x2, y2] = centre(other, box);
      const line = document.createElementNS(SVG, 'line');
      line.setAttribute('x1', x1.toFixed(1));
      line.setAttribute('y1', y1.toFixed(1));
      line.setAttribute('x2', x2.toFixed(1));
      line.setAttribute('y2', y2.toFixed(1));
      wires.append(line);
    }
  }

  setupRecord(root, {
    onChange(selection) {
      current = selection;
      draw();
      onSelect?.(selection);
    },
  });
  new ResizeObserver(draw).observe(root);
}
