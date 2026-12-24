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
  Float32BufferAttribute,
  Color,
  TextureLoader,
  CanvasTexture,
  SRGBColorSpace,
  BufferGeometry,
  Vector3,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { zero, type Pose } from './motion';
import data from './previewData.json';

// BlockBuddy Free 1.2 by In This Blox World, adapted for this animation preview.
// https://bylineco4u.itch.io/blockbuddy-free-blocky-character-rig
// Blender bind positions are stored in Y-up space at 1/10000 unit precision.
const scale = 2.26;
type PartName = Exclude<keyof typeof data, 'face_eyes' | 'face_mouth'>;
const palette = [0xd9dae4, 0x85889e, 0x515367, 0x64667c].map((c) => new Color(c));
function bodyGeometry(name: PartName, pivot: Vector3) {
  const [count, encoded] = data[name] as [number, string];
  // Each 10-byte vertex stores 3 int16 positions, 3 int8 normals and a palette index.
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    triangles: number[] = [];
  for (let i = 0; i < count * 10; i += 10) {
    positions.push(
      view.getInt16(i, true) / 10000 - pivot.x,
      view.getInt16(i + 2, true) / 10000 - pivot.y,
      view.getInt16(i + 4, true) / 10000 - pivot.z,
    );
    normals.push(view.getInt8(i + 6) / 127, view.getInt8(i + 7) / 127, view.getInt8(i + 8) / 127);
    const tint = palette[view.getUint8(i + 9)];
    colors.push(tint.r, tint.g, tint.b);
  }
  // The Y/Z axis swap reverses winding.
  for (let i = count * 10; i < bytes.length; i += 6)
    triangles.push(
      view.getUint16(i, true),
      view.getUint16(i + 4, true),
      view.getUint16(i + 2, true),
    );
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  return geometry;
}

function rig(r15: boolean, redraw: () => void) {
  const root = new Group();
  const parts = new Map<string, Group>([['HumanoidRootPart', root]]);
  const meshes: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  const rest = new Map<Group, Vector3>([[root, new Vector3(0, 1.22, 0)]]);
  root.scale.setScalar(scale);
  function part(parent: Group, name: PartName, x: number, y: number) {
    const pivot = new Vector3(x, y, 0);
    const mount = new Group();
    mount.position.copy(pivot).sub(rest.get(parent)!);
    parent.add(mount);
    const joint = new Group();
    rest.set(joint, pivot);
    parts.set(name, joint);
    mount.add(joint);
    const mesh = new Mesh(
      bodyGeometry(name, pivot),
      new MeshStandardMaterial({ vertexColors: true, fog: false, roughness: 0.76 }),
    );
    meshes.push(mesh);
    joint.add(mesh);
    return joint;
  }
  // R15 splits the imported torso and limbs at their new articulation points.
  const waist = part(root, r15 ? 'LowerTorso' : 'Torso', 0, r15 ? 0.8 : 1.22);
  const chest = r15 ? part(waist, 'UpperTorso', 0, 0.98) : waist;
  const head = part(chest, 'Head', 0, 1.68);
  head.scale.set(0.755, 0.74, 0.755);
  for (const [side, sign] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    const shoulder = sign * 0.69,
      hip = sign * 0.235;
    if (r15) {
      const arm = part(chest, side === 'Left' ? 'LeftUpperArm' : 'RightUpperArm', shoulder, 1.48);
      const elbow = part(arm, side === 'Left' ? 'LeftLowerArm' : 'RightLowerArm', shoulder, 1.165);
      part(elbow, side === 'Left' ? 'LeftHand' : 'RightHand', shoulder, 0.93);
      const leg = part(waist, side === 'Left' ? 'LeftUpperLeg' : 'RightUpperLeg', hip, 0.8);
      const knee = part(leg, side === 'Left' ? 'LeftLowerLeg' : 'RightLowerLeg', hip, 0.46);
      part(knee, side === 'Left' ? 'LeftFoot' : 'RightFoot', hip, 0.152);
    } else {
      part(chest, side === 'Left' ? 'Left Arm' : 'Right Arm', shoulder, 1.48);
      part(waist, side === 'Left' ? 'Left Leg' : 'Right Leg', hip, 0.8);
    }
  }
  // Use the default UV cell of each supplied face sheet.
  const loader = new TextureLoader();
  for (const [image, w, y] of [
    [data.face_eyes, 0.78, 2.115],
    [data.face_mouth, 0.54, 1.85],
  ] as const) {
    const map = loader.load(image, redraw);
    map.colorSpace = SRGBColorSpace;
    map.repeat.set(0.25, 0.5);
    map.offset.set(0, 0.5);
    const face = new Mesh(
      new PlaneGeometry(w, w / 2),
      new MeshStandardMaterial({ map, transparent: true, depthWrite: false, fog: false }),
    );
    face.rotation.y = Math.PI;
    face.position.set(0, y - 1.68, -0.394);
    meshes.push(face);
    head.add(face);
  }
  return { root, parts, meshes };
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
    const light = new DirectionalLight(0xffffff, 2.32);
    light.position.set(-3, 8, -4);
    const rim = new DirectionalLight(0xc9d6ff, 1.25);
    rim.position.set(4, 4, 5);
    scene.add(rim);

    let renderFrame = 0;
    const draw = () => {
      if (renderFrame) return;
      renderFrame = requestAnimationFrame(() => {
        renderFrame = 0;
        renderer.render(scene, cam);
      });
    };
    let disposed = false;
    const { root, parts, meshes } = rig(r15, () => {
      if (!disposed) draw();
    });
    scene.add(root, grid, ring, new HemisphereLight(0xffffff, 0xaaaab3, 1.92), light);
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
        if (g === root) g.position.set(a[0], a[1] + 1.22 * scale, a[2]);
        else g.position.set(a[0], a[1], a[2]).divideScalar(scale);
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
      disposed = true;
      cancelAnimationFrame(renderFrame);
      observer.disconnect();
      controls.dispose();
      tex.dispose();
      for (const b of meshes) b.material.map?.dispose();
      for (const b of [...meshes, grid, ring]) {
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
