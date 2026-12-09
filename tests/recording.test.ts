import { describe, it, expect } from 'vitest';
import { RecordingClock } from '../src/lib/utils/recording-clock';
import { byteRange } from '../src/lib/utils/http-range';

describe('recording clock', () => {
  it('uses elapsed active time instead of counting timer callbacks, excluding background and manual pauses', () => {
    let now = 1000;
    const clock = new RecordingClock(() => now);
    clock.resume();
    now = 4100;
    expect(clock.elapsed()).toBe(3100);
    clock.pause();
    now = 604100;
    expect(clock.elapsed()).toBe(3100);
    clock.resume();
    now += 2400;
    clock.pause();
    expect(clock.elapsed()).toBe(5500);
    clock.pause();
    expect(clock.elapsed()).toBe(5500);
    clock.reset();
    expect(clock.elapsed()).toBe(0);
  });
});
describe('audio byte ranges', () => {
  it.each([
    ['bytes=0-99', { start: 0, end: 99 }],
    ['bytes=900-', { start: 900, end: 999 }],
    ['bytes=-100', { start: 900, end: 999 }],
    ['bytes=900-9999', { start: 900, end: 999 }],
    ['bytes=-9999', { start: 0, end: 999 }],
    [null, null],
    ['items=0-99', null],
  ] as const)('handles %s', (header, expected) =>
    expect(byteRange(header, 1000)).toEqual(expected),
  );
  it.each([
    'bytes=',
    'bytes=-',
    'bytes=1000-',
    'bytes=100-50',
    'bytes=-0',
    'bytes=0-1,5-8',
    'bytes=1e3-2000',
    'bytes=99999999999999999999999-',
  ])('rejects invalid/unsatisfiable ranges %s', (header) => {
    expect(byteRange(header, 1000)).toBe('invalid');
  });
});
