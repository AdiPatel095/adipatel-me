import { motionPreference } from '../kit.js';
import { readCity } from './geometry.js';
import { inksOf, skyOf } from './prints.js';
import { createRenderer } from './renderer.js';
const DEGREE = Math.PI / 180;
const FRAME = { left: -1040, width: 1300 };
const CROSSING = { x: 8, z: -4 };
const LOOP = { x: -40, z: 90 };
const LETTER_DEPTHS = [150, -210, 60, -110, 230, -290, 90, -170];
const [NEAREST, FARTHEST] = [Math.max(...LETTER_DEPTHS), Math.min(...LETTER_DEPTHS)];
const STREET = 27;
const LAND = 1750;
const TREETOPS = 16;
const SPARE = 96;
const PRINT_MS = 240;
const both = (t) => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const mix = (from, to, t) => from + (to - from) * t;
function createTurn() {
    let angle = 0;
    let speed = 0;
    let moves = [];
    let from = 0;
    let spent = 0;
    let held = false;
    return {
        get angle() { return angle; },
        get busy() { return moves.length > 0 || (!held && (Math.abs(angle) > 0.01 || Math.abs(speed) > 0.01)); },
        play(next) {
            moves = [...next];
            from = angle;
            spent = speed = 0;
            held = false;
        },
        hold(value) {
            moves = [];
            held = true;
            speed = 0;
            angle = value;
        },
        release() { held = false; moves = []; },
        set(value) { moves = []; held = value !== 0; angle = value; speed = 0; },
        step(ms) {
            const [move] = moves;
            if (move) {
                spent += ms;
                angle = mix(from, move.to, both(clamp(spent / move.ms)));
                if (spent < move.ms)
                    return;
                moves.shift();
                from = angle;
                spent = 0;
            }
            else if (!held) {
                const stiffness = 0.0062;
                const pull = -2 * stiffness * speed - stiffness * stiffness * angle;
                speed += pull * ms;
                angle += speed * ms;
                if (Math.abs(angle) < 0.01 && Math.abs(speed) < 0.001)
                    angle = speed = 0;
            }
        },
    };
}
function createFollower(ms) {
    let value = 0;
    return {
        get value() { return value; },
        step(target, elapsed) {
            value = Math.abs(target - value) < 0.0005 ? target : mix(target, value, Math.exp(-elapsed / ms));
            return value !== target;
        },
        jump(target) { value = target; },
    };
}
function placeLetters(name, frame) {
    const style = getComputedStyle(name);
    const size = parseFloat(style.fontSize);
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const descent = pen.measureText('l').fontBoundingBoxDescent;
    const scale = frame.width / FRAME.width;
    const places = [];
    const walker = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        for (let index = 0; index < text.length; index++) {
            if (!text[index].trim())
                continue;
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            const box = range.getBoundingClientRect();
            places.push({
                x: FRAME.left + (box.left - frame.left) / scale,
                y: (frame.bottom - box.bottom + descent) / scale,
                z: LETTER_DEPTHS[places.length] ?? 0,
                size: size / scale,
                veil: 0,
            });
        }
    }
    return places;
}
function createLine(track, line, gap, metresPerSecond) {
    const lengths = [0];
    track.slice(1).forEach(([x, z], index) => {
        lengths.push(lengths[index] + Math.hypot(x - track[index][0], z - track[index][1]));
    });
    const total = lengths[lengths.length - 1];
    return (seconds) => {
        const start = seconds * metresPerSecond % gap;
        const cars = [];
        for (let head = start; head < total; head += gap) {
            for (const along of line === 'blue' ? [head, head - 29] : [head]) {
                const index = lengths.findIndex((length) => length > along) - 1;
                if (along < 0 || index < 0)
                    continue;
                const t = (along - lengths[index]) / (lengths[index + 1] - lengths[index]);
                const z = mix(track[index][1], track[index + 1][1], t);
                if (z > -1700)
                    cars.push({ x: mix(track[index][0], track[index + 1][0], t), z, line });
            }
        }
        return cars;
    };
}
export async function startCity(hour) {
    const hero = document.querySelector('[data-city="hero"]');
    const model = await fetch(hero?.dataset.cityModel ?? '');
    if (!model.ok)
        return false;
    const canvas = document.createElement('canvas');
    canvas.className = 'city';
    canvas.setAttribute('aria-hidden', 'true');
    const city = readCity(await model.text());
    const renderer = await createRenderer(canvas, city);
    if (!renderer)
        return false;
    document.body.prepend(canvas);
    let { render } = renderer;
    let lost = false;
    const root = document.documentElement;
    const frameElement = hero?.querySelector('[data-city-frame]');
    const name = hero?.querySelector('[data-city-name]');
    const heroSection = hero?.closest('section');
    const copy = hero?.querySelector('[data-city-copy]');
    const pinned = matchMedia('(width >= 900px)');
    const cover = heroSection?.nextElementSibling;
    const plan = document.querySelector('[data-city="plan"]');
    const planScroll = plan?.closest('[data-city-scroll]');
    const crossing = document.querySelector('[data-city="crossing"]');
    const corner = crossing?.querySelector('[data-city-corner]');
    const turnButton = document.querySelector('[data-city-turn]');
    const pauseButton = document.querySelector('[data-city-pause]');
    const reduced = motionPreference();
    const turn = createTurn();
    const leaving = createFollower(110);
    const lean = createFollower(180);
    const lying = createFollower(110);
    let leanTarget = 0;
    let letters = [];
    let paused = false;
    let quietSince = performance.now();
    let ratio = 1;
    let quality = 1;
    let slow = 0;
    let seconds = 0;
    let busy = false;
    let inks = inksOf(hour.print);
    let sky = skyOf(hour.print);
    let shown = hour.print;
    let fade = null;
    const blue = [...city.blueLine].sort((a, b) => b.length - a.length)[0];
    const gold = [...city.goldLine].sort((a, b) => b.length - a.length)[0];
    const lines = [createLine(blue, 'blue', 1450, 12), createLine(gold, 'gold', 1700, 8)];
    const sunny = () => hour.azimuth > 138 * DEGREE && hour.azimuth < 318 * DEGREE ? 1 : -1;
    let requested = false;
    let last = 0;
    function request() {
        if (requested || document.hidden)
            return;
        requested = true;
        requestAnimationFrame(draw);
    }
    function measure() {
        ratio = Math.min(devicePixelRatio, 2.5) * quality;
        const [width, height] = [Math.round(innerWidth * ratio), Math.round((innerHeight + SPARE) * ratio)];
        canvas.style.height = `${innerHeight + SPARE}px`;
        if (canvas.width !== width)
            canvas.width = width;
        if (canvas.height !== height)
            canvas.height = height;
        if (name && frameElement)
            letters = placeLetters(name, frameElement.getBoundingClientRect());
        request();
    }
    const inWindow = ({ top, bottom, height }) => height > 0 && bottom > 0 && top < innerHeight + SPARE;
    function heroView(elapsed) {
        if (!hero || !frameElement || !heroSection)
            return null;
        const box = hero.getBoundingClientRect();
        if (!inWindow(box) || (cover && cover.getBoundingClientRect().top <= box.top))
            return null;
        const frame = frameElement.getBoundingClientRect();
        const still = reduced.matches;
        const track = heroSection.offsetHeight - innerHeight;
        const scrolled = clamp(-(heroSection.getBoundingClientRect().top - box.top + hero.offsetTop) / Math.max(track, innerHeight * 0.8));
        let moving = still ? false : leaving.step(scrolled, elapsed);
        if (still)
            leaving.jump(0);
        moving = (still ? false : lean.step(leanTarget, elapsed)) || moving;
        const idle = performance.now() - quietSince - 3000;
        const swaying = !still && !paused && idle > 0 && !turn.busy && leaving.value === 0;
        const sway = swaying ? Math.sin(idle / 20_000 * 2 * Math.PI) * 1.1 * Math.min(1, idle / 2000) : 0;
        const away = both(leaving.value);
        const side = sunny();
        const yaw = turn.angle + side * away * 36 + (1 - away) * (lean.value + sway);
        if (copy && pinned.matches)
            copy.style.translate = `0 ${still ? 0 : -Math.round(away ? scrolled * track : 0)}px`;
        const scale = frame.width / FRAME.width;
        const middle = box.left + box.width / 2;
        let tip = Math.min(Math.abs(turn.angle), 60) * 0.36;
        for (const words of tip && copy ? copy.children : []) {
            const { left, right, bottom } = words.getBoundingClientRect();
            for (const edge of [left, right]) {
                const horizon = (edge - middle) / scale * Math.tan(yaw * DEGREE) + LAND / Math.cos(yaw * DEGREE);
                tip = Math.min(tip, Math.asin(clamp(((frame.bottom - bottom) / scale - TREETOPS) / horizon)) / DEGREE);
            }
        }
        const pitch = tip + away * 23;
        const rise = Math.sin(away * 23 * DEGREE);
        const apart = clamp((Math.abs(yaw) - 3) / 22);
        const standing = letters.map((letter) => ({ ...letter, veil: apart * 0.42 * (NEAREST - letter.z) / (NEAREST - FARTHEST) }));
        return {
            moving, swaying,
            view: {
                left: box.left, top: box.top, width: box.width, height: box.height, letters: standing,
                camera: {
                    x: FRAME.left + (middle - frame.left) / scale, z: 0, yaw: yaw * DEGREE, pitch: pitch * DEGREE, scale,
                    left: middle - box.left, top: frame.bottom - box.top - rise * box.height * 0.56,
                },
            },
        };
    }
    function planView(elapsed) {
        if (!plan || !planScroll)
            return null;
        const box = plan.getBoundingClientRect();
        if (!inWindow(box))
            return null;
        const area = planScroll.getBoundingClientRect();
        const still = reduced.matches;
        const target = still ? 1 : clamp((innerHeight - area.top) / (innerHeight * 0.95));
        const moving = lying.step(target, elapsed);
        if (still)
            lying.jump(1);
        const down = smooth(lying.value);
        const travel = Math.max(1, area.height - innerHeight);
        const near = still ? 0 : smooth(clamp(-area.top / travel));
        const metres = Math.exp(mix(Math.log(2100), Math.log(520), near));
        return {
            moving, swaying: false,
            view: {
                left: box.left, top: box.top, width: box.width, height: box.height,
                camera: {
                    x: mix(LOOP.x, CROSSING.x, near), z: mix(LOOP.z, CROSSING.z, near),
                    yaw: sunny() * (1 - down) * 28 * DEGREE, pitch: mix(24, 90, down) * DEGREE,
                    scale: box.width / metres, left: box.width / 2, top: box.height / 2,
                },
            },
        };
    }
    function crossingView() {
        if (!crossing || !corner)
            return null;
        const box = crossing.getBoundingClientRect();
        if (!inWindow(box))
            return null;
        const gap = corner.getBoundingClientRect();
        return {
            left: box.left, top: box.top, width: box.width, height: box.height,
            camera: {
                ...CROSSING, yaw: 0, pitch: Math.PI / 2, scale: Math.max(gap.width, gap.height) / STREET,
                left: gap.left + gap.width / 2 - box.left, top: gap.top + gap.height / 2 - box.top,
            },
        };
    }
    function light(now) {
        if (hour.print !== shown) {
            fade = reduced.matches ? null : { start: now, inks, sky };
            shown = hour.print;
            if (!fade)
                [inks, sky] = [inksOf(shown), skyOf(shown)];
        }
        if (fade) {
            const t = clamp((now - fade.start) / PRINT_MS);
            const [target, goal] = [inksOf(shown), skyOf(shown)];
            const { inks: fromInks, sky: fromSky } = fade;
            inks = target.map((value, index) => mix(fromInks[index], value, t));
            sky = [mix(fromSky[0], goal[0], t), mix(fromSky[1], goal[1], t), mix(fromSky[2], goal[2], t)];
            if (t === 1)
                fade = null;
        }
        return {
            moving: fade !== null,
            light: { sun: hour.sun, windows: Math.round(city.windows.length * hour.windows), sky, inks },
        };
    }
    function draw(now) {
        requested = false;
        if (lost)
            return;
        if (!busy && now - last < 30 && now - quietSince > 400) {
            request();
            return;
        }
        const since = last && now - last;
        const elapsed = Math.min(50, since || 16);
        last = now;
        if (busy)
            slow = since > 40 ? slow + since : Math.max(0, slow - 50);
        if (slow > 700) {
            slow = 0;
            quality -= 0.25;
            if (quality < 0.5)
                return rest();
            measure();
        }
        turn.step(elapsed);
        const parts = [heroView(elapsed), planView(elapsed)].filter((part) => part !== null);
        const views = parts.map(({ view }) => view);
        const corners = crossingView();
        if (corners)
            views.push(corners);
        busy = false;
        if (!views.length)
            return;
        const held = pinned.matches && views.some(({ top }) => Math.abs(top - (heroSection?.offsetTop ?? 0)) < 1);
        const above = held ? scrollY : Math.min(scrollY, document.body.offsetHeight - innerHeight - SPARE);
        canvas.style.position = held ? 'fixed' : 'absolute';
        canvas.style.translate = held ? '' : `0 ${above}px`;
        for (const view of views)
            view.top += scrollY - above;
        const trains = !reduced.matches && !paused;
        if (trains)
            seconds += elapsed / 1000;
        const current = light(now);
        const flat = views.length === 1 && views[0].letters !== undefined && views[0].camera.pitch < 0.01;
        const fleet = reduced.matches || flat ? [] : lines.flatMap((line) => line(seconds));
        render(views, current.light, fleet, ratio);
        root.dataset.city = 'on';
        busy = turn.busy || current.moving || parts.some(({ moving }) => moving);
        if (busy || parts.some(({ swaying }) => swaying) || (trains && !flat))
            request();
    }
    function rest() {
        lost = true;
        root.dataset.city = 'lost';
        if (copy)
            copy.style.translate = '';
        if (turnButton)
            turnButton.hidden = true;
        if (pauseButton)
            pauseButton.hidden = true;
    }
    function touched() {
        quietSince = performance.now();
        request();
    }
    if (hero) {
        let grab = null;
        hero.addEventListener('pointerdown', (event) => {
            const target = event.target;
            if (event.button || target.closest('a, button, input, [data-city-copy]'))
                return;
            grab = { x: event.clientX, from: turn.angle };
            hero.setPointerCapture(event.pointerId);
            hero.toggleAttribute('data-grabbed', true);
            touched();
        });
        hero.addEventListener('pointermove', (event) => {
            if (grab) {
                const free = grab.from + (event.clientX - grab.x) * 0.12;
                const over = Math.max(0, Math.abs(free) - 40);
                turn.hold(Math.sign(free) * (Math.min(40, Math.abs(free)) + 20 * (1 - Math.exp(-over / 20))));
                touched();
            }
            else if (event.pointerType === 'mouse' && !reduced.matches) {
                const box = hero.getBoundingClientRect();
                leanTarget = ((event.clientX - box.left) / box.width - 0.5) * 5;
                touched();
            }
        });
        const drop = () => {
            if (!grab)
                return;
            grab = null;
            hero.removeAttribute('data-grabbed');
            if (reduced.matches)
                turn.set(0);
            else
                turn.release();
            touched();
        };
        hero.addEventListener('pointerup', drop);
        hero.addEventListener('pointercancel', drop);
        hero.addEventListener('pointerleave', () => {
            leanTarget = 0;
            request();
        });
    }
    turnButton?.addEventListener('click', () => {
        if (reduced.matches) {
            const turned = turn.angle === 0;
            turn.set(turned ? sunny() * 34 : 0);
            turnButton.setAttribute('aria-pressed', String(turned));
        }
        else {
            turn.play([{ to: sunny() * 34, ms: 900 }, { to: sunny() * 34, ms: 500 }, { to: 0, ms: 1100 }]);
        }
        touched();
    });
    pauseButton?.addEventListener('click', () => {
        paused = !paused;
        pauseButton.setAttribute('aria-label', (paused ? pauseButton.dataset.play : pauseButton.dataset.pause) ?? '');
        pauseButton.toggleAttribute('data-paused', paused);
        root.toggleAttribute('data-still', paused);
        if (paused)
            turn.release();
        touched();
    });
    function preference() {
        if (turnButton) {
            if (reduced.matches)
                turnButton.setAttribute('aria-pressed', 'false');
            else
                turnButton.removeAttribute('aria-pressed');
            turnButton.hidden = false;
        }
        if (pauseButton)
            pauseButton.hidden = reduced.matches;
        turn.set(0);
        leanTarget = 0;
        request();
    }
    reduced.addEventListener('change', preference);
    preference();
    hour.onChange(request);
    addEventListener('scroll', touched, { passive: true });
    addEventListener('resize', measure);
    document.addEventListener('visibilitychange', () => {
        last = 0;
        request();
    });
    canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        rest();
    });
    canvas.addEventListener('webglcontextrestored', async () => {
        const again = await createRenderer(canvas, city).catch(() => null);
        if (!again)
            return;
        ({ render } = again);
        lost = false;
        preference();
    });
    new ResizeObserver(measure).observe(document.body);
    measure();
    if (hero && !reduced.matches && scrollY < 40 && !location.hash && performance.now() < 4000) {
        turn.play([{ to: 0, ms: 350 }, { to: sunny() * 16, ms: 900 }, { to: 0, ms: 1500 }]);
    }
    request();
    return true;
}
