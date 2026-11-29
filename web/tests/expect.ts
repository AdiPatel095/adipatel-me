// A small `expect` with the matchers the ported unit tests use, on top of node:assert.
import assert from 'node:assert/strict';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Deep equality that, like the original test runner, treats undefined properties as absent. */
export function equals(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => equals(item, b[index]));
  }
  if (!isObject(a) || !isObject(b)) return false;
  const keys = (value: Record<string, unknown>) => Object.keys(value).filter((key) => value[key] !== undefined).sort();
  const left = keys(a);
  const right = keys(b);
  return left.length === right.length && left.every((key, index) => key === right[index] && equals(a[key], b[key]));
}

function matches(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length && expected.every((item, index) => matches(actual[index], item));
  }
  if (isObject(expected)) {
    return isObject(actual) && Object.keys(expected).every((key) => matches(actual[key], expected[key]));
  }
  return equals(actual, expected);
}

const show = (value: unknown) => JSON.stringify(value, (_, item) => (item === undefined ? '(undefined)' : item));

export function expect(actual: unknown, label = '') {
  const fail = (message: string) => assert.fail(`${label ? `${label}: ` : ''}${message}`);
  return {
    toBe(expected: unknown) {
      if (!Object.is(actual, expected)) fail(`expected ${show(actual)} to be ${show(expected)}`);
    },
    toEqual(expected: unknown) {
      if (!equals(actual, expected)) fail(`expected ${show(actual)} to equal ${show(expected)}`);
    },
    toMatchObject(expected: unknown) {
      if (!matches(actual, expected)) fail(`expected ${show(actual)} to match ${show(expected)}`);
    },
    toHaveLength(length: number) {
      const size = (actual as { length?: number } | null)?.length;
      if (size !== length) fail(`expected length ${size} to be ${length}`);
    },
    toBeNull() {
      if (actual !== null) fail(`expected ${show(actual)} to be null`);
    },
    toBeUndefined() {
      if (actual !== undefined) fail(`expected ${show(actual)} to be undefined`);
    },
    toBeGreaterThan(value: number) {
      if (!((actual as number) > value)) fail(`expected ${show(actual)} > ${value}`);
    },
    toBeLessThanOrEqual(value: number) {
      if (!((actual as number) <= value)) fail(`expected ${show(actual)} <= ${value}`);
    },
    toBeCloseTo(value: number, digits = 2) {
      if (!(Math.abs((actual as number) - value) < 10 ** -digits / 2)) fail(`expected ${show(actual)} to be close to ${value}`);
    },
  };
}
