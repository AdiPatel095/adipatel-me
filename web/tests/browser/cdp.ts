// A small Chrome DevTools Protocol client for the browser tests. It drives headless Chrome
// over Node's built-in WebSocket, so the tests need no packages.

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

  private constructor(private socket: WebSocket, private process: ChildProcess, private profile: string) {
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

  static async launch(): Promise<Browser> {
    const profile = await mkdtemp(join(tmpdir(), 'adipatel-browser-'));
    const chrome = process.env.CHROME || 'google-chrome';
    const child = spawn(chrome, [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
      '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--mute-audio', 'about:blank',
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
  private blocked: RegExp[] = [];

  constructor(private browser: Browser, private session: string, private target: string, readonly context: string) {}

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
    this.browser.on('Fetch.requestPaused', (params, session) => {
      if (session !== this.session) return;
      const request = { requestId: params.requestId as string };
      const url = (params.request as { url: string }).url;
      if (this.blocked.some((pattern) => pattern.test(url))) {
        void this.send('Fetch.failRequest', { ...request, errorReason: 'Failed' });
      } else {
        void this.send('Fetch.continueRequest', request);
      }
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

  /** Fails requests whose URL matches until `unblock()`. */
  async block(pattern: RegExp) {
    this.blocked.push(pattern);
    await this.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  }

  async unblock() {
    this.blocked = [];
    await this.send('Fetch.disable');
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

  /** Clicks the middle of the first element matching a selector, like a mouse would. */
  async click(selector: string) {
    const box = await this.evaluate<{ x: number; y: number } | null>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return null;
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    if (!box) throw new Error(`No element matches ${selector}`);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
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
