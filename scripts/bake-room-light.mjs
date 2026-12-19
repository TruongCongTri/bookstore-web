/*
 * Bakes the 3D scene's room light into components/three/roomLight.ts.
 *
 * The books are lit by a small studio room (three's RoomEnvironment), prefiltered for rough surfaces. Making that
 * in the browser compiles five shaders and draws some forty passes before the first book can be drawn: seconds on a
 * weak device, each time a scene starts. The result never changes, so it is made here, once, and shipped as data.
 *
 * Every material in the scene is rough (roughness 0.55 and up), so only the two roughest levels of three's
 * prefiltered map are ever read: level 4 (16 px faces) and level 5 (8 px; also the diffuse light). They are saved
 * as a two-level map of their own. Three reads a map at level `last × r(2 − r)` for roughness r, so in a map whose
 * last level is 1 instead of 5 the first level must hold `5 × level 4 − 4 × level 5` for the blend of the two
 * levels to come out the same. Roughness under 0.553 would read past it: bake more levels before using a shinier
 * material (see LEVELS).
 *
 * Run it again after upgrading three (the scene warns when the baked revision differs) or changing the light:
 *
 *   node scripts/bake-room-light.mjs                              prints an address: open it in a browser
 *   CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" node scripts/bake-room-light.mjs
 *                                                                 opens it itself, headless
 */
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const three = join(root, "node_modules", "three");
const out = join(root, "components", "three", "roomLight.ts");

/** As the scene made it: PMREMGenerator.fromScene(new RoomEnvironment(), SIGMA, NEAR, FAR, { size: SIZE }). */
const SIGMA = 0.04;
const NEAR = 0.1;
const FAR = 100;
const SIZE = 256;
/** The roughest levels kept (2: roughness 0.553 and up). */
const LEVELS = 2;
/** The scene's roughnesses, to check the baked map against three's own. */
const ROUGHNESSES = [0.55, 0.6, 0.75, 0.8, 0.85, 0.88, 0.93, 0.95, 1];

