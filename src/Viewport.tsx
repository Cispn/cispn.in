import { useLayoutEffect, useRef, useState } from 'react';
import {
  Group,
  Mesh,
  MeshStandardMaterial,
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  GridHelper,
  Fog,
  LatheGeometry,
  Vector2,
  CanvasTexture,
  SRGBColorSpace,
  BufferGeometry,
  Vector3,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { zero, type Pose } from './motion';

function rig(r15: boolean) {
  const root = new Group();
  root.position.y = 3;
  const parts = new Map<string, Group>();
  parts.set('HumanoidRootPart', root);
  const boxes: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  function part(
    parent: Group,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    offset: number,
  ) {
    const pivot = new Group();
    pivot.position.set(x, y, 0);
    parent.add(pivot);
    const joint = new Group();
    pivot.add(joint);
    parts.set(name, joint);
    const head = name === 'Head';
    const geometry = head
      ? new LatheGeometry(
          [
            [0, -0.55],
            [0.37, -0.55],
            [0.47, -0.53],
            [0.54, -0.47],
            [0.59, -0.36],
            [0.59, 0.32],
            [0.57, 0.4],
            [0.52, 0.48],
            [0.45, 0.53],
            [0.35, 0.55],
            [0, 0.55],
          ].map(([r, y]) => new Vector2(r, y)),
          64,
        )
      : new RoundedBoxGeometry(
          w - 0.018,
          h - 0.018,
          d - (name.includes('Arm') ? 0.032 : 0.018),
          2,
          0.034,
        );
    const color = name.includes('Torso') ? 0x83828b : /Leg|Foot/.test(name) ? 0x575762 : 0xc6c6ce;
    const mat = new MeshStandardMaterial({ color, roughness: 0.59 });
    if (head) {
      // Use the actual profile height so the cylindrical face stays undistorted.
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < position.count; i++) uv.setY(i, position.getY(i) / 1.1 + 0.5);

      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1024, 512);
      ctx.fillStyle = '#080809';
      for (const x of [478, 546]) {
        ctx.beginPath();
        ctx.ellipse(x, 183, 10, 33, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(449, 309);
      ctx.quadraticCurveTo(512, 460, 575, 309);
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.stroke();
      mat.map = new CanvasTexture(c);
      mat.map.colorSpace = SRGBColorSpace;
    }
    const box = new Mesh(geometry, mat);
    box.position.y = offset;
    box.name = name;
    boxes.push(box);
    joint.add(box);
    return joint;
  }
  const lower = part(
    root,
    r15 ? 'LowerTorso' : 'Torso',
    0,
    0,
    2,
    r15 ? 0.65 : 2,
    1,
    r15 ? -0.675 : 0,
  );
  const chest = r15 ? part(lower, 'UpperTorso', 0, -0.35, 2, 1.35, 1, 0.675) : lower;
  const top = r15 ? 1.35 : 1;
  part(chest, 'Head', 0, top, 1.25, 1.18, 1.17, 0.55);
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    for (const arm of [true, false]) {
      const limb = arm ? 'Arm' : 'Leg';
      const y = arm ? top - 0.45 : -1;
      const upper = part(
        arm ? chest : lower,
        side + (r15 ? 'Upper' : ' ') + limb,
        s * (arm ? 1.5 : 0.5),
        y,
        1,
        r15 ? 0.9 : 2,
        1,
        (arm ? 0.45 : 0) - (r15 ? 0.45 : 1),
      );
      if (r15) {
        const mid = part(
          upper,
          side + 'Lower' + limb,
          0,
          arm ? -0.45 : -0.9,
          0.94,
          0.78,
          0.94,
          -0.39,
        );
        part(mid, side + (arm ? 'Hand' : 'Foot'), 0, -0.78, 0.94, 0.32, arm ? 0.94 : 1.12, -0.16);
      }
    }
  }
  return { root, parts, boxes };
}
type Props = { pose: Pose; r15: boolean; follow: boolean };
export default function Viewport({ pose, r15, follow }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(p: Pose, follow: boolean) => void>(() => {});
  const cameraView = useRef<(v: string) => void>(() => {});
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    const el = canvas.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: el, alpha: true, antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new Scene(),
      cam = new PerspectiveCamera(36, 1, 0.05, 300);
    const controls = new OrbitControls(cam, el);
    controls.minDistance = 2;
    controls.maxDistance = 70;
    const { root, boxes, parts } = rig(r15);
    scene.fog = new Fog(0x151517, 13, 30);
    const grid = new GridHelper(80, 64, 0x48484e, 0x3a3a40);
    grid.material.transparent = true;
    grid.material.opacity = 0.58;
    const shadow = document.createElement('canvas');
    shadow.width = shadow.height = 128;
    const ctx = shadow.getContext('2d')!,
      g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#000a');
    g.addColorStop(1, '#0000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new CanvasTexture(shadow);
    const ring = new Mesh(
      new PlaneGeometry(5, 3),
      new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    const light = new DirectionalLight(0xfffaff, 2.3);
    light.position.set(4, 9, -3);
    scene.add(root, grid, ring, new HemisphereLight(0xffffff, 0x95959c, 1.55), light);
    const draw = () => renderer.render(scene, cam);
    controls.addEventListener('change', draw);
    const last = new Vector3();
    cameraView.current = (v) => {
      controls.target.set(0, 2.35, 0).add(last);
      cam.position
        .copy(controls.target)
        .add(
          v === 'Front'
            ? new Vector3(0, 0, -12)
            : v === 'Side'
              ? new Vector3(-12, 0, 0)
              : new Vector3(5, 2.65, -12.7),
        );
      controls.update();
    };
    cameraView.current('Reset');
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (w && h) {
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
        draw();
      }
    });
    observer.observe(el);

    update.current = (p, track) => {
      for (const [name, g] of parts) {
        const a = p[name] ?? zero;
        g.position.set(a[0], a[1] + (g === root ? 3 : 0), a[2]);
        g.rotation.set((a[3] * Math.PI) / 180, (a[4] * Math.PI) / 180, (a[5] * Math.PI) / 180);
      }
      const pos = (parts.get(r15 ? 'LowerTorso' : 'Torso') ?? root).getWorldPosition(new Vector3());
      pos.y = 0;
      ring.position.x = pos.x;
      ring.position.z = pos.z;
      if (track) {
        const shift = pos.clone().sub(last);
        controls.target.add(shift);
        cam.position.add(shift);
        controls.update();
      }
      if (track) last.copy(pos);
      draw();
    };
    return () => {
      observer.disconnect();
      controls.dispose();
      tex.dispose();
      for (const b of boxes) b.material.map?.dispose();
      for (const b of [...boxes, grid, ring]) {
        b.geometry.dispose();
        b.material.dispose();
      }
      renderer.dispose();
    };
  }, [r15]);
  useLayoutEffect(() => update.current(pose, follow), [pose, follow, r15]);
  return (
    <div className="kv">
      <canvas ref={canvas} />
      <div className="kviews">
        {['Front', 'Side', 'Reset'].map((v) => (
          <button key={v} onClick={() => cameraView.current(v)}>
            {v}
          </button>
        ))}
      </div>
      {failed && <small>Enable WebGL to see the preview</small>}
    </div>
  );
}
