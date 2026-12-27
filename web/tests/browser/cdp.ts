// Shared by browser tests and the Hall exporter. Keep types erasable so Node 24
// can load this file directly before the site and its tests have been compiled.

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Json = Record<string, unknown>;
type Listener = (params: Json, sessionId?: string) => void;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Browser {
  private nextId = 1;
  private pending = new Map<number, { resolve: (value: Json) => void; reject: (error: Error) => void }>();
  private listeners = new Map<string, Set<Listener>>();

  private socket: WebSocket;
  private process: ChildProcess;
  private profile: string;

  private constructor(socket: WebSocket, process: ChildProcess, profile: string) {
    this.socket = socket;
    this.process = process;
    this.profile = profile;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: Json; error?: { message: string }; method?: string; params?: Json; sessionId?: string };
      if (message.id !== undefined) {
        const waiter = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) waiter?.reject(new Error(message.error.message));
        else waiter?.resolve(message.result ?? {});
      } else if (message.method) {
        for (const listener of this.listeners.get(message.method) ?? []) listener(message.params ?? {}, message.sessionId);
      }
    });
  }

  static async launch({ gpu = false } = {}): Promise<Browser> {
    const profile = await mkdtemp(join(tmpdir(), 'adipatel-browser-'));
    const chrome = process.env.CHROME || 'google-chrome';
    const child = spawn(chrome, [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
      '--no-default-browser-check', ...(gpu ? [] : ['--disable-gpu']),
      ...(process.env.SITE_DISABLE_GPU === '1' ? ['--disable-webgl'] : []),
      // Headless Linux otherwise reports no pointing device, skipping desktop hover styles.
      '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
      '--hide-scrollbars', '--mute-audio', 'about:blank',
    ], { stdio: 'ignore' });
    let endpoint = '';
    for (let attempt = 0; attempt < 200 && !endpoint; attempt++) {
      try {
        const [port, path] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
        if (port && path) endpoint = `ws://127.0.0.1:${port}${path}`;
      } catch {
        await sleep(50);
      }
    }
    if (!endpoint) throw new Error(`${chrome} did not open a DevTools port.`);
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new Browser(socket, child, profile);
  }

  send(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  on(method: string, listener: Listener): () => void {
    const set = this.listeners.get(method) ?? new Set();
    set.add(listener);
    this.listeners.set(method, set);
    return () => set.delete(listener);
  }

  /** A page in a fresh browser context (separate storage and permissions). */
  async newPage(options: { width?: number; height?: number; javaScript?: boolean; reducedMotion?: boolean } = {}) {
    const { browserContextId } = await this.send('Target.createBrowserContext') as { browserContextId: string };
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId }) as { targetId: string };
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const page = new Page(this, sessionId, targetId, browserContextId);
    await page.init(options);
    return page;
  }

  async close() {
    try {
      await this.send('Browser.close');
    } catch {
      // The browser may already be closing.
    }
    this.socket.close();
    this.process.kill();
    await rm(this.profile, { recursive: true, force: true, maxRetries: 4 });
  }
}

const keys: Record<string, { code: string; keyCode: number; text?: string }> = {
  Tab: { code: 'Tab', keyCode: 9 },
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Escape: { code: 'Escape', keyCode: 27 },
  ' ': { code: 'Space', keyCode: 32, text: ' ' },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
};

export class Page {
  readonly requests: string[] = [];
  readonly errors: string[] = [];

  private browser: Browser;
  private session: string;
  private target: string;
  readonly context: string;

  constructor(browser: Browser, session: string, target: string, context: string) {
    this.browser = browser;
    this.session = session;
    this.target = target;
    this.context = context;
  }

  private send(method: string, params: Json = {}) {
    return this.browser.send(method, params, this.session);
  }

  async init({ width = 1280, height = 800, javaScript = true, reducedMotion = true }) {
    this.browser.on('Network.requestWillBeSent', (params, session) => {
      if (session === this.session) this.requests.push((params.request as { url: string }).url);
    });
    this.browser.on('Runtime.exceptionThrown', (params, session) => {
      if (session === this.session) this.errors.push(JSON.stringify(params.exceptionDetails));
    });
    await Promise.all([this.send('Page.enable'), this.send('Runtime.enable'), this.send('Network.enable')]);
    await this.setViewport(width, height);
    await this.setReducedMotion(reducedMotion);
    if (!javaScript) await this.send('Emulation.setScriptExecutionDisabled', { value: true });
  }

