import assert from 'node:assert/strict';
import test from 'node:test';
import { lua, parse, sample, slice } from '../src/motion.ts';

const take = `return {
  ["Take"] = {
    {Time = 0, Data = {
      ["Right Arm"] = CFrame.new(1, 0, 0) * CFrame.Angles(math.rad(0), math.rad(0), math.rad(90)),
    }},
    {Time = 2, Data = {
      ["Right Arm"] = CFrame.new(3, 0, 0, 1,0,0,0,1,0,0,0,1),
    }},
  }
}`;

test('angle and matrix transforms survive Lua export', () => {
  const clip = parse(take, 'Take');
  const { keys } = parse(lua(clip), 'Take');
  assert.deepEqual(keys, clip.keys);
  assert.deepEqual(keys[0].p['Right Arm'], [1, 0, 0, 0, 0, 90]);
});

test('split retains the interpolated pose and rebases the right clip', () => {
  const { keys } = parse(take, 'Take');
  const left = slice(keys, 0, 1);
  const right = slice(keys, 1, 2);
  assert.deepEqual(left.at(-1).p, right[0].p);
  assert.deepEqual(right.map(k => k.t), [0, 1]);
  const arm = sample(keys, 1)['Right Arm'];
  assert.equal(arm[0], 2);
  assert.ok(Math.abs(arm[5] - 45) < 1e-6);
});

test('rejects unsupported expressions and invalid JSON transforms', () => {
  assert.throws(() => parse(take.replace('CFrame.new', 'unknown'), 'bad'));
  assert.throws(() => parse('[{"Time":0,"Data":{"Head":[1,2]}}]', 'bad'));
});
