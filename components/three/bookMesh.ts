import * as THREE from "three";

/*
 * A hardcover in one draw.
 *
 * A book is built from parts (two boards on hinges, a rounded spine, the page block), each a mesh, each face of them
 * a material of its own: nine draws for a shut book, and as many again where its parts cast its shadow. A shelf
 * shows thirty-odd books at once, so a frame of it was some three hundred draws, and what kept a weak device from
 * keeping up was the count, not the pixels.
 *
 * Here the same book is one mesh with one material. Its geometry is the parts' own, put together once for every
 * book; each vertex says which part it belongs to and what its face wears. The book's material moves the parts
 * to their places (a matrix each, so boards still swing on their hinges and the spine follows them) and picks the
 * face's picture, tint and roughness in the shader. The shading itself is three's, untouched: the book looks as
 * its parts did.
 *
 * The parts are still there, and are drawn in its place whenever the book does what this cannot: lies open to be
 * read, or shows an edition's effect (see BookScene).
 */

/** The case's parts, as the mesh moves them. */
const FRONT = 0;
const BACK = 1;
const SPINE = 2;
const PAGES = 3;

/** What a face wears: its picture, its tint, its roughness (see FRAGMENT_MAP; the roughnesses are the parts' own). */
const COVER = 0;
const SPINE_FACE = 1;
const BACK_FACE = 2;
const PASTEDOWN = 3;
const FLYLEAF = 4;
const FORE_EDGE = 5;
const HEAD_TAIL = 6;
const CLOTH = 7;

/** A book's materials as its parts wear them: the one-draw material shows whatever they show. */
export interface BookSkin {
  cover: THREE.MeshStandardMaterial;
  spine: THREE.MeshStandardMaterial;
  back: THREE.MeshStandardMaterial;
  /** Inside both boards. */
  pastedown: THREE.MeshStandardMaterial;
  /** The page block's first and last faces. */
  flyleaf: THREE.MeshStandardMaterial;
  /** The page block's fore-edge, and its head and tail. */
  foreEdge: THREE.MeshStandardMaterial;
  headTail: THREE.MeshStandardMaterial;
  /** The cloth round the boards' edges. */
  cloth: THREE.MeshStandardMaterial;
}

/** A book's parts, where the scene has put them (each in the book's own space, a board inside its hinge). */
export interface BookParts {
  front: THREE.Object3D;
  hinge: THREE.Object3D;
  back: THREE.Object3D;
  backHinge: THREE.Object3D;
  spine: THREE.Object3D;
  pages: THREE.Object3D;
}

/**
 * The parts' geometries as one: a board ([its edges, +z face, −z face], as BookScene's `mergedBox` groups them)
 * used twice, the spine's half tube, and the page block ([fore-edge, head and tail, first and last faces]).
 * `shut` leaves the page block's first and last faces out (they lie against the boards); `flapping` has them, for
 * a book whose boards swing. The two share their vertices.
 */
export function bookGeometries(board: THREE.BufferGeometry, spine: THREE.BufferGeometry, pages: THREE.BufferGeometry) {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const book: number[] = [];
  const add = (src: THREE.BufferGeometry, range: { start: number; count: number } | null, part: number, surface: number) => {
    const index = src.index!;
    const p = src.getAttribute("position");
    const n = src.getAttribute("normal");
    const t = src.getAttribute("uv");
    const from = range ? range.start : 0;
    const to = range ? range.start + range.count : index.count;
    for (let i = from; i < to; i++) {
      const v = index.getX(i);
      position.push(p.getX(v), p.getY(v), p.getZ(v));
      normal.push(n.getX(v), n.getY(v), n.getZ(v));
      uv.push(t.getX(v), t.getY(v));
      book.push(part, surface);
    }
  };
  const [edges, plusZ, minusZ] = board.groups;
  // The front board's outside is its +z face, the back board's its −z.
  add(board, edges, FRONT, CLOTH);
  add(board, plusZ, FRONT, COVER);
  add(board, minusZ, FRONT, PASTEDOWN);
  add(board, edges, BACK, CLOTH);
  add(board, plusZ, BACK, PASTEDOWN);
  add(board, minusZ, BACK, BACK_FACE);
  add(spine, null, SPINE, SPINE_FACE);
  const [fore, ends, leaves] = pages.groups;
  add(pages, fore, PAGES, FORE_EDGE);
  add(pages, ends, PAGES, HEAD_TAIL);
  const shutCount = position.length / 3;
  add(pages, leaves, PAGES, FLYLEAF);

  const attributes = {
    position: new THREE.Float32BufferAttribute(position, 3),
    normal: new THREE.Float32BufferAttribute(normal, 3),
    uv: new THREE.Float32BufferAttribute(uv, 2),
    aBook: new THREE.Float32BufferAttribute(book, 2),
  };
  const make = (count: number) => {
    const g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) g.setAttribute(name, attribute);
    g.setDrawRange(0, count);
    return g;
  };
  return { shut: make(shutCount), flapping: make(position.length / 3) };
}

