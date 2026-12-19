import * as THREE from "three";
import { ROOM_LIGHT, ROOM_LIGHT_REVISION } from "./roomLight";

/** 1.0 as a half float. */
const HALF_ONE = 0x3c00;

let texels: Uint16Array[][] | null = null;

/** The baked levels as RGBA half floats, a face at a time (decoded once, kept for scenes made later). */
function decoded() {
  texels ??= ROOM_LIGHT.map(({ size, data }) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const rgb = new Uint16Array(bytes.buffer);
    const n = size * size;
    return Array.from({ length: 6 }, (_, face) => {
      const px = new Uint16Array(n * 4);
      for (let i = 0; i < n; i++) {
        const from = (face * n + i) * 3;
        px[i * 4] = rgb[from];
        px[i * 4 + 1] = rgb[from + 1];
        px[i * 4 + 2] = rgb[from + 2];
        px[i * 4 + 3] = HALF_ONE;
      }
      return px;
    });
  });
  return texels;
}

/**
 * The light of a small studio room from all round the books (soft reflections, fuller shading), ready-made: what
 * three's PMREMGenerator makes of its RoomEnvironment, baked by scripts/bake-room-light.mjs and uploaded here as it
 * is. Making it in the browser compiled five shaders and drew some forty passes before the first book could be
 * drawn, each time a scene started (a second on a laptop, several on a weak phone).
 *
 * It is a render target shaped as the generator's own (a cube whose levels three reads by roughness), holding only
 * the two roughest levels: every material here is rough (0.55 and up). A shinier one needs more levels baked.
 * Lost with the GPU's context: make it again then.
 */
export function roomLight(renderer: THREE.WebGLRenderer): THREE.WebGLCubeRenderTarget {
  if (process.env.NODE_ENV !== "production" && THREE.REVISION !== ROOM_LIGHT_REVISION) {
    console.warn(
      `The room light was baked with three r${ROOM_LIGHT_REVISION}; this is r${THREE.REVISION}. Run scripts/bake-room-light.mjs again.`,
    );
  }
  const target = new THREE.WebGLCubeRenderTarget(ROOM_LIGHT[0].size, {
    type: THREE.HalfFloatType,
    colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
  // (As PMREMGenerator marks its own: the levels it holds, and that they are prefiltered.)
  const texture = target.texture as THREE.CubeTexture & { isPMREMTexture?: boolean };
  for (const { size } of ROOM_LIGHT) (texture.mipmaps as unknown[]).push({ width: size, height: size });
  texture.name = "PMREM";
  texture.isPMREMTexture = true;
  renderer.initRenderTarget(target);

  // (three draws with WebGL 2 only.)
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { __webglTexture } = renderer.properties.get(texture) as { __webglTexture: WebGLTexture };
  renderer.state.bindTexture(gl.TEXTURE_CUBE_MAP, __webglTexture);
  renderer.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  renderer.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  renderer.state.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  decoded().forEach((faces, level) => {
    const { size } = ROOM_LIGHT[level];
    faces.forEach((px, face) =>
      gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, level, 0, 0, size, size, gl.RGBA, gl.HALF_FLOAT, px),
    );
  });
  renderer.state.unbindTexture();
  return target;
}