const page = /* html */ `<!doctype html>
<meta charset="utf-8">
<title>Baking the room light</title>
<script type="importmap">{ "imports": { "three": "/three/build/three.module.js" } }</script>
<pre id="log">Baking…</pre>
<script type="module">
import * as THREE from "three";
import { RoomEnvironment } from "/three/examples/jsm/environments/RoomEnvironment.js";

const log = (s) => (document.getElementById("log").textContent += "\\n" + s);
try {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  const pmrem = new THREE.PMREMGenerator(renderer);
  const full = pmrem.fromScene(new RoomEnvironment(), ${SIGMA}, ${NEAR}, ${FAR}, { size: ${SIZE} });
  const last = full.texture.mipmaps.length - 1;
  const LEVELS = ${LEVELS};
  const first = last - (LEVELS - 1);

  // One pass per kept level, drawn as three draws its own levels (a box seen from inside, a camera per face).
  const camera = new THREE.CubeCamera(1, 10, null);
  const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), null);
  const material = (fragmentShader, uniforms) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader: THREE.ShaderChunk.cube_vert, fragmentShader, side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
  const target = (size) => new THREE.WebGLCubeRenderTarget(size, { type: THREE.FloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const draw = (to, mat) => {
    box.material = mat;
    camera.renderTarget = to;
    camera.activeMipmapLevel = 0;
    camera.update(renderer, box);
  };
  const read = (from) => {
    const size = from.width;
    const faces = [];
    for (let f = 0; f < 6; f++) {
      const px = new Float32Array(size * size * 4);
      renderer.readRenderTargetPixels(from, 0, 0, size, size, px, f);
      faces.push(px);
    }
    return faces;
  };

  // Level k of the small map: where the big one's level is read at "last × s" (s = r(2 − r)), the small one's is
  // read at "(LEVELS − 1) × s". Its last level is the big one's last; each level before it is the big one's levels
  // extended along the line through them, so that blending two neighbours of the small map gives what blending
  // the big one's gave. (For two levels: 5 × level 4 − 4 × level 5.)
  const bake = material(
    "varying vec3 vWorldDirection; uniform samplerCube envMap; uniform float lod;" +
      "void main() { vec3 d = normalize( vWorldDirection ); float lo = floor( lod ); float t = lod - lo;" +
      " gl_FragColor = vec4( mix( textureLod( envMap, d, lo ).rgb, textureLod( envMap, d, lo + 1.0 ).rgb, t ), 1.0 ); }",
    { envMap: { value: full.texture }, lod: { value: 0 } },
  );
  const levels = [];
  for (let k = 0; k < LEVELS; k++) {
    const size = full.width >> (first + k);
    const to = target(size);
    if (k === LEVELS - 1) {
      bake.uniforms.lod.value = last;
      draw(to, bake);
      levels.push({ size, faces: read(to) });
    } else {
      // s for this level in the small map is k / (LEVELS − 1): in the big map that is level last × s, which lies
      // below the levels kept for the first of them. Extended from the two nearest kept levels.
      const at = (last * k) / (LEVELS - 1);
      const a = Math.max(first, Math.min(last - 1, Math.floor(at)));
      // value(at) = level a + (at − a) × (level a+1 − level a), drawn as two passes and combined here.
      bake.uniforms.lod.value = a;
      draw(to, bake);
      const A = read(to);
      bake.uniforms.lod.value = a + 1;
      draw(to, bake);
      const B = read(to);
      const t = at - a;
      levels.push({ size, faces: A.map((face, f) => face.map((v, i) => v + t * (B[f][i] - v))) });
    }
    to.dispose();
  }

  // The small map as the scene will build it, to compare with three's own at the scene's roughnesses.
  const small = new THREE.WebGLCubeRenderTarget(levels[0].size, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter });
  for (const l of levels) small.texture.mipmaps.push({ width: l.size, height: l.size });
  renderer.initRenderTarget(small);
  const gl = renderer.getContext();
  const half = levels.map((l) => l.faces.map((face) => Uint16Array.from(face, (v) => THREE.DataUtils.toHalfFloat(Math.max(-65000, Math.min(65000, v))))));
  renderer.state.bindTexture(gl.TEXTURE_CUBE_MAP, renderer.properties.get(small.texture).__webglTexture);
  levels.forEach((l, k) => half[k].forEach((px, f) => gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, k, 0, 0, l.size, l.size, gl.RGBA, gl.HALF_FLOAT, px)));
  renderer.state.unbindTexture();

  const compare = material(
    "varying vec3 vWorldDirection; uniform samplerCube big; uniform samplerCube small; uniform float s; uniform float bigLast; uniform float smallLast;" +
      "void main() { vec3 d = normalize( vWorldDirection ); vec3 a = textureLod( big, d, bigLast * s ).rgb; vec3 b = textureLod( small, d, smallLast * s ).rgb;" +
      " gl_FragColor = vec4( abs( a - b ), max( a.r, max( a.g, a.b ) ) ); }",
    { big: { value: full.texture }, small: { value: small.texture }, s: { value: 1 }, bigLast: { value: last }, smallLast: { value: LEVELS - 1 } },
  );
  const probe = target(64);
  const check = [];
  for (const r of ${JSON.stringify(ROUGHNESSES)}) {
    compare.uniforms.s.value = r * (2 - r);
    draw(probe, compare);
    let worst = 0;
    let sum = 0;
    let light = 0;
    let n = 0;
    for (const face of read(probe))
      for (let i = 0; i < face.length; i += 4) {
        const e = Math.max(face[i], face[i + 1], face[i + 2]);
        worst = Math.max(worst, e / Math.max(face[i + 3], 1e-3));
        sum += e;
        light += face[i + 3];
        n++;
      }
    check.push({ roughness: r, worst, mean: sum / light });
  }

  const b64 = (u16) => {
    const bytes = new Uint8Array(u16.buffer);
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  };
  // RGB only (alpha is 1), faces +x −x +y −y +z −z in turn.
  const data = levels.map((l, k) => {
    const rgb = new Uint16Array(6 * l.size * l.size * 3);
    half[k].forEach((px, f) => {
      for (let i = 0; i < l.size * l.size; i++) for (let c = 0; c < 3; c++) rgb[(f * l.size * l.size + i) * 3 + c] = px[i * 4 + c];
    });
    return { size: l.size, data: b64(rgb) };
  });
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const body = { revision: THREE.REVISION, last, first, levels: data, check, gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "" };
  await fetch("/done", { method: "POST", body: JSON.stringify(body) });
  log("Done: " + JSON.stringify(check));
} catch (e) {
  log("Failed: " + (e && e.stack ? e.stack : e));
  await fetch("/done", { method: "POST", body: JSON.stringify({ error: String(e && e.stack ? e.stack : e) }) });
}
</script>`;

