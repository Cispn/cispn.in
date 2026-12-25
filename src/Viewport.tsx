import { useLayoutEffect, useRef, useState } from 'react';
import {
  Group,
  Mesh,
  ShaderMaterial,
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  GridHelper,
  Fog,
  Box3,
  Float32BufferAttribute,
  TextureLoader,
  CanvasTexture,
  BufferGeometry,
  Vector3,
  MeshBasicMaterial,
  PlaneGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  ClampToEdgeWrapping,
  type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { zero, type Pose } from './motion';

type RawMesh = { p: number[]; n: number[]; i: number[] };
type MeshMap = Record<string, RawMesh>;

type PartDef = {
  name: string;
  mesh: string;
  parent: string | null;
  center: [number, number, number];
  pivot: [number, number, number];
  scaleY?: number;
  rgb: [number, number, number];
  isHead?: boolean;
};

const R6_PARTS: PartDef[] = [
  { name: 'Torso', mesh: 'torso', parent: null, center: [0, 3.0, 0], pivot: [0, 3.0, 0], rgb: [0.54, 0.54, 0.57] },
  { name: 'Head', mesh: 'head', parent: 'Torso', center: [0, 4.5, 0], pivot: [0, 4.0, 0], rgb: [0.84, 0.84, 0.86], isHead: true },
  { name: 'Right Arm', mesh: 'rightarm', parent: 'Torso', center: [1.5, 3.0, 0], pivot: [1.0, 3.5, 0], rgb: [0.80, 0.80, 0.83] },
  { name: 'Left Arm', mesh: 'leftarm', parent: 'Torso', center: [-1.5, 3.0, 0], pivot: [-1.0, 3.5, 0], rgb: [0.80, 0.80, 0.83] },
  { name: 'Right Leg', mesh: 'rightleg', parent: 'Torso', center: [0.5, 1.0, 0], pivot: [0.5, 2.0, 0], rgb: [0.34, 0.34, 0.37] },
  { name: 'Left Leg', mesh: 'leftleg', parent: 'Torso', center: [-0.5, 1.0, 0], pivot: [-0.5, 2.0, 0], rgb: [0.34, 0.34, 0.37] },
];

const R15_PARTS: PartDef[] = [
  { name: 'LowerTorso', mesh: 'r15_lowertorso', parent: null, center: [0, 2.163, 0], pivot: [0, 1.967, 0], scaleY: 0.98, rgb: [0.50, 0.50, 0.53] },
  { name: 'UpperTorso', mesh: 'r15_uppertorso', parent: 'LowerTorso', center: [0, 3.143, 0], pivot: [0, 2.359, 0], scaleY: 0.98, rgb: [0.54, 0.54, 0.57] },
  { name: 'Head', mesh: 'head', parent: 'UpperTorso', center: [0, 4.427, 0], pivot: [0, 3.927, 0], rgb: [0.84, 0.84, 0.86], isHead: true },
  { name: 'RightUpperArm', mesh: 'r15_rightupperarm', parent: 'UpperTorso', center: [1.5, 3.3084, 0], pivot: [1.0, 3.6948, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.83] },
  { name: 'RightLowerArm', mesh: 'r15_rightlowerarm', parent: 'RightUpperArm', center: [1.5, 2.7275, 0], pivot: [1.5, 2.9809, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.83] },
  { name: 'RightHand', mesh: 'r15_righthand', parent: 'RightLowerArm', center: [1.5, 2.1141, 0], pivot: [1.5, 2.2366, 0], scaleY: 0.98, rgb: [0.84, 0.84, 0.86] },
  { name: 'LeftUpperArm', mesh: 'r15_leftupperarm', parent: 'UpperTorso', center: [-1.5, 3.3084, 0], pivot: [-1.0, 3.6948, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.83] },
  { name: 'LeftLowerArm', mesh: 'r15_leftlowerarm', parent: 'LeftUpperArm', center: [-1.5, 2.7275, 0], pivot: [-1.5, 2.981, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.83] },
  { name: 'LeftHand', mesh: 'r15_lefthand', parent: 'LeftLowerArm', center: [-1.5, 2.1141, 0], pivot: [-1.5, 2.2366, 0], scaleY: 0.98, rgb: [0.84, 0.84, 0.86] },
  { name: 'RightUpperLeg', mesh: 'r15_rightupperleg', parent: 'LowerTorso', center: [0.5, 1.5546, 0], pivot: [0.5, 1.967, 0], scaleY: 0.98, rgb: [0.34, 0.34, 0.37] },
  { name: 'RightLowerLeg', mesh: 'r15_rightlowerleg', parent: 'RightUpperLeg', center: [0.5, 0.7901, 0], pivot: [0.5, 1.1617, 0], scaleY: 0.98, rgb: [0.34, 0.34, 0.37] },
  { name: 'RightFoot', mesh: 'r15_rightfoot', parent: 'RightLowerLeg', center: [0.5, 0.154, 0], pivot: [0.5, 0.2539, 0], scaleY: 0.98, rgb: [0.30, 0.30, 0.33] },
  { name: 'LeftUpperLeg', mesh: 'r15_leftupperleg', parent: 'LowerTorso', center: [-0.5, 1.5546, 0], pivot: [-0.5, 1.967, 0], scaleY: 0.98, rgb: [0.34, 0.34, 0.37] },
  { name: 'LeftLowerLeg', mesh: 'r15_leftlowerleg', parent: 'LeftUpperLeg', center: [-0.5, 0.7901, 0], pivot: [-0.5, 1.1615, 0], scaleY: 0.98, rgb: [0.34, 0.34, 0.37] },
  { name: 'LeftFoot', mesh: 'r15_leftfoot', parent: 'LeftLowerLeg', center: [-0.5, 0.154, 0], pivot: [-0.5, 0.2539, 0], scaleY: 0.98, rgb: [0.30, 0.30, 0.33] },
];

const VERT = `
varying vec3 vWorldNrm;
varying vec3 vLocalPos;
varying vec3 vLocalNrm;
varying vec3 vViewDir;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vLocalPos = position;
  vLocalNrm = normal;
  vWorldNrm = normalize(mat3(modelMatrix) * normal);
  vViewDir = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = `
varying vec3 vWorldNrm;
varying vec3 vLocalPos;
varying vec3 vLocalNrm;
varying vec3 vViewDir;

uniform vec3 uColor;
uniform int uIsHead;
uniform sampler2D uFaceTex;
uniform int uFaceReady;

void main() {
  vec3 n = normalize(vWorldNrm);
  vec3 v = normalize(vViewDir);
  vec3 base = uColor;

  if (uIsHead == 1 && uFaceReady == 1 && vLocalNrm.z < -0.25) {
    vec2 fuv = vec2(0.5 - vLocalPos.x / 1.16, 0.5 - vLocalPos.y / 1.16);
    if (fuv.x >= 0.02 && fuv.x <= 0.98 && fuv.y >= 0.02 && fuv.y <= 0.98) {
      vec4 decal = texture2D(uFaceTex, fuv);
      float wrapFade = smoothstep(-0.25, -0.55, vLocalNrm.z);
      base = mix(base, decal.rgb, decal.a * wrapFade);
    }
  }

  vec3 keyDir = normalize(vec3(0.42, 0.80, -0.45));
  vec3 fillDir = normalize(vec3(-0.65, 0.30, 0.45));
  float key = max(dot(n, keyDir), 0.0);
  float fill = max(dot(n, fillDir), 0.0);
  float hemi = 0.5 + 0.5 * n.y;
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 hVec = normalize(keyDir + v);
  float spec = pow(max(dot(n, hVec), 0.0), 34.0) * 0.14;

  vec3 ambient = mix(vec3(0.18), vec3(0.38), hemi);
  vec3 lit = base * (ambient + key * 0.78 + fill * 0.20) + spec + fres * 0.10;
  lit = pow(max(lit, 0.0), vec3(0.95));
  gl_FragColor = vec4(lit, 1.0);
}
`;

let meshCache: Promise<MeshMap> | null = null;
function loadMeshes() {
  if (!meshCache) {
    meshCache = fetch('/rig-meshes.json').then((r) => r.json() as Promise<MeshMap>);
  }
  return meshCache;
}

function makeGeometry(raw: RawMesh) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(raw.p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(raw.n, 3));
  g.setIndex(raw.i);
  return g;
}

function buildRig(r15: boolean) {
  const defs = r15 ? R15_PARTS : R6_PARTS;
  const rootY = r15 ? 1.967 : 3.0;
  const root = new Group();
  const parts = new Map<string, Group>([['HumanoidRootPart', root]]);
  const rest = new Map<string, Vector3>([['HumanoidRootPart', new Vector3(0, rootY, 0)]]);
  for (const d of defs) {
    const parentKey = d.parent ?? 'HumanoidRootPart';
    const parentGroup = parts.get(parentKey)!;
    const parentPivot = rest.get(parentKey)!;
    const pivot = new Vector3(...d.pivot);
    const mount = new Group();
    mount.position.copy(pivot).sub(parentPivot);
    parentGroup.add(mount);
    const joint = new Group();
    parts.set(d.name, joint);
    rest.set(d.name, pivot);
    mount.add(joint);
  }
  return { root, rootY, defs, parts };
}

type Props = { pose: Pose; r15: boolean; follow: boolean };
export default function Viewport({ pose, r15, follow }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(p: Pose, follow: boolean) => void>(() => {});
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

    let renderFrame = 0;
    const draw = () => {
      if (renderFrame) return;
      renderFrame = requestAnimationFrame(() => {
        renderFrame = 0;
        renderer.render(scene, cam);
      });
    };

    const { root, rootY, defs, parts } = buildRig(r15);
    const meshes: Mesh<BufferGeometry, ShaderMaterial>[] = [];
    const faceReadyRef = { value: 0 };
    const headMats: ShaderMaterial[] = [];
    let disposed = false;
    let faceTex: Texture | null = null;

    const loader = new TextureLoader();
    loader.load('/face.png', (loaded) => {
      if (disposed) {
        loaded.dispose();
        return;
      }
      loaded.flipY = false;
      loaded.minFilter = LinearMipmapLinearFilter;
      loaded.magFilter = LinearFilter;
      loaded.wrapS = ClampToEdgeWrapping;
      loaded.wrapT = ClampToEdgeWrapping;
      loaded.needsUpdate = true;
      faceTex = loaded;
      faceReadyRef.value = 1;
      for (const m of headMats) {
        m.uniforms.uFaceTex.value = loaded;
        m.uniforms.uFaceReady.value = 1;
      }
      draw();
    });

    loadMeshes()
      .then((data) => {
        if (disposed) return;
        for (const d of defs) {
          const raw = data[d.mesh];
          const joint = parts.get(d.name);
          if (!raw || !joint) continue;
          const mat = new ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            uniforms: {
              uColor: { value: new Vector3(...d.rgb) },
              uIsHead: { value: d.isHead ? 1 : 0 },
              uFaceTex: { value: faceTex },
              uFaceReady: { value: d.isHead ? faceReadyRef.value : 0 },
            },
          });
          if (d.isHead) headMats.push(mat);
          const mesh = new Mesh(makeGeometry(raw), mat);
          mesh.position.set(
            d.center[0] - d.pivot[0],
            d.center[1] - d.pivot[1],
            d.center[2] - d.pivot[2],
          );
          if (d.scaleY && d.scaleY !== 1) mesh.scale.set(1, d.scaleY, 1);
          meshes.push(mesh);
          joint.add(mesh);
        }
        draw();
      })
      .catch(() => {});

    scene.add(root, grid, ring);
    controls.addEventListener('change', draw);
    const focus = new Vector3(0, 2.55, 0);
    const bounds = new Box3(),
      shift = new Vector3();
    let frame = 0,
      lastTick = 0,
      initialized = false;

    function followFrame(now: number) {
      frame = 0;
      const dt = Math.min(0.1, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;
      shift.subVectors(focus, controls.target);
      const distance = shift.length();
      const limit = controls.getDistance() * 0.06 * Math.min(1, cam.aspect);
      if (distance > 0.001 && initialized) {
        shift.multiplyScalar(Math.max(1 - Math.exp(-12 * dt), 1 - limit / distance));
        frame = requestAnimationFrame(followFrame);
      }
      cam.position.add(shift);
      controls.target.add(shift);
      controls.update();
      initialized = true;
    }

    controls.target.copy(focus);
    cam.position.copy(controls.target).add(new Vector3(4.2, 3.1, -12.8));
    controls.update();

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
      for (const [name, grp] of parts) {
        const a = p[name] ?? p[aliases[name]] ?? zero;
        if (grp === root) grp.position.set(a[0], a[1] + rootY, a[2]);
        else grp.position.set(a[0], a[1], a[2]);
        grp.rotation.set((a[3] * Math.PI) / 180, (a[4] * Math.PI) / 180, (a[5] * Math.PI) / 180);
      }
      if (meshes.length) {
        bounds.setFromObject(root);
        bounds.getCenter(focus);
      } else {
        focus.set(root.position.x, 2.55, root.position.z);
      }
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
      faceTex?.dispose();
      for (const m of meshes) {
        m.geometry.dispose();
        m.material.dispose();
      }
      grid.geometry.dispose();
      grid.material.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
      renderer.dispose();
    };
  }, [r15]);

  useLayoutEffect(() => update.current(pose, follow), [pose, follow, r15]);
  return (
    <div className="kv">
      <canvas ref={canvas} />
      {failed && <small>Enable WebGL to see the preview</small>}
    </div>
  );
}
