import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { writeSkm } from '../tools/lib/skm.mjs';

globalThis.document = { baseURI: 'https://example.org/wardrobe/' };
const { Character } = await import('../src/character.js');
const triangle = writeSkm({
  positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
  indices: Uint32Array.of(0, 1, 2),
});
const item = (id) => ({ id, mesh: `${id}.skm` });
function setup() {
  const viewer = {
    scene: new Scene(), animatedMaterials: new Set(), setGlow() {},
    draws: 0, invalidate() { this.draws++; },
  };
  globalThis.fetch = async (url) => new Response(url.endsWith('poses.bin') ? new Float32Array(32) : triangle);
  return new Character(viewer, { slots: 1, poses: { url: 'poses.bin' } });
}

test('整套重置只为批量脱下刷新一次，并取消空槽的在途请求', async () => {
  const c = setup();
  await c.setOutfit({ neck: item('neck'), wing: item('wing'), feet: item('feet') });
  const pending = c.wear('hat', item('hat'));
  c.viewer.draws = 0;
  assert.ok(await c.setOutfit({}));
  assert.equal(await pending, false);
  assert.deepEqual(c.worn, {});
  assert.equal(c.viewer.draws, 1);
  await c.setOutfit({});
  assert.equal(c.viewer.draws, 1);
});
