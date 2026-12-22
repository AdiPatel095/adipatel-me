const LATITUDE = 35.2271 * Math.PI / 180;
const LONGITUDE = -80.8431;
const DEGREE = Math.PI / 180;
const MINUTE = 60_000;
const GRID = 42 * DEGREE;
const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric',
    minute: 'numeric',
});
export function cityTime(date) {
    const parts = new Map(clock.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
    const read = (type) => parts.get(type) ?? 0;
    return { year: read('year'), month: read('month'), day: read('day'), minutes: read('hour') * 60 + read('minute') };
}
export function cityInstant({ year, month, day }, minutes) {
    const guess = Date.UTC(year, month - 1, day, 5, minutes);
    const shown = cityTime(new Date(guess));
    const drift = (Date.UTC(shown.year, shown.month - 1, shown.day, 0, shown.minutes)
        - Date.UTC(year, month - 1, day, 0, minutes)) / MINUTE;
    return new Date(guess - drift * MINUTE);
}
export function sunAt(date) {
    const days = date.getTime() / 86_400_000 - 10957.5;
    const anomaly = (357.529 + 0.98560028 * days) * DEGREE;
    const longitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * DEGREE;
    const tilt = 23.439 * DEGREE;
    const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
    const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
    const hourAngle = ((18.697374558 + 24.06570982441908 * days) % 24 * 15 + LONGITUDE) * DEGREE - ascension;
    const altitude = Math.asin(Math.sin(LATITUDE) * Math.sin(declination)
        + Math.cos(LATITUDE) * Math.cos(declination) * Math.cos(hourAngle));
    const azimuth = Math.atan2(-Math.sin(hourAngle), Math.tan(declination) * Math.cos(LATITUDE) - Math.sin(LATITUDE) * Math.cos(hourAngle));
    return { altitude, azimuth: (azimuth + 2 * Math.PI) % (2 * Math.PI) };
}
export function sunVector({ altitude, azimuth }) {
    const east = Math.sin(azimuth) * Math.cos(altitude);
    const north = Math.cos(azimuth) * Math.cos(altitude);
    return [
        east * Math.cos(GRID) + north * Math.sin(GRID), Math.sin(altitude), east * Math.sin(GRID) - north * Math.cos(GRID),
    ];
}
export function sunTimes(day) {
    const above = (minutes) => sunAt(cityInstant(day, minutes)).altitude > -0.833 * DEGREE;
    function change(low, high) {
        const start = above(low);
        while (high - low > 0.5) {
            const middle = (low + high) / 2;
            if (above(middle) === start)
                low = middle;
            else
                high = middle;
        }
        return Math.round(high);
    }
    return { sunrise: change(120, 770), sunset: change(770, 1410) };
}
export function printAt({ altitude, azimuth }) {
    const degrees = altitude / DEGREE;
    if (degrees > 8)
        return 'day';
    if (degrees < -6)
        return 'night';
    return azimuth < Math.PI ? 'dawn' : 'dusk';
}
export function windowShare(altitude) {
    return Math.min(1, Math.max(0, (altitude / DEGREE + 0.833) / -5.167));
}
export function clockText(minutes) {
    const hour = Math.floor(minutes / 60);
    return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
const LAST = 23 * 60 + 45;
export function setupHour() {
    const strip = document.querySelector('[data-hour]');
    const slider = strip?.querySelector('[data-hour-slider]');
    const now = strip?.querySelector('[data-hour-now]');
    const back = strip?.querySelector('[data-hour-back]');
    const listeners = new Set();
    let chosen = null;
    let state = read();
    function read() {
        const date = new Date();
        const today = cityTime(date);
        const minutes = chosen ?? today.minutes;
        const position = sunAt(chosen === null ? date : cityInstant(today, chosen));
        return {
            today, minutes, print: printAt(position), sun: sunVector(position), azimuth: position.azimuth,
            windows: windowShare(position.altitude),
        };
    }
    function show() {
        state = read();
        const { minutes, today, print } = state;
        document.documentElement.dataset.print = print;
        if (slider && now && back && strip) {
            const text = clockText(minutes);
            if (chosen === null)
                slider.value = String(Math.min(LAST, minutes));
            slider.setAttribute('aria-valuetext', `${text}, ${print}`);
            now.hidden = chosen !== null;
            back.hidden = chosen === null;
            now.querySelector('[data-hour-time]').textContent = text;
            back.querySelector('[data-hour-time]').textContent = text;
            back.setAttribute('aria-label', `${text}. Back to now, ${clockText(today.minutes)}`);
        }
        for (const listener of listeners)
            listener();
    }
    if (strip && slider && back) {
        const { sunrise, sunset } = sunTimes(state.today);
        strip.style.setProperty('--sunrise', String(sunrise / LAST));
        strip.style.setProperty('--sunset', String(sunset / LAST));
        slider.addEventListener('input', () => {
            chosen = Number(slider.value);
            show();
        });
        slider.addEventListener('keydown', (event) => {
            const jump = { PageUp: 60, PageDown: -60 }[event.key];
            if (!jump)
                return;
            event.preventDefault();
            chosen = Math.min(LAST, Math.max(0, Number(slider.value) + jump));
            slider.value = String(chosen);
            show();
        });
        back.addEventListener('click', () => {
            chosen = null;
            show();
            slider.focus({ preventScroll: true });
        });
        strip.hidden = false;
    }
    show();
    const minute = () => {
        window.setTimeout(() => {
            if (chosen === null)
                show();
            minute();
        }, MINUTE - Date.now() % MINUTE + 50);
    };
    minute();
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && chosen === null)
            show();
    });
    return {
        get print() { return state.print; },
        get sun() { return state.sun; },
        get azimuth() { return state.azimuth; },
        get windows() { return state.windows; },
        onChange(listener) { listeners.add(listener); },
    };
}