  setReducedMotion(reduced: boolean) {
    return this.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }],
    });
  }

  setViewport(width: number, height: number) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }

  async emulatePhone(width: number, height: number) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  }

  async swipe(x: number, y: number, endX: number) {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) {
      const point = { x: x + (endX - x) * i / 8, y };
      await this.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
    }
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async tap(x: number, y: number) {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  /** Let Chrome block matching URLs without pausing unrelated loads during teardown. */
  async block(...urls: string[]) {
    await this.send('Network.setBlockedURLs', { urls });
  }

  async unblock() {
    await this.block();
  }

  async goto(url: string) {
    const loaded = new Promise<void>((resolve) => {
      const off = this.browser.on('Page.loadEventFired', (_, session) => {
        if (session === this.session) {
          off();
          resolve();
        }
      });
    });
    await this.send('Page.navigate', { url });
    await loaded;
    await this.evaluate('document.fonts.ready.then(() => true)');
  }

  async evaluate<T = unknown>(expression: string): Promise<T> {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }) as {
      result: { value?: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result.value as T;
  }

  /** Polls an expression until it is truthy. */
  async waitFor(expression: string, timeout = 5000): Promise<void> {
    const deadline = Date.now() + timeout;
    let last: unknown;
    while (Date.now() < deadline) {
      last = await this.evaluate(expression);
      if (last) return;
      await sleep(50);
    }
    throw new Error(`Timed out waiting for: ${expression} (last value ${JSON.stringify(last)})`);
  }

  /** Capture the viewport, or a half-size crop for comparing composited scenes. */
  async capture(selector?: string) {
    const clip = await this.evaluate<Json>(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const selector = ${JSON.stringify(selector ?? '')};
      if (!selector) return resolve({ x: 0, y: 0, width: innerWidth, height: innerHeight, scale: 1 });
      const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
      resolve({ x: x + scrollX, y: y + scrollY, width, height, scale: 0.5 });
    })))`);
    const { data } = await this.send('Page.captureScreenshot', { clip }) as { data: string };
    return data;
  }

  /** Clicks the middle of the first element matching a selector, like a mouse would. */
  async click(selector: string) {
    const box = await this.evaluate<{ x: number; y: number } | null>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return null;
      // Centering an already visible control can change a scroll-driven scene.
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!element.contains(hit)) element.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    if (!box) throw new Error(`No element matches ${selector}`);
    await this.moveTo(box.x, box.y);
    await this.clickAt(box.x, box.y);
  }

  async moveTo(x: number, y: number) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  }

  /** Press at a previously observed location, without finding or centering the target again. */
  async clickAt(x: number, y: number) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async drag(selector: string, start: number, end: number) {
    const { left, width, y } = await this.evaluate<{ left: number; width: number; y: number }>(`(() => {
      const { left, width, top, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { left, width, y: top + height / 2 };
    })()`);
    const move = (type: string, x: number) =>
      this.send('Input.dispatchMouseEvent', { type, button: 'left', x: left + width * x, y, clickCount: 1 });
    await move('mousePressed', start);
    for (let i = 1; i <= 8; i++) await move('mouseMoved', start + (end - start) * i / 8);
    await move('mouseReleased', end);
  }

  async press(key: string, modifiers = 0) {
    const info = keys[key];
    if (!info) throw new Error(`Unknown key ${key}`);
    const base = { key, code: info.code, windowsVirtualKeyCode: info.keyCode, modifiers };
    await this.send('Input.dispatchKeyEvent', { type: info.text ? 'keyDown' : 'rawKeyDown', ...base, ...(info.text ? { text: info.text } : {}) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  async grantClipboard(origin: string, allowed: boolean) {
    if (allowed) {
      await this.browser.send('Browser.grantPermissions', {
        origin, browserContextId: this.context, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
      });
    } else {
      for (const name of ['clipboard-write', 'clipboard-read']) {
        await this.browser.send('Browser.setPermission', {
          origin, browserContextId: this.context, permission: { name }, setting: 'denied',
        });
      }
    }
  }

  async close() {
    await this.browser.send('Target.closeTarget', { targetId: this.target });
    await this.browser.send('Target.disposeBrowserContext', { browserContextId: this.context });
  }
}