const TYPES = { ".js": "text/javascript", ".json": "application/json" };

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "POST" && url.pathname === "/done") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.end("ok");
      finish(JSON.parse(body));
    });
    return;
  }
  if (url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
    return;
  }
  if (url.pathname.startsWith("/three/")) {
    const file = normalize(join(three, url.pathname.slice("/three/".length)));
    if (file.startsWith(three) && existsSync(file)) {
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
      createReadStream(file).pipe(res);
      return;
    }
  }
  res.writeHead(404).end();
});

let browser = null;
let profile = null;

function finish(result) {
  browser?.kill();
  server.close();
  if (profile) setTimeout(() => rmSync(profile, { recursive: true, force: true, maxRetries: 5 }), 500).unref?.();
  if (result.error) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }
  const { revision, last, first, levels, check, gpu } = result;
  const lines = [
    "/*",
    " * The 3D scene's room light, baked. Made by scripts/bake-room-light.mjs (see there for what it holds and why):",
    " * do not edit by hand. Bake it again after upgrading three or changing the light.",
    " */",
    "",
    "/** The three revision it was baked with: its prefiltered maps are laid out and read in that revision's way. */",
    `export const ROOM_LIGHT_REVISION = ${JSON.stringify(revision)};`,
    "",
    "/**",
    ` * Levels ${first} to ${last} of three's prefiltered map of the room (${SIZE} px faces, blurred by ${SIGMA}), as a map of their own:`,
    " * face size, and the faces' texels (+x −x +y −y +z −z in turn, RGB half floats, little-endian, base64).",
    " */",
    "export const ROOM_LIGHT: readonly { size: number; data: string }[] = [",
    ...levels.map((l) => `  { size: ${l.size}, data: ${JSON.stringify(l.data)} },`),
    "];",
    "",
  ];
  writeFileSync(out, lines.join("\n"));
  console.log(`Wrote ${out} (three r${revision}${gpu ? `, on ${gpu}` : ""}).`);
  console.log("Against three's own map, per roughness (worst texel, and overall, as a share of the light):");
  for (const c of check)
    console.log(`  ${c.roughness.toFixed(2)}  worst ${(c.worst * 100).toFixed(3)}%  overall ${(c.mean * 100).toFixed(4)}%`);
}

server.listen(0, "127.0.0.1", () => {
  const address = `http://127.0.0.1:${server.address().port}/`;
  const chrome = process.env.CHROME;
  if (!chrome) {
    console.log(`Open ${address} in a browser with WebGL 2 (it writes the file and this stops).`);
    return;
  }
  profile = mkdtempSync(join(tmpdir(), "bake-room-light-"));
  browser = spawn(
    chrome,
    [
      "--headless=new",
      "--use-angle=d3d11",
      "--ignore-gpu-blocklist",
      "--enable-gpu",
      "--no-first-run",
      `--user-data-dir=${profile}`,
      address,
    ],
    { stdio: "ignore" },
  );
});
