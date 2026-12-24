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
  Box3,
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
    const bend = /UpperArm|LowerArm|UpperLeg|LowerLeg/.test(name);
    const head = name === 'Head';
    const geometry = head
      ? new LatheGeometry(
          [
            [0, -0.6],
            [0.31, -0.6],
            [0.42, -0.585],
            [0.51, -0.545],
            [0.575, -0.46],
            [0.6, -0.35],
            [0.6, 0.29],
            [0.586, 0.38],
            [0.545, 0.466],
            [0.478, 0.536],
            [0.39, 0.58],
            [0.29, 0.6],
            [0, 0.6],
          ].map(([r, y]) => new Vector2(r, y)),
          64,
        )
      : new RoundedBoxGeometry(
          w - 0.024,
          h - (bend ? 0.002 : 0.024),
          d - (name.includes('Arm') ? 0.032 : 0.018),
          1,
          bend ? 0.035 : Math.min(0.055, h * 0.15),
        );
    // Straight elbows and knees meet flush. Keep the outside end bevels.
    if (bend) {
      const { position } = geometry.attributes;
      const side = name.includes('Upper') ? -1 : 1;
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) * side > h / 2 - 0.04) position.setY(i, side * (h / 2 - 0.001));
      }
      geometry.computeVertexNormals();
    }
    const color = name.includes('Torso') ? 0x77777e : /Leg|Foot/.test(name) ? 0x525259 : 0xb3b3ba;
    // Only the distant floor grid should fade. Keep the body visible at every zoom.
    const mat = new MeshStandardMaterial({ color, roughness: head ? 0.39 : 0.65, fog: false });
    if (head) {
      // Use the actual profile height so the cylindrical face stays undistorted.
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < position.count; i++) uv.setY(i, position.getY(i) / 1.2 + 0.5);

      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1024, 512);
      ctx.fillStyle = '#080809';
      for (const x of [481, 543]) {
        ctx.beginPath();
        ctx.ellipse(x, 166, 10, 37, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(453, 327);
      ctx.quadraticCurveTo(512, 474, 571, 327);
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
  const lower = part(root, r15 ? 'LowerTorso' : 'Torso', 0, 0, 2, r15 ? 0.4 : 2, 1, r15 ? -0.8 : 0);
  const chest = r15 ? part(lower, 'UpperTorso', 0, -0.6, 2, 1.6, 1, 0.8) : lower;
  const top = r15 ? 1.6 : 1;
  part(chest, 'Head', 0, top, 1.25, 1.18, 1.17, 0.6);
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    for (const arm of [true, false]) {
      const limb = arm ? 'Arm' : 'Leg';
      const y = arm ? top - 0.5 : -1;
      const upper = part(
        arm ? chest : lower,
        side + (r15 ? 'Upper' : ' ') + limb,
        s * (arm ? 1.5 : 0.5),
        y,
        1,
        r15 ? 1 : 2,
        1,
        (arm ? 0.5 : 0) - (r15 ? 0.5 : 1),
      );
      if (r15) {
        const mid = part(upper, side + 'Lower' + limb, 0, arm ? -0.5 : -1, 1, 0.76, 1, -0.38);
        part(mid, side + (arm ? 'Hand' : 'Foot'), 0, -0.76, 1, 0.24, arm ? 1 : 1.08, -0.12);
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
    scene.fog = new Fog(0x151517, 16, 42);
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
      new MeshBasicMaterial({ map: tex, fog: false, transparent: true, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    const light = new DirectionalLight(0xffffff, 2.85);
    light.position.set(-2, 9, -2);
    scene.add(root, grid, ring, new HemisphereLight(0xffffff, 0xaaaab3, 1.92), light);
    let renderFrame = 0;
    const draw = () => {
      if (renderFrame) return;
      renderFrame = requestAnimationFrame(() => {
        renderFrame = 0;
        renderer.render(scene, cam);
      });
    };
    controls.addEventListener('change', draw);
    const focus = new Vector3(0, 2.6, 0);
    const bounds = new Box3(),
      shift = new Vector3();
    let frame = 0,
      lastTick = 0,
      initialized = false;
    // Damp camera translation independently from the pose and preserve the user's orbit.
    function followFrame(now: number) {
      frame = 0;
      const dt = Math.min(0.1, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;
      shift.subVectors(focus, controls.target);
      const distance = shift.length();
      const limit = controls.getDistance() * 0.06 * Math.min(1, cam.aspect);
      if (distance > 0.001 && initialized) {
        // Bound lag on fast moves so jumps and cuts never push the rig out of shot.
        shift.multiplyScalar(Math.max(1 - Math.exp(-12 * dt), 1 - limit / distance));
        frame = requestAnimationFrame(followFrame);
      }
      cam.position.add(shift);
      controls.target.add(shift);
      controls.update();
      initialized = true;
    }
    cameraView.current = (v) => {
      controls.target.copy(focus);
      cam.position
        .copy(controls.target)
        .add(
          v === 'Front'
            ? new Vector3(0, 0, -14)
            : v === 'Side'
              ? new Vector3(-14, 0, 0)
              : new Vector3(5.25, 2.3, -13.35),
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
        cam.setViewOffset(w, h, 0, -Math.min(8, h * 0.02), w, h);
        cam.updateProjectionMatrix();
        draw();
      }
    });
    observer.observe(el);

    // Preserve the main motion channels when previewing a take on the other rig.
    const equivalent: Record<string, string> = {
      Torso: 'LowerTorso',
      'Left Arm': 'LeftUpperArm',
      'Right Arm': 'RightUpperArm',
      'Left Leg': 'LeftUpperLeg',
      'Right Leg': 'RightUpperLeg',
    };
    const aliases = r15
      ? Object.fromEntries(Object.entries(equivalent).map(([a, b]) => [b, a]))
      : equivalent;
    update.current = (p, track) => {
      for (const [name, g] of parts) {
        const a = p[name] ?? p[aliases[name]] ?? zero;
        g.position.set(a[0], a[1] + (g === root ? 3 : 0), a[2]);
        g.rotation.set((a[3] * Math.PI) / 180, (a[4] * Math.PI) / 180, (a[5] * Math.PI) / 180);
      }
      bounds.setFromObject(root);
      bounds.getCenter(focus);
      ring.position.x = focus.x;
      ring.position.z = focus.z;
      grid.position.set(Math.round(focus.x / 1.25) * 1.25, 0, Math.round(focus.z / 1.25) * 1.25);
      controls.enablePan = !track;
      if (!track) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) {
        lastTick = performance.now();
        if (!initialized) followFrame(lastTick);
        else if (controls.target.distanceToSquared(focus) > 1e-8)
          frame = requestAnimationFrame(followFrame);
      }
      draw();
    };
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(renderFrame);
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
