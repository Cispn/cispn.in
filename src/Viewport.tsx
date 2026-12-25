import { useLayoutEffect, useRef, useState } from 'react';
import {
  ACESFilmicToneMapping,
  Box3,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ClampToEdgeWrapping,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  FogExp2,
  GLSL3,
  Group,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
  { name: 'Torso', mesh: 'torso', parent: null, center: [0, 3.0, 0], pivot: [0, 3.0, 0], rgb: [0.52, 0.53, 0.57] },
  { name: 'Head', mesh: 'head', parent: 'Torso', center: [0, 4.5, 0], pivot: [0, 4.0, 0], rgb: [0.85, 0.85, 0.88], isHead: true },
  { name: 'Right Arm', mesh: 'rightarm', parent: 'Torso', center: [1.5, 3.0, 0], pivot: [1.0, 3.5, 0], rgb: [0.80, 0.80, 0.84] },
  { name: 'Left Arm', mesh: 'leftarm', parent: 'Torso', center: [-1.5, 3.0, 0], pivot: [-1.0, 3.5, 0], rgb: [0.80, 0.80, 0.84] },
  { name: 'Right Leg', mesh: 'rightleg', parent: 'Torso', center: [0.5, 1.0, 0], pivot: [0.5, 2.0, 0], rgb: [0.33, 0.34, 0.38] },
  { name: 'Left Leg', mesh: 'leftleg', parent: 'Torso', center: [-0.5, 1.0, 0], pivot: [-0.5, 2.0, 0], rgb: [0.33, 0.34, 0.38] },
];

const R15_PARTS: PartDef[] = [
  { name: 'LowerTorso', mesh: 'r15_lowertorso', parent: null, center: [0, 2.163, 0], pivot: [0, 1.967, 0], scaleY: 0.98, rgb: [0.49, 0.50, 0.54] },
  { name: 'UpperTorso', mesh: 'r15_uppertorso', parent: 'LowerTorso', center: [0, 3.143, 0], pivot: [0, 2.359, 0], scaleY: 0.98, rgb: [0.52, 0.53, 0.57] },
  { name: 'Head', mesh: 'head', parent: 'UpperTorso', center: [0, 4.427, 0], pivot: [0, 3.927, 0], rgb: [0.85, 0.85, 0.88], isHead: true },
  { name: 'RightUpperArm', mesh: 'r15_rightupperarm', parent: 'UpperTorso', center: [1.5, 3.3084, 0], pivot: [1.0, 3.6948, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.84] },
  { name: 'RightLowerArm', mesh: 'r15_rightlowerarm', parent: 'RightUpperArm', center: [1.5, 2.7275, 0], pivot: [1.5, 2.9809, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.84] },
  { name: 'RightHand', mesh: 'r15_righthand', parent: 'RightLowerArm', center: [1.5, 2.1141, 0], pivot: [1.5, 2.2366, 0], scaleY: 0.98, rgb: [0.85, 0.85, 0.88] },
  { name: 'LeftUpperArm', mesh: 'r15_leftupperarm', parent: 'UpperTorso', center: [-1.5, 3.3084, 0], pivot: [-1.0, 3.6948, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.84] },
  { name: 'LeftLowerArm', mesh: 'r15_leftlowerarm', parent: 'LeftUpperArm', center: [-1.5, 2.7275, 0], pivot: [-1.5, 2.981, 0], scaleY: 0.98, rgb: [0.80, 0.80, 0.84] },
  { name: 'LeftHand', mesh: 'r15_lefthand', parent: 'LeftLowerArm', center: [-1.5, 2.1141, 0], pivot: [-1.5, 2.2366, 0], scaleY: 0.98, rgb: [0.85, 0.85, 0.88] },
  { name: 'RightUpperLeg', mesh: 'r15_rightupperleg', parent: 'LowerTorso', center: [0.5, 1.5546, 0], pivot: [0.5, 1.967, 0], scaleY: 0.98, rgb: [0.33, 0.34, 0.38] },
  { name: 'RightLowerLeg', mesh: 'r15_rightlowerleg', parent: 'RightUpperLeg', center: [0.5, 0.7901, 0], pivot: [0.5, 1.1617, 0], scaleY: 0.98, rgb: [0.33, 0.34, 0.38] },
  { name: 'RightFoot', mesh: 'r15_rightfoot', parent: 'RightLowerLeg', center: [0.5, 0.154, 0], pivot: [0.5, 0.2539, 0], scaleY: 0.98, rgb: [0.29, 0.30, 0.34] },
  { name: 'LeftUpperLeg', mesh: 'r15_leftupperleg', parent: 'LowerTorso', center: [-0.5, 1.5546, 0], pivot: [-0.5, 1.967, 0], scaleY: 0.98, rgb: [0.33, 0.34, 0.38] },
  { name: 'LeftLowerLeg', mesh: 'r15_leftlowerleg', parent: 'LeftUpperLeg', center: [-0.5, 0.7901, 0], pivot: [-0.5, 1.1615, 0], scaleY: 0.98, rgb: [0.33, 0.34, 0.38] },
  { name: 'LeftFoot', mesh: 'r15_leftfoot', parent: 'LeftLowerLeg', center: [-0.5, 0.154, 0], pivot: [-0.5, 0.2539, 0], scaleY: 0.98, rgb: [0.29, 0.30, 0.34] },
];

