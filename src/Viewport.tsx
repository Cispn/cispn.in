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
  Raycaster,
  Vector2,
  Vector3,
  MeshBasicMaterial,
  RingGeometry,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { zero, type Pose } from './motion';

function rig(r15: boolean) {
  const root = new Group();
  root.position.y = 3;
  const parts = new Map<string, Group>();
  parts.set('HumanoidRootPart', root);
  const boxes: Mesh<RoundedBoxGeometry, MeshStandardMaterial>[] = [];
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
    const box = new Mesh(
      new RoundedBoxGeometry(w - 0.035, h - 0.035, d - 0.035, 3, name === 'Head' ? 0.2 : 0.073),
      new MeshStandardMaterial({ roughness: 0.67 }),
    );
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
  part(chest, 'Head', 0, top, 1.25, 1.18, 1.17, 0.59);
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
type Props = { pose: Pose; joint: string; select: (j: string) => void; r15: boolean };
export default function Viewport({ pose, joint, select, r15 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(p: Pose, j: string) => void>(() => {});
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
    const grid = new GridHelper(80, 80, 0x63707e, 0x393d46);
    grid.material.transparent = true;
    grid.material.opacity = 0.58;
    const ring = new Mesh(
      new RingGeometry(2.5, 2.52, 100),
      new MeshBasicMaterial({ color: 0xa9a0ff, transparent: true, opacity: 0.48 }),
    );
    ring.rotation.x = -Math.PI / 2;
    const light = new DirectionalLight(0xfffaff, 2.3);
    light.position.set(4, 8, -6);
    scene.add(root, grid, ring, new HemisphereLight(0xf2f6ff, 0x73768e, 1.65), light);
    const draw = () => renderer.render(scene, cam);
    controls.addEventListener('change', draw);
    cameraView.current = (v) => {
      controls.target.set(0, 2.6, 0);
      cam.position
        .copy(controls.target)
        .add(
          v === 'Front'
            ? new Vector3(0, 0, -12)
            : v === 'Side'
              ? new Vector3(-12, 0, 0)
              : new Vector3(-4, 2, -11),
        );
      controls.update();
    };
    cameraView.current('Orbit');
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
    let start = new Vector2();
    el.onpointerdown = (e) => {
      start = new Vector2(e.clientX, e.clientY);
    };
    el.onclick = (e) => {
      if (start.distanceTo(new Vector2(e.clientX, e.clientY)) > 4) return;
      const ray = new Raycaster();
      ray.setFromCamera(
        new Vector2((e.offsetX / el.clientWidth) * 2 - 1, 1 - (e.offsetY / el.clientHeight) * 2),
        cam,
      );
      const hit = ray.intersectObjects(boxes)[0];
      if (hit) select(hit.object.name);
    };
    update.current = (p, j) => {
      for (const [name, g] of parts) {
        const a = p[name] ?? zero;
        g.position.set(a[0], a[1] + (g === root ? 3 : 0), a[2]);
        g.rotation.set((a[3] * Math.PI) / 180, (a[4] * Math.PI) / 180, (a[5] * Math.PI) / 180);
      }
      for (const b of boxes)
        b.material.color.set(
          b.name === j
            ? 0xa395ff
            : b.name.includes('Leg') || b.name.includes('Foot')
              ? 0x8891ab
              : 0xdce2f1,
        );
      draw();
    };
    return () => {
      observer.disconnect();
      controls.dispose();
      el.onclick = el.onpointerdown = null;
      for (const b of [...boxes, grid, ring]) {
        b.geometry.dispose();
        b.material.dispose();
      }
      renderer.dispose();
    };
  }, [r15, select]);
  useLayoutEffect(() => update.current(pose, joint), [pose, joint, r15]);
  return (
    <div className="kv">
      <canvas ref={canvas} />
      <div className="kviews">
        {['Front', 'Side', 'Orbit'].map((v) => (
          <button key={v} onClick={() => cameraView.current(v)}>
            {v}
          </button>
        ))}
      </div>
      <span className="krig">
        {r15 ? 'R15' : 'R6'}　/　{joint}
      </span>
      <small>
        {failed
          ? 'Enable WebGL to see the preview'
          : 'Drag to orbit · Scroll to zoom · Click a joint'}
      </small>
    </div>
  );
}
