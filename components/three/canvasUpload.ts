import * as THREE from "three";

/**
 * Canvases as the scene's textures, by the quick way in.
 *
 * The materials want sRGB textures, and a canvas the browser drew on the GPU does not go into one directly: Chrome
 * reads it back to the CPU, converts it and uploads it again, all on the GPU process's main thread, which shows no
 * frame meanwhile (6 ms for a spine, 35 ms for a 686x1024 cover, 120 ms for a 1365x2048 one, measured). Into a plain
 * texture it is a copy on the GPU. So a canvas goes into a plain texture first, and a shader writes that one into
 * the sRGB texture: a tenth of the time, the same texels to the bit (measured, mipmaps included) and nothing else
 * changed. three.js does as much for video, for the same reason.
 *
 * A texture made here is a render target's: it keeps its canvas (`canvasOf`), is painted again with `repaint`
 * (not `needsUpdate`), and is freed with its own `dispose()`.
 *
 * It is filled at once, where it is made, and not, as three fills its own, in the frame that first draws it. The
 * cost that stays on the page's thread (flushing the canvas's drawing, about a millisecond) then falls where the
 * canvas was drawn, and the frame that first shows a row of books has nothing left to upload. So make one in the
 * canvas work's turn between frames (BookScene's `turn`), not in a frame that animates.
 */
export class CanvasUploads {
  private readonly live = new Map<THREE.Texture, Upload>();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    if (warmed.has(renderer)) return;
    warmed.add(renderer);
    // The shader, compiled ahead and off the main thread: as drawn into a render target (hence the 1x1 one), which
    // is a different program from the same shader drawn to the screen.
    const probe = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace, depthBuffer: false });
    this.into(probe, () => void renderer.compileAsync(scene, camera).then(() => probe.dispose()));
  }

  /** `canvas` as an sRGB texture, mipmapped. */
  make(canvas: HTMLCanvasElement, anisotropy = 1): THREE.Texture {
    const target = new THREE.WebGLRenderTarget(canvas.width, canvas.height, {
      colorSpace: THREE.SRGBColorSpace,
      minFilter: THREE.LinearMipmapLinearFilter,
      anisotropy,
      depthBuffer: false,
    });
    const texture = target.texture;
    const upload = { target, canvas };
    this.live.set(texture, upload);
    texture.addEventListener("dispose", () => {
      if (this.live.delete(texture)) target.dispose();
    });
    this.write(upload);
    return texture;
  }

  /** `texture` showing `canvas` from now on (any texture: one of these is written again, another re-uploads). */
  repaint(texture: THREE.Texture, canvas: HTMLCanvasElement) {
    const upload = this.live.get(texture);
    if (!upload) {
      texture.image = canvas;
      texture.needsUpdate = true;
      return;
    }
    upload.canvas = canvas;
    if (upload.target.width !== canvas.width || upload.target.height !== canvas.height) upload.target.setSize(canvas.width, canvas.height);
    this.write(upload);
  }

  /** The canvas `texture` was made from (or last painted with), if it is one of these or a canvas texture. */
  canvasOf(texture: THREE.Texture): HTMLCanvasElement | null {
    const image: unknown = this.live.get(texture)?.canvas ?? texture.image;
    return image instanceof HTMLCanvasElement ? image : null;
  }

  /** After the context came back: three re-uploads what it uploaded itself, and these were drawn. */
  restore() {
    for (const upload of this.live.values()) this.write(upload);
  }

  dispose() {
    for (const texture of [...this.live.keys()]) texture.dispose();
  }

  private write({ target, canvas }: Upload) {
    const plain = new THREE.CanvasTexture(canvas);
    plain.generateMipmaps = false;
    plain.minFilter = plain.magFilter = THREE.NearestFilter;
    material.uniforms.plain.value = plain;
    // (Mipmaps: asked for once the target exists, so that making it does not mipmap an empty texture first.)
    target.texture.generateMipmaps = false;
    this.into(target, () => {
      target.texture.generateMipmaps = true;
      this.renderer.render(scene, camera);
    });
    material.uniforms.plain.value = null;
    plain.dispose();
  }

  /** `draw` with `target` as the render target, and the one before it back afterwards. */
  private into(target: THREE.WebGLRenderTarget, draw: () => void) {
    const r = this.renderer;
    const was = r.getRenderTarget();
    const face = r.getActiveCubeFace();
    const level = r.getActiveMipmapLevel();
    r.setRenderTarget(target);
    draw();
    r.setRenderTarget(was, face, level);
  }
}

interface Upload {
  target: THREE.WebGLRenderTarget;
  canvas: HTMLCanvasElement;
}

const warmed = new WeakSet<THREE.WebGLRenderer>();

/* One triangle over the whole target, each of its texels the plain texture's own (same size, nearest), taken from
   sRGB to linear: the sRGB target stores it back as sRGB, which gives the canvas's bytes again. */
const material = new THREE.ShaderMaterial({
  uniforms: { plain: { value: null as THREE.Texture | null } },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D plain;
varying vec2 vUv;
void main() {
	vec4 texel = texture2D( plain, vUv );
	vec3 rgb = mix( pow( texel.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texel.rgb * 0.0773993808, vec3( lessThanEqual( texel.rgb, vec3( 0.04045 ) ) ) );
	gl_FragColor = vec4( rgb, texel.a );
}`,
  blending: THREE.NoBlending,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
});
const triangle = new THREE.BufferGeometry();
triangle.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
triangle.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const mesh = new THREE.Mesh(triangle, material);
mesh.frustumCulled = false;
const scene = new THREE.Scene();
scene.add(mesh);
const camera = new THREE.Camera();