const GRID_VERT = `
out vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GRID_FRAG = `
precision highp float;
in vec3 vWorldPos;
out vec4 fragColor;
uniform vec3 uCamPos;
uniform vec3 uMinorColor;
uniform vec3 uMajorColor;

float gridLine(vec2 coord, float scale) {
  vec2 c = coord / scale;
  vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), vec2(1e-5));
  float line = min(g.x, g.y);
  return 1.0 - min(line, 1.0);
}

void main() {
  vec2 xz = vWorldPos.xz;
  float minor = gridLine(xz, 1.0);
  float major = gridLine(xz, 4.0);
  float dist = length(xz - uCamPos.xz);
  float fade = 1.0 - smoothstep(14.0, 62.0, dist);
  float minorFade = 1.0 - smoothstep(10.0, 34.0, dist);
  vec3 col = pow(mix(uMinorColor, uMajorColor, major), vec3(0.4545));
  float alpha = max(minor * 0.26 * minorFade, major * 0.46) * fade;
  if (alpha < 0.004) discard;
  fragColor = vec4(col, alpha);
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

// Extract the curved front shell of the head so the face decal wraps seamlessly and receives shadows.
function makeFaceGeometry(raw: RawMesh) {
  const p = raw.p;
  const n = raw.n;
  const idx = raw.i;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const outIdx: number[] = [];
  const remap = new Map<number, number>();
  for (let k = 0; k < idx.length; k += 3) {
    const i0 = idx[k],
      i1 = idx[k + 1],
      i2 = idx[k + 2];
    if (n[i0 * 3 + 2] >= -0.15 || n[i1 * 3 + 2] >= -0.15 || n[i2 * 3 + 2] >= -0.15) continue;
    for (const vi of [i0, i1, i2]) {
      let next = remap.get(vi);
      if (next === undefined) {
        next = positions.length / 3;
        remap.set(vi, next);
        const nx = n[vi * 3],
          ny = n[vi * 3 + 1],
          nz = n[vi * 3 + 2];
        const px = p[vi * 3],
          py = p[vi * 3 + 1],
          pz = p[vi * 3 + 2];
        positions.push(px + nx * 0.005, py + ny * 0.005, pz + nz * 0.005);
        normals.push(nx, ny, nz);
        uvs.push(0.5 - px / 1.16, 0.5 - py / 1.16);
      }
      outIdx.push(next);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(outIdx);
  return g;
}

function makeRadialTexture(stops: [number, string][], size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(c);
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
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new Scene();
    scene.fog = new FogExp2(0x0c0d12, 0.018);

    // Real softbox studio reflections via Three.js RoomEnvironment.
    const pmrem = new PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const cam = new PerspectiveCamera(36, 1, 0.05, 300);
    const controls = new OrbitControls(cam, el);
    controls.minDistance = 2.5;
    controls.maxDistance = 60;
    controls.maxPolarAngle = Math.PI * 0.495;

    // 3-point cinema lighting + dynamic soft shadow casting key light.
    const hemi = new HemisphereLight(0xe1e8fa, 0x202330, 0.62);
    const key = new DirectionalLight(0xfff9f0, 3.0);
    key.position.set(5.5, 11.5, -6.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3.5;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 28;
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -4;

    const fill = new DirectionalLight(0x9fbaff, 0.96);
    fill.position.set(-6.5, 5.0, -3.5);
    const rim = new DirectionalLight(0xe4eeff, 1.65);
    rim.position.set(-3.2, 7.2, 7.5);
    scene.add(hemi, key, key.target, fill, rim);

    // Subtle satin floor disc fading softly into the cyclorama backdrop.
    const floorAlpha = makeRadialTexture([
      [0, '#ffffff'],
      [0.42, '#b0b0b0'],
      [0.72, '#3a3a3a'],
      [1, '#000000'],
    ]);
    const floor = new Mesh(
      new CircleGeometry(90, 96),
      new MeshStandardMaterial({
        color: 0x161822,
        roughness: 0.58,
        metalness: 0.16,
        envMapIntensity: 0.42,
        alphaMap: floorAlpha,
        transparent: true,
        depthWrite: false,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;

    // Real-time soft cast shadow catcher over the studio floor.
    const shadowCatcher = new Mesh(
      new PlaneGeometry(36, 36),
      new ShadowMaterial({ color: 0x020206, opacity: 0.56 }),
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.002;
    shadowCatcher.receiveShadow = true;

    // Ground contact AO pool to anchor the feet.
    const aoTex = makeRadialTexture(
      [
        [0, 'rgba(0,0,0,0.44)'],
        [0.45, 'rgba(0,0,0,0.18)'],
        [1, 'rgba(0,0,0,0)'],
      ],
      128,
    );
    const aoDisc = new Mesh(
      new PlaneGeometry(4.4, 2.8),
      new MeshBasicMaterial({ map: aoTex, fog: false, transparent: true, depthWrite: false }),
    );
    aoDisc.rotation.x = -Math.PI / 2;
    aoDisc.position.y = 0.003;

    // Infinite anti-aliased procedural studio grid fading smoothly into the horizon.
    const gridMat = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: GRID_VERT,
      fragmentShader: GRID_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCamPos: { value: new Vector3() },
        uMinorColor: { value: new Color(0x3a4054) },
        uMajorColor: { value: new Color(0x555d78) },
      },
    });
    const grid = new Mesh(new PlaneGeometry(400, 400), gridMat);
    grid.rotation.x = -Math.PI / 2;
    grid.position.y = 0.005;

    let renderFrame = 0;
    const draw = () => {
      if (renderFrame) return;
      renderFrame = requestAnimationFrame(() => {
        renderFrame = 0;
        grid.position.set(cam.position.x, 0.005, cam.position.z);
        gridMat.uniforms.uCamPos.value.copy(cam.position);
        floor.position.x = cam.position.x;
        floor.position.z = cam.position.z;
        renderer.render(scene, cam);
      });
    };

    const { root, rootY, defs, parts } = buildRig(r15);
    const meshes: Mesh<BufferGeometry, MeshPhysicalMaterial | MeshStandardMaterial>[] = [];
    const faceMats: MeshStandardMaterial[] = [];
    let disposed = false;
    let faceTex: Texture | null = null;

    const loader = new TextureLoader();
    loader.load('/face.png', (loaded) => {
      if (disposed) {
        loaded.dispose();
        return;
      }
      loaded.colorSpace = SRGBColorSpace;
      loaded.flipY = false;
      loaded.minFilter = LinearMipmapLinearFilter;
      loaded.magFilter = LinearFilter;
      loaded.wrapS = ClampToEdgeWrapping;
      loaded.wrapT = ClampToEdgeWrapping;
      loaded.needsUpdate = true;
      faceTex = loaded;
      for (const m of faceMats) {
        m.map = loaded;
        m.opacity = 1;
        m.needsUpdate = true;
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
          const color = new Color().setRGB(d.rgb[0], d.rgb[1], d.rgb[2], SRGBColorSpace);
          const mat = new MeshPhysicalMaterial({
            color,
            fog: false,
            roughness: 0.36,
            metalness: 0.03,
            clearcoat: 0.32,
            clearcoatRoughness: 0.28,
            envMapIntensity: 0.78,
          });
          const mesh = new Mesh(makeGeometry(raw), mat);
          mesh.position.set(
            d.center[0] - d.pivot[0],
            d.center[1] - d.pivot[1],
            d.center[2] - d.pivot[2],
          );
          if (d.scaleY && d.scaleY !== 1) mesh.scale.set(1, d.scaleY, 1);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          meshes.push(mesh);
          joint.add(mesh);

          if (d.isHead) {
            const faceMat = new MeshStandardMaterial({
              map: faceTex,
              opacity: faceTex ? 1 : 0,
              fog: false,
              transparent: true,
              depthWrite: false,
              roughness: 0.36,
              metalness: 0.02,
              envMapIntensity: 0.6,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
            });
            faceMats.push(faceMat);
            const faceMesh = new Mesh(makeFaceGeometry(raw), faceMat);
            faceMesh.position.copy(mesh.position);
            faceMesh.castShadow = false;
            faceMesh.receiveShadow = true;
            meshes.push(faceMesh);
            joint.add(faceMesh);
          }
        }
        draw();
      })
      .catch(() => {});

    scene.add(root, floor, shadowCatcher, aoDisc, grid);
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
    cam.position.copy(controls.target).add(new Vector3(4.2, 3.0, -12.8));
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
      // Keep the shadow frustum, contact AO, satin floor, and grid centered on the rig.
      key.position.set(focus.x + 5.5, 11.5, focus.z - 6.5);
      key.target.position.set(focus.x, 2.2, focus.z);
      key.target.updateMatrixWorld();
      aoDisc.position.x = focus.x;
      aoDisc.position.z = focus.z;
      shadowCatcher.position.x = focus.x;
      shadowCatcher.position.z = focus.z;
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
      envTarget.dispose();
      floorAlpha.dispose();
      aoTex.dispose();
      faceTex?.dispose();
      for (const m of meshes) {
        m.geometry.dispose();
        m.material.dispose();
      }
      floor.geometry.dispose();
      floor.material.dispose();
      shadowCatcher.geometry.dispose();
      shadowCatcher.material.dispose();
      aoDisc.geometry.dispose();
      aoDisc.material.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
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