const VERTEX_PARS = /* glsl */ `
attribute vec2 aBook;
uniform mat4 uBookPart[ 4 ];
uniform mat3 uBookNormal[ 4 ];
varying float vBookSurface;
`;
const VERTEX_NORMAL = /* glsl */ `
int bookPart = int( aBook.x + 0.5 );
objectNormal = normalize( uBookNormal[ bookPart ] * objectNormal );
vBookSurface = aBook.y;
`;
const VERTEX_POSITION = /* glsl */ `
transformed = ( uBookPart[ bookPart ] * vec4( transformed, 1.0 ) ).xyz;
`;
const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D uBookSpine;
uniform sampler2D uBookBack;
uniform sampler2D uBookPastedown;
uniform sampler2D uBookFlyleaf;
uniform sampler2D uBookForeEdge;
uniform sampler2D uBookHeadTail;
uniform vec3 uBookTint[ 8 ];
varying float vBookSurface;
float bookRoughness = 0.8;
`;
/* The face's own picture: one lookup, whichever it is (the slopes taken outside the branches, so that they are
   real branches and only that picture is read). */
const FRAGMENT_MAP = /* glsl */ `
{
	int bookSurface = int( vBookSurface + 0.5 );
	vec2 bookDx = dFdx( vMapUv );
	vec2 bookDy = dFdy( vMapUv );
	vec4 bookTexel = vec4( 1.0 );
	if ( bookSurface == ${COVER} ) { bookTexel = textureGrad( map, vMapUv, bookDx, bookDy ); bookRoughness = 0.6; }
	else if ( bookSurface == ${SPINE_FACE} ) { bookTexel = textureGrad( uBookSpine, vMapUv, bookDx, bookDy ); bookRoughness = 0.55; }
	else if ( bookSurface == ${BACK_FACE} ) { bookTexel = textureGrad( uBookBack, vMapUv, bookDx, bookDy ); bookRoughness = 0.75; }
	else if ( bookSurface == ${PASTEDOWN} ) { bookTexel = textureGrad( uBookPastedown, vMapUv, bookDx, bookDy ); bookRoughness = 0.88; }
	else if ( bookSurface == ${FLYLEAF} ) { bookTexel = textureGrad( uBookFlyleaf, vMapUv, bookDx, bookDy ); bookRoughness = 0.88; }
	else if ( bookSurface == ${FORE_EDGE} ) { bookTexel = textureGrad( uBookForeEdge, vMapUv, bookDx, bookDy ); bookRoughness = 0.95; }
	else if ( bookSurface == ${HEAD_TAIL} ) { bookTexel = textureGrad( uBookHeadTail, vMapUv, bookDx, bookDy ); bookRoughness = 0.95; }
	diffuseColor *= bookTexel;
	diffuseColor.rgb *= uBookTint[ bookSurface ];
}
`;

interface BookUniforms {
  uBookPart: { value: Float32Array };
  uBookNormal: { value: Float32Array };
  uBookSpine: { value: THREE.Texture | null };
  uBookBack: { value: THREE.Texture | null };
  uBookPastedown: { value: THREE.Texture | null };
  uBookFlyleaf: { value: THREE.Texture | null };
  uBookForeEdge: { value: THREE.Texture | null };
  uBookHeadTail: { value: THREE.Texture | null };
  uBookTint: { value: THREE.Color[] };
}

const m4 = new THREE.Matrix4();
const m3 = new THREE.Matrix3();

/**
 * The one-draw material of a book wearing `skin`. Every book's is the same program; a book's own are its pictures,
 * its tints (the skin's own colours: they follow them) and where its parts are.
 */
export class BookMaterial extends THREE.MeshStandardMaterial {
  private readonly book: BookUniforms;

  constructor(
    private readonly skin: BookSkin,
    private readonly parts: BookParts,
  ) {
    // (White: the tint is the face's. A picture from the start, so the shader is made with one.)
    super({ map: skin.cover.map, color: 0xffffff, metalness: 0 });
    const tint: THREE.Color[] = [];
    tint[COVER] = skin.cover.color;
    tint[SPINE_FACE] = skin.spine.color;
    tint[BACK_FACE] = skin.back.color;
    tint[PASTEDOWN] = skin.pastedown.color;
    tint[FLYLEAF] = skin.flyleaf.color;
    tint[FORE_EDGE] = skin.foreEdge.color;
    tint[HEAD_TAIL] = skin.headTail.color;
    tint[CLOTH] = skin.cloth.color;
    this.book = {
      uBookPart: { value: new Float32Array(64) },
      uBookNormal: { value: new Float32Array(36) },
      uBookSpine: { value: null },
      uBookBack: { value: null },
      uBookPastedown: { value: null },
      uBookFlyleaf: { value: null },
      uBookForeEdge: { value: null },
      uBookHeadTail: { value: null },
      uBookTint: { value: tint },
    };
    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.book);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
        .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_POSITION}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
        .replace("#include <map_fragment>", FRAGMENT_MAP)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = bookRoughness;");
    };
    this.customProgramCacheKey = () => "book-in-one";
    this.sync();
  }

  /** Before it is drawn: the skin's pictures as they are now, the parts where they are now. */
  sync() {
    const { skin, parts, book } = this;
    this.map = skin.cover.map;
    book.uBookSpine.value = skin.spine.map;
    book.uBookBack.value = skin.back.map;
    book.uBookPastedown.value = skin.pastedown.map;
    book.uBookFlyleaf.value = skin.flyleaf.map;
    book.uBookForeEdge.value = skin.foreEdge.map;
    book.uBookHeadTail.value = skin.headTail.map;
    const at = book.uBookPart.value;
    const normals = book.uBookNormal.value;
    m4.multiplyMatrices(parts.hinge.matrix, parts.front.matrix).toArray(at, FRONT * 16);
    m3.getNormalMatrix(m4).toArray(normals, FRONT * 9);
    m4.multiplyMatrices(parts.backHinge.matrix, parts.back.matrix).toArray(at, BACK * 16);
    m3.getNormalMatrix(m4).toArray(normals, BACK * 9);
    parts.spine.matrix.toArray(at, SPINE * 16);
    m3.getNormalMatrix(parts.spine.matrix).toArray(normals, SPINE * 9);
    parts.pages.matrix.toArray(at, PAGES * 16);
    m3.getNormalMatrix(parts.pages.matrix).toArray(normals, PAGES * 9);
  }
}
