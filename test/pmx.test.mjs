import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

globalThis.document = {
  baseURI: 'https://example.org/wardrobe/', body: { append() {} },
  createElement: () => ({ click() {}, remove() {} }),
};
const { exportPMX } = await import('../src/export/pmx.js');

async function model(t, counts) {
  const bones = ['M_hip', 'M_head'].map((name) => ({ name, parent: -1, ibm: new Matrix4().elements }));
  t.mock.method(globalThis, 'fetch', async () => Response.json({ bones }));
  let blob;
  t.mock.method(URL, 'createObjectURL', (data) => { blob = data; return 'blob:test'; });
  t.mock.method(globalThis, 'setTimeout', () => {});
  const meshes = counts.map((count) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setIndex([0, 1, count - 1]);
    const material = { uniforms: {
      uTex: { value: null }, uTint: { value: new Vector3(1, 1, 1) }, uOpacity: { value: 1 },
    } };
    return { geometry, material, position: new Vector3() };
  });
  await exportPMX({ meshes, animInfo: { rig: 'rig.json' } });
  // ZIP 首项是未压缩的 model.pmx。
  const zip = Buffer.from(await blob.arrayBuffer());
  const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
  const data = zip.subarray(start, start + zip.readUInt32LE(18));
  assert.equal(data.toString('ascii', 0, 4), 'PMX ');
  let p = 17;
  for (let i = 0; i < 4; i++) p += 4 + data.readUInt32LE(p);
  const vertices = data.readUInt32LE(p);
  return { data, vertices, first: p + 4 };
}

for (const [total, width] of [[65536, 2], [65537, 4]]) {
  test(`PMX 按整套 ${total} 个顶点选择面索引宽度，保留第二件的偏移`, async (t) => {
    const { data, vertices, first } = await model(t, [total - 3, 3]);
    assert.equal(vertices, total);
    assert.equal(data[11], width);
    const faces = first + vertices * (53 + 4 * data[14]); // BDEF4
    assert.equal(data.readUInt32LE(faces), 6);
    const indices = Array.from({ length: 6 }, (_, i) => data.readUIntLE(faces + 4 + i * width, width));
    assert.deepEqual(indices, [0, 1, total - 4, total - 3, total - 2, total - 1]);
  });
}
