import { announce, COPY_FEEDBACK, createCopyAction, isControlDisabled, modelEnvironment, motionPreference, setControlDisabled, setLamp, } from './kit.js';
import { setupHour } from './hour.js';
const headingSelector = 'h1, h2, h3, h4, h5, h6';
function fragmentTarget(hash) {
    let id;
    try {
        id = decodeURIComponent(hash.slice(1));
    }
    catch {
        return null;
    }
    const target = document.getElementById(id);
    if (!target || target.matches(`${headingSelector}, [tabindex="-1"]`))
        return target;
    for (const label of (target.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
        const heading = document.getElementById(label);
        if (heading?.matches(headingSelector))
            return heading;
    }
    return target.querySelector(headingSelector) ?? target;
}
function reveal(target, behavior, toTop = false) {
    const root = document.documentElement;
    const footer = document.querySelector('body > footer');
    if (footer) {
        const offset = parseFloat(getComputedStyle(root).scrollPaddingTop);
        const spaceBelow = footer.getBoundingClientRect().bottom - target.getBoundingClientRect().top;
        document.body.toggleAttribute('data-fragment-scroll-room', !toTop && spaceBelow < root.clientHeight - offset);
    }
    if (!target.hasAttribute('tabindex'))
        target.tabIndex = -1;
    target.focus({ preventScroll: true });
    if (toTop)
        window.scrollTo({ top: 0, behavior });
    else
        target.scrollIntoView({ block: 'start', behavior });
}
function trackCurrentSection(nav) {
    const links = [...nav.querySelectorAll('[data-section-link]')];
    const ids = new Set(links.map((link) => link.dataset.sectionLink));
    const places = [...ids].flatMap((id) => {
        const section = document.getElementById(id);
        return section ? [{ id, element: section.closest('[data-city-scroll]') ?? section }] : [];
    });
    if (!places.length)
        return;
    let current;
    let frame = 0;
    function update() {
        frame = 0;
        const line = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 24;
        const place = places.find(({ element }) => {
            const { top, bottom } = element.getBoundingClientRect();
            return top <= line && line < bottom;
        });
        if (current === place?.id)
            return;
        current = place?.id;
        for (const link of links) {
            if (link.dataset.sectionLink === current)
                link.setAttribute('aria-current', 'true');
            else
                link.removeAttribute('aria-current');
        }
    }
    function scheduleUpdate() {
        if (!frame)
            frame = requestAnimationFrame(update);
    }
    const resize = new ResizeObserver(scheduleUpdate);
    for (const { element } of places)
        resize.observe(element);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    update();
}
function setupMenu(nav, brand) {
    const toggle = nav.querySelector('[data-menu-toggle]');
    const label = toggle.querySelector('[data-menu-label]');
    const sheet = document.getElementById(toggle.getAttribute('aria-controls'));
    const links = [...sheet.querySelectorAll('a[href]')];
    const mobile = matchMedia('(width < 900px)');
    function setOpen(open) {
        sheet.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        label.textContent = (open ? toggle.dataset.closeLabel : toggle.dataset.openLabel);
        (mobile.matches ? toggle : brand).focus({ preventScroll: true });
    }
    toggle.addEventListener('click', () => setOpen(Boolean(sheet.hidden)));
    mobile.addEventListener('change', () => {
        if (!mobile.matches && !sheet.hidden)
            setOpen(false);
    });
    document.addEventListener('focusin', (event) => {
        if (!sheet.hidden && event.target instanceof Node && !nav.contains(event.target))
            toggle.focus();
    });
    document.addEventListener('keydown', (event) => {
        if (sheet.hidden)
            return;
        if (event.key === 'Escape') {
            event.preventDefault();
            setOpen(false);
        }
        if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey)
            return;
        const last = links.at(-1);
        if (event.shiftKey ? document.activeElement === brand : document.activeElement === last) {
            event.preventDefault();
            (event.shiftKey ? last : brand).focus();
        }
    });
    return (link) => {
        if (!sheet.hidden && (sheet.contains(link) || link === brand))
            setOpen(false);
    };
}
export function setupNavigation() {
    const nav = document.querySelector('.bar__nav');
    const brand = nav?.querySelector('.bar__home');
    if (!nav || !brand)
        return;
    const closeMenuFor = setupMenu(nav, brand);
    const motion = motionPreference();
    trackCurrentSection(nav);
    document.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
        const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
        if (!link || (link.target && link.target !== '_self'))
            return;
        closeMenuFor(link);
        if (link.hasAttribute('download'))
            return;
        const url = new URL(link.href);
        const toTop = link === brand && document.getElementById('top') !== null;
        if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search)
            return;
        const target = toTop ? document.getElementById('site-heading') : url.hash ? fragmentTarget(url.hash) : null;
        if (!target)
            return;
        event.preventDefault();
        closeMenuFor(brand);
        try {
            history.replaceState(history.state, '', url);
        }
        catch {
        }
        reveal(target, motion.matches ? 'instant' : 'smooth', toTop);
    });
    window.addEventListener('hashchange', () => {
        closeMenuFor(brand);
        const target = fragmentTarget(location.hash);
        if (target)
            reveal(target, 'instant');
        else
            document.body.removeAttribute('data-fragment-scroll-room');
    });
    const initialHref = location.href;
    const initialTarget = fragmentTarget(location.hash);
    if (initialTarget) {
        const interaction = new AbortController();
        const stop = () => interaction.abort();
        const options = { capture: true, signal: interaction.signal };
        for (const type of ['pointerdown', 'keydown', 'wheel'])
            document.addEventListener(type, stop, options);
        const loaded = document.readyState === 'complete'
            ? Promise.resolve()
            : new Promise((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
        void Promise.all([loaded, document.fonts.ready]).then(() => requestAnimationFrame(() => {
            if (!interaction.signal.aborted && location.href === initialHref)
                reveal(initialTarget, 'instant');
            stop();
        }));
    }
}
function upgradeToolbar(toolbar, kind) {
    toolbar.setAttribute('role', 'toolbar');
    toolbar.removeAttribute('aria-labelledby');
    toolbar.setAttribute('aria-label', toolbar.dataset.toolbarLabel);
    if (kind === 'row')
        toolbar.setAttribute('aria-orientation', 'vertical');
    return [...toolbar.querySelectorAll(`[data-${kind}]`)].map((element, index) => {
        const button = document.createElement('button');
        for (const { name, value } of element.attributes)
            button.setAttribute(name, value);
        button.type = 'button';
        button.tabIndex = index === 0 ? 0 : -1;
        button.setAttribute('aria-pressed', 'false');
        button.append(...element.childNodes);
        element.replaceWith(button);
        return {
            button, kind, id: button.dataset[kind], uses: (button.dataset.uses ?? '').split(' '),
            column: button.closest('[data-skill-group]'), lamp: button.querySelector('.lamp'),
        };
    });
}
function renderHighlights(items, active) {
    for (const item of items) {
        if (item === active || (active && item.kind !== active.kind && active.uses.includes(item.id))) {
            item.button.dataset.recordState = 'highlight';
            setLamp(item.lamp, 'highlight');
        }
        else if (active && item.kind !== active.kind) {
            item.button.dataset.recordState = 'muted';
            setLamp(item.lamp, 'off');
        }
        else {
            delete item.button.dataset.recordState;
            setLamp(item.lamp, 'off');
        }
    }
}
function createChart(record) {
    const towers = [...record.querySelectorAll('[data-building]')].map((tower) => ({
        id: tower.dataset.building, tower,
        floors: [...tower.querySelectorAll('[data-floor]')],
        label: record.querySelector(`[data-label="${tower.dataset.building}"]`),
    }));
    return (active) => {
        for (const { id, tower, floors, label } of towers) {
            let used = active?.kind === 'row' && active.id === id;
            for (const floor of floors) {
                const lit = active !== null && (active.kind === 'row' ? active.id === id : active.id === floor.dataset.floor);
                floor.toggleAttribute('data-lit', lit);
                used ||= lit;
            }
            tower.toggleAttribute('data-off', active !== null && !used);
            label?.toggleAttribute('data-on', used);
        }
    };
}
export function setupRecord() {
    const record = document.getElementById('record');
    const timeline = record?.querySelector('[data-record-timeline]');
    const skillList = record?.querySelector('[data-record-skills]');
    const caption = record?.querySelector('[data-record-caption]');
    if (!record || !timeline || !skillList || !caption)
        return;
    const rows = upgradeToolbar(timeline, 'row');
    const skills = upgradeToolbar(skillList, 'skill');
    const items = [...rows, ...skills];
    const byButton = new Map(items.map((item) => [item.button, item]));
    const tabStops = { row: rows[0].button, skill: skills[0].button };
    const defaultCaption = caption.textContent;
    const hover = matchMedia('(any-hover: hover)');
    const columns = matchMedia('(min-width: 900px)');
    const showChart = createChart(record);
    let selected = null;
    let preview = null;
    function itemFor(target) {
        const button = target instanceof Element ? target.closest('button') : null;
        return button ? byButton.get(button) : undefined;
    }
    function setTabStop(item) {
        tabStops[item.kind].tabIndex = -1;
        tabStops[item.kind] = item.button;
        item.button.tabIndex = 0;
    }
    const select = (item) => {
        selected?.button.setAttribute('aria-pressed', 'false');
        selected = item;
        selected?.button.setAttribute('aria-pressed', 'true');
        preview = null;
        renderHighlights(items, selected);
        showChart(selected);
        if (!selected) {
            caption.textContent = defaultCaption;
            return;
        }
        const parts = JSON.parse(selected.button.dataset.caption);
        caption.replaceChildren(...parts.map((part) => {
            if (typeof part === 'string')
                return part;
            const link = document.createElement('a');
            link.href = part.href;
            link.textContent = part.text;
            return link;
        }));
    };
    for (const item of items) {
        item.button.addEventListener('pointerenter', (event) => {
            if (!hover.matches || event.pointerType === 'touch')
                return;
            preview = item;
            renderHighlights(items, preview);
            showChart(preview);
        });
        item.button.addEventListener('pointerleave', () => {
            if (preview !== item)
                return;
            preview = null;
            renderHighlights(items, selected);
            showChart(selected);
        });
    }
    record.addEventListener('click', (event) => {
        const building = event.target instanceof Element ? event.target.closest('[data-building]') : null;
        const item = itemFor(event.target) ?? rows.find(({ id }) => id === building?.dataset.building);
        if (!item)
            return;
        setTabStop(item);
        select(selected === item ? null : item);
    });
    record.addEventListener('focusin', (event) => {
        const item = itemFor(event.target);
        if (item)
            setTabStop(item);
    });
    record.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && (selected || preview)) {
            event.preventDefault();
            const restoreFocus = caption.contains(document.activeElement);
            const previous = selected;
            select(null);
            if (restoreFocus)
                previous?.button.focus();
            return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
            return;
        const item = itemFor(event.target);
        if (!item)
            return;
        const group = item.kind === 'row' ? rows : skills;
        const index = group.indexOf(item);
        let next;
        if (event.key === 'Home')
            next = group[0];
        else if (event.key === 'End')
            next = group.at(-1);
        else if (item.kind === 'skill' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
            next = group[index + (event.key === 'ArrowLeft' ? -1 : 1)];
        }
        else if ((item.kind === 'row' || columns.matches) && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
            const adjacent = group[index + (event.key === 'ArrowUp' ? -1 : 1)];
            if (adjacent && adjacent.column === item.column)
                next = adjacent;
        }
        else
            return;
        event.preventDefault();
        next?.button.focus();
    });
}
function selectText(value) {
    const range = document.createRange();
    range.selectNodeContents(value);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
}
export function setupCopyButtons(root = document) {
    for (const row of root.querySelectorAll('[data-copy-row]')) {
        const button = row.querySelector('[data-copy-button]');
        const label = button?.querySelector('[data-copy-label]');
        const value = row.querySelector('[data-copy-value]');
        const error = row.querySelector('[data-copy-error]');
        const status = row.querySelector('[data-copy-announcement]');
        if (!button || !label || !value || !error || !status)
            continue;
        const copyValue = value.dataset.copyValue;
        const copiedAnnouncement = status.dataset.copyAnnouncement;
        if (copyValue === undefined || copiedAnnouncement === undefined)
            continue;
        let interaction;
        const action = createCopyAction(copyValue, (text) => navigator.clipboard?.writeText(text), (state) => {
            interaction?.abort();
            label.textContent = state === 'copied' ? COPY_FEEDBACK.copied : COPY_FEEDBACK.label;
            error.hidden = state !== 'failed';
            if (state === 'failed') {
                error.textContent = COPY_FEEDBACK.failure;
                selectText(value);
                interaction = new AbortController();
                const options = { capture: true, signal: interaction.signal };
                document.addEventListener('pointerdown', action.clear, options);
                document.addEventListener('keydown', action.clear, options);
            }
            announce(status, state === 'copied' ? copiedAnnouncement : state === 'failed' ? COPY_FEEDBACK.failure : '');
        });
        button.addEventListener('click', () => { void action.copy(); });
    }
}
const views = {
    sync: { load: () => import('./models/sync/view.js'), url: new URL('./models/sync/view.js', import.meta.url).href },
    reconciler: {
        load: () => import('./models/reconciler/view.js'),
        url: new URL('./models/reconciler/view.js', import.meta.url).href,
    },
};
const timeoutMs = 10_000;
let retrySequence = 0;
function retryImport(url, signal) {
    const source = new URL(url, location.href);
    source.searchParams.set('retry', String(++retrySequence));
    const script = document.createElement('script');
    script.type = 'module';
    script.src = source.href;
    return new Promise((resolve, reject) => {
        const callbacks = window.portfolioModelRetries ??= new Map();
        callbacks.set(source.href, resolve);
        const failed = () => reject(new Error('Model module did not register.'));
        script.addEventListener('error', failed, { signal });
        script.addEventListener('load', failed, { signal });
        signal.addEventListener('abort', () => {
            script.remove();
            callbacks.delete(source.href);
            if (callbacks.size === 0)
                delete window.portfolioModelRetries;
        }, { once: true });
        document.head.append(script);
    });
}
async function withTimeout(load) {
    const controller = new AbortController();
    let timer;
    try {
        const deadline = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Model module timed out.')), timeoutMs);
        });
        return await Promise.race([load(controller.signal), deadline]);
    }
    finally {
        clearTimeout(timer);
        controller.abort();
    }
}
function prepareFigure(figure, entry) {
    const failure = figure.querySelector('[data-model-load-failure]');
    const retry = failure?.querySelector('[data-model-retry]');
    if (!failure || !retry)
        return;
    const controls = [...figure.querySelectorAll('[data-model-control], .model-figure__controls [data-js-only]')]
        .filter((control) => !control.hidden);
    const load = async (retrying) => {
        if (figure.dataset.modelStatus === 'loading' || figure.dataset.modelStatus === 'ready')
            return;
        figure.dataset.modelStatus = 'loading';
        if (retrying)
            setControlDisabled(retry, `${figure.id}-loading`);
        try {
            const view = await withTimeout(retrying ? (signal) => retryImport(entry.url, signal) : entry.load);
            for (const control of controls)
                control.hidden = false;
            view.mount(figure, modelEnvironment(figure));
            figure.dataset.modelStatus = 'ready';
            const restoreFocus = document.activeElement === retry;
            failure.hidden = true;
            if (restoreFocus) {
                controls.find((control) => control.matches('[data-model-control]') && control.tabIndex >= 0
                    && !isControlDisabled(control))?.focus();
            }
        }
        catch {
            const restoreFocus = controls.some((control) => control.contains(document.activeElement));
            for (const control of controls)
                control.hidden = true;
            figure.dataset.modelStatus = 'failed';
            if (failure.parentElement === figure)
                figure.after(failure);
            failure.hidden = false;
            if (restoreFocus)
                retry.focus();
        }
        finally {
            if (retrying)
                setControlDisabled(retry, null);
        }
    };
    retry.addEventListener('click', () => { void load(true); });
    return () => { void load(false); };
}
export function setupModelLoader() {
    const pending = new Map();
    for (const figure of document.querySelectorAll('figure[data-model]')) {
        const id = figure.dataset.model;
        const entry = Object.hasOwn(views, id) ? views[id] : undefined;
        if (!entry)
            continue;
        const load = prepareFigure(figure, entry);
        if (load)
            pending.set(figure.closest('.model-panel') ?? figure, load);
    }
    if (pending.size === 0)
        return;
    const observer = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
            if (!isIntersecting)
                continue;
            observer.unobserve(target);
            pending.get(target)?.();
            pending.delete(target);
        }
    }, { rootMargin: '600px 0px' });
    for (const target of pending.keys())
        observer.observe(target);
}
export function setupScenes() {
    const root = document.documentElement;
    function play(scene) {
        if (root.hasAttribute('data-still'))
            return;
        scene.classList.remove('play');
        scene.getBoundingClientRect();
        scene.classList.add('play');
    }
    const observer = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
            if (!isIntersecting)
                continue;
            observer.unobserve(target);
            play(target);
        }
    }, { rootMargin: '0px 0px -38% 0px' });
    for (const scene of document.querySelectorAll('[data-scene]')) {
        observer.observe(scene);
        scene.addEventListener('pointerenter', (event) => {
            if (event.pointerType === 'mouse')
                play(scene);
        });
        scene.addEventListener('click', () => play(scene));
    }
}
function foldCode() {
    if (!matchMedia('(width < 1024px)').matches)
        return;
    for (const code of document.querySelectorAll('[data-code]'))
        code.open = false;
}
async function openCity(hour) {
    const off = () => { document.documentElement.dataset.city = 'off'; };
    if (!document.querySelector('[data-city]') || !('WebGL2RenderingContext' in window))
        return off();
    try {
        if (!document.hidden)
            await new Promise((resolve) => { requestAnimationFrame(() => { setTimeout(resolve); }); });
        const [{ startCity }] = await Promise.all([import('./city/stage.js'), document.fonts.load('600 100px Jost')]);
        if (!await startCity(hour))
            off();
    }
    catch {
        off();
    }
}
foldCode();
setupNavigation();
setupRecord();
setupCopyButtons();
setupScenes();
setupModelLoader();
void openCity(setupHour());
