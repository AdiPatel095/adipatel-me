// The few Node built-ins the unit tests use. Declared here so the only dev dependency stays `typescript`.
declare module 'node:test' {
  type Body = () => void | Promise<void>;
  export function describe(name: string, body: () => void): void;
  export function it(name: string, body: Body): void;
  export function test(name: string, body: Body): void;
  export function before(body: Body): void;
  export function after(body: Body): void;
  interface MockFunction<F extends (...args: never[]) => unknown> {
    (...args: Parameters<F>): ReturnType<F>;
    mock: {
      calls: { arguments: Parameters<F> }[];
      mockImplementationOnce(implementation: F): void;
    };
  }
  export const mock: {
    fn<F extends (...args: never[]) => unknown>(implementation?: F): MockFunction<F>;
    timers: {
      enable(options: { apis: string[] }): void;
      tick(milliseconds: number): void;
      reset(): void;
    };
  };
}

declare module 'node:assert/strict' {
  function assert(value: unknown, message?: string): asserts value;
  namespace assert {
    function equal(actual: unknown, expected: unknown, message?: string): void;
    function deepEqual(actual: unknown, expected: unknown, message?: string): void;
    function ok(value: unknown, message?: string): asserts value;
    function fail(message?: string): never;
  }
  export default assert;
}

declare module 'node:child_process' {
  export interface ChildProcess {
    kill(signal?: string): boolean;
  }
  export function spawn(command: string, args: string[], options?: { stdio?: 'ignore' | 'inherit' }): ChildProcess;
}

declare module 'node:fs/promises' {
  export function mkdtemp(prefix: string): Promise<string>;
  export function readFile(path: string, encoding: 'utf8'): Promise<string>;
  export function rm(path: string, options?: { recursive?: boolean; force?: boolean; maxRetries?: number }): Promise<void>;
}

declare module 'node:os' {
  export function tmpdir(): string;
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
}

declare const process: { env: Record<string, string | undefined> };
