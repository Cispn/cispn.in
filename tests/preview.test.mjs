import test from 'node:test';
import assert from 'node:assert/strict';
import model from '../src/previewData.json' with { type: 'json' };

test('the preview includes complete R6 and R15 geometry', () => {
  const sides = ['Left', 'Right'];
  const r6 = ['Head', 'Torso', ...sides.flatMap((side) => [side + ' Arm', side + ' Leg'])];
  const r15 = [
    'Head',
    'UpperTorso',
    'LowerTorso',
    ...sides.flatMap((side) =>
      ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((part) => side + part),
    ),
  ];
  for (const name of new Set([...r6, ...r15])) {
    const [count, encoded] = model[name];
    const data = Buffer.from(encoded, 'base64');
    const firstIndex = count * 10;
    assert.ok(data.length > firstIndex && count > 0, name);
    assert.equal((data.length - firstIndex) % 6, 0, name);
    for (let i = 0; i < firstIndex; i += 10) {
      assert.ok(data[i + 9] < 4, name);
      const normal = Math.hypot(data.readInt8(i + 6), data.readInt8(i + 7), data.readInt8(i + 8));
      assert.ok(Math.abs(normal - 127) < 1, name);
    }
    for (let i = firstIndex; i < data.length; i += 2) {
      assert.ok(data.readUInt16LE(i) < count, name);
    }
  }
});
