import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleClip, parse, lua, sample } from '../src/motion.ts';
import { segment, divide, trimEdge, renderSequence, layout, sourceTime } from '../src/sequence.ts';

test('a pair of splits can round-trip without duplicate boundary keys', () => {
  const [a, b] = divide(segment(sampleClip), 1);
  const [c, d] = divide(b, 1);
  const result = renderSequence([a, c, d], 'Wave');
  assert.deepEqual(result, sampleClip);
});
test('only the middle clip changes speed, and removing it closes the gap', () => {
  const [a, b] = divide(segment(sampleClip), 1);
  const [c, d] = divide(b, 1);
  const parts = [a, { ...c, speed: 2 }, d];
  assert.deepEqual(
    layout(parts).map((r) => r.end),
    [1, 1.5, 2.5],
  );
  const result = renderSequence(parts, 'Take');
  assert.deepEqual(sample(result.keys, 1.25), sample(sampleClip.keys, 1.5));
  const cut = renderSequence([a, d], 'Cut');
  assert.equal(cut.keys.at(-1).t, 2);
  assert.deepEqual(sample(cut.keys, 1), sample(sampleClip.keys, 2));
  assert.ok(cut.keys.every((k, i) => !i || k.t > cut.keys[i - 1].t));
  assert.equal(parse(lua(cut), 'Cut').keys.length, cut.keys.length);
});
test('splitting and extending a reversed clip uses source time', () => {
  const s = { ...segment(sampleClip), speed: 2, reverse: true };
  const [first, second] = divide(s, 0.5);
  assert.equal(first.low, 2);
  assert.equal(sourceTime(second, 0), 2);
  assert.deepEqual(trimEdge(first, false, 1), s);
  assert.deepEqual(trimEdge(second, true, -0.5), s);
  const keys = renderSequence([first, second], 'Reverse').keys;
  assert.equal(keys.at(-1).t, 1.5);
  assert.deepEqual(
    keys.map((k) => k.p),
    sampleClip.keys.map((k) => k.p).reverse(),
  );
});
