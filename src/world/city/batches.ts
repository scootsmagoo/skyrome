/**
 * BatchPool: the city's static geometry lives in a few dozen THREE.BatchedMesh objects, one per
 * (material, casts-shadow, ground-offset) combination. Every block, street piece, prop or wall
 * segment is one geometry + one instance in the batches of its materials, so the whole city costs
 * one draw call per material (multi-draw), with per-instance frustum culling and per-instance
 * visibility for LOD swaps and distance culling.
 *
 *   const pool = new BatchPool(scene);
 *   const h = pool.addGroup(meshBuilder.build('x'));   // one instance per material mesh
 *   h.setVisible(false); h.dispose();
 *
 * Geometry added once can also be instanced many times (`instance`), which is how street props
 * are scattered.
 *
 * The batches draw with the pool's own copies of the library materials (kept in step with them
 * by `sync`): three.js re-derives a material's program whenever the same material instance
 * alternates between batched and plain meshes in a frame, which the landmarks' plain meshes would
 * otherwise make it do for every shared material every frame. Instances are not depth-sorted
 * (opaque static geometry), and batches whose geometry streamed out shrink again (`trim`).
 */
import * as THREE from 'three';
import { FastCull } from '../../gfx/fastCull';
import { allMaterials } from '../../gfx/materials';
import { freeArray, freeIndex, packNormals } from '../../gfx/release';
import { shareVertices } from '../../gfx/shareVertices';

export interface BatchRef {
  batch: Batch;
  geom: number;
  inst: number;
  /** Vertices and index entries the geometry holds; 0 for an instance of a shared one. */
  verts: number;
  indices: number;
}

/** Index entries to a vertex, to begin with: two triangles to a quad's four corners, a ring's shared. */
const INDEX_RATIO = 2;

/** One BatchedMesh with growable capacity. */
export class Batch {
  readonly mesh: THREE.BatchedMesh;
  private vertCap: number;
  private live = 0;
  private reserved = 0;
  /** The same for the index. */
  private indexCap: number;
  private liveIndex = 0;
  private reservedIndex = 0;
  /** Geometry ids shared by many instances (props), keyed by the caller. */
  readonly shared = new Map<string, { geom: number; verts: number; sphere: THREE.Sphere }>();
  /**
   * The stored world spheres of the instances, which the per-instance frustum cull walks instead of
   * three.js's matrix-and-sphere maths (gfx/fastCull.ts). Instances never move after they are placed.
   */
  readonly cull: FastCull;
  private readonly _sphere = new THREE.Sphere();
  /** Family of geometry (BatchPool.get) and whether the batch casts shadows when allowed to. */
  tag = '';
  shadowCaster = false;
  /** Every instance carries a colour that multiplies the material's (set before anything is added). */
  tinted = false;

  private readonly initialCap: number;

  constructor(material: THREE.Material, castShadow: boolean, name: string, verts = 8192, instances = 64, private readonly growth = 1.25) {
    this.vertCap = verts;
    this.initialCap = verts;
    this.indexCap = verts * INDEX_RATIO;
    this.mesh = new THREE.BatchedMesh(instances, verts, this.indexCap, material);
    this.mesh.name = name;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    // Culled per instance; the batch's own bounding sphere would go stale as geometry streams in.
    this.mesh.frustumCulled = false;
    // Opaque static geometry: sorting every instance every pass costs more than the overdraw saves.
    this.mesh.sortObjects = false;
    // Never moves (instances carry their own matrices): no per-frame matrix work (gfx/freeze.ts).
    this.mesh.matrixAutoUpdate = false;
    this.cull = new FastCull(this.mesh);
    this.cull.install();
  }

  /** Remember an instance's world sphere (`local` is its geometry's, `matrix` its placement). */
  private track(inst: number, local: THREE.Sphere, matrix?: THREE.Matrix4) {
    const s = this._sphere.copy(local);
    if (matrix) s.applyMatrix4(matrix);
    this.cull.setSphere(inst, s.center.x, s.center.y, s.center.z, s.radius);
  }

  /**
   * Give memory back when most of the capacity is unused (geometry streamed out): compact and
   * shrink to 1.25 × the live size. Returns true when it did (a copy of the live data).
   */
  trim(): boolean {
    if (this.finished || this.vertCap <= this.initialCap * 2 || this.live > this.vertCap * 0.6) return false;
    this.compact();
    this.resize(Math.max(this.initialCap, Math.ceil(this.live * 1.35)), Math.max(this.initialCap * INDEX_RATIO, Math.ceil(this.liveIndex * 1.35)));
    return true;
  }

  get liveVertices() {
    return this.live;
  }

  get capacity() {
    return this.vertCap;
  }

  private compact() {
    this.mesh.optimize();
    this.reserved = this.live;
    this.reservedIndex = this.liveIndex;
  }

  private resize(verts: number, indices: number) {
    this.mesh.setGeometrySize(verts, indices);
    this.vertCap = verts;
    this.indexCap = indices;
  }

  /** Room for `n` more vertices and `k` more index entries. */
  private ensure(n: number, k: number) {
    const fits = () => this.mesh.unusedVertexCount >= n && this.mesh.unusedIndexCount >= k;
    if (fits()) return;
    // Compact first if a lot of space is held by deleted geometry.
    if (this.reserved - this.live > this.vertCap * 0.2 || this.reservedIndex - this.liveIndex > this.indexCap * 0.2) {
      this.compact();
      if (fits()) return;
    }
    // Grow by a quarter (memory matters more than the occasional copy: the arrays stay in JS for
    // updates, and `trim` gives capacity back when the geometry streams out again).
    this.compact();
    const grow = (cap: number, need: number) => (cap >= need ? cap : Math.ceil(Math.max(cap, need) * this.growth));
    this.resize(grow(this.vertCap, this.live + n), grow(this.indexCap, this.liveIndex + k));
  }

  /** Ready `geometry` for the batch and put it in: normals as bytes, repeated vertices shared. */
  private intake(geometry: THREE.BufferGeometry): { geom: number; verts: number; indices: number } {
    packNormals(geometry);
    shareVertices(geometry);
    const verts = geometry.getAttribute('position').count;
    const indices = geometry.index!.count;
    this.ensure(verts, indices);
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const geom = this.mesh.addGeometry(geometry);
    this.live += verts;
    this.reserved += verts;
    this.liveIndex += indices;
    this.reservedIndex += indices;
    return { geom, verts, indices };
  }

  private ensureInstances(k = 1) {
    const m = this.mesh;
    if (m.instanceCount + k <= m.maxInstanceCount) return;
    m.setInstanceCount(Math.max(m.maxInstanceCount * 2, m.instanceCount + k));
  }

  /**
   * Add a geometry with one instance (identity matrix: the geometry is in world space). The batch takes the
   * geometry over: its normals are repacked to bytes in place (every caller disposes or discards it after).
   */
  add(geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4, tint: THREE.Color = WHITE): BatchRef {
    const { geom, verts, indices } = this.intake(geometry);
    this.ensureInstances();
    const inst = this.mesh.addInstance(geom);
    if (matrix) this.mesh.setMatrixAt(inst, matrix);
    if (this.tinted) this.mesh.setColorAt(inst, tint); // always: ids are used again
    this.track(inst, geometry.boundingSphere!, matrix);
    return { batch: this, geom, inst, verts, indices };
  }

  /** Instance a shared geometry (added once under `key`). */
  instance(key: string, make: () => THREE.BufferGeometry, matrix: THREE.Matrix4): BatchRef {
    const s = this.sharedShape(key, make);
    this.ensureInstances();
    const inst = this.mesh.addInstance(s.geom);
    this.mesh.setMatrixAt(inst, matrix);
    if (this.tinted) this.mesh.setColorAt(inst, WHITE);
    this.track(inst, s.sphere, matrix);
    return { batch: this, geom: s.geom, inst, verts: 0, indices: 0 };
  }

  /** Add a geometry that instances may use later (`place`), e.g. an LOD twin; returns its id. Takes the geometry over (normals packed in place). */
  addGeometry(geometry: THREE.BufferGeometry): number {
    return this.intake(geometry).geom;
  }

  /** The id of a shape shared by many instances (made once under `key`; see `instance`). */
  shape(key: string, make: () => THREE.BufferGeometry): number {
    return this.sharedShape(key, make).geom;
  }

  private sharedShape(key: string, make: () => THREE.BufferGeometry) {
    let s = this.shared.get(key);
    if (!s) {
      const g = make();
      const { geom, verts } = this.intake(g);
      s = { geom, verts, sphere: g.boundingSphere!.clone() };
      this.shared.set(key, s);
    }
    return s;
  }

  /** One more instance of a geometry already in the batch (`sphere`: that geometry's bounds). */
  place(geom: number, matrix: THREE.Matrix4, sphere: THREE.Sphere): BatchRef {
    this.ensureInstances();
    const inst = this.mesh.addInstance(geom);
    this.mesh.setMatrixAt(inst, matrix);
    if (this.tinted) this.mesh.setColorAt(inst, WHITE);
    this.track(inst, sphere, matrix);
    return { batch: this, geom, inst, verts: 0, indices: 0 };
  }

  /**
   * For a batch that is finished (nothing more will be added, moved or removed): shrink the
   * buffers to the live size and let the vertex arrays go once uploaded, like a static mesh
   * (gfx/release). `trim`, `ensure` and every add must not be used afterwards. The freed arrays
   * cannot be uploaded again: a batch must not get `needsUpdate` set, and after a WebGL
   * context loss it would upload nothing (the game has no context-loss handler; like any static
   * mesh released by gfx/release, it needs a reload).
   */
  finish(slack = 1) {
    if (this.live < this.vertCap * slack || this.liveIndex < this.indexCap * slack) {
      this.compact();
      this.resize(Math.max(1, this.live), Math.max(1, this.liveIndex));
    }
    // Per-geometry bounds are made on first use from the vertex arrays: make them all now.
    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();
    // Walk the whole id range (an inactive id returns null but later ids may be live).
    for (let id = 0, n = (this.mesh as unknown as { _geometryCount: number })._geometryCount; id < n; id++) {
      if (this.mesh.getBoundingBoxAt(id, box) !== null) this.mesh.getBoundingSphereAt(id, sphere);
    }
    for (const a of Object.values(this.mesh.geometry.attributes)) (a as THREE.BufferAttribute).onUpload(freeArray);
    this.mesh.geometry.index?.onUpload(freeIndex);
    this.finished = true;
  }

  finished = false;

  remove(ref: BatchRef) {
    if (ref.verts > 0) {
      this.mesh.deleteGeometry(ref.geom); // also deletes its instance
      this.live -= ref.verts;
      this.liveIndex -= ref.indices;
    } else {
      this.mesh.deleteInstance(ref.inst);
    }
  }
}

export interface PoolOptions {
  /** Initial vertex capacity per batch. */
  verts?: number;
  /** Capacity growth factor when a batch fills (default 1.25). */
  growth?: number;
  /** Name of the pool's group and prefix of its batches' names (default 'city'). */
  name?: string;
  /** Give back unused capacity now and then (default true; a finished pool must not). */
  trim?: boolean;
  /** Starting capacity for a batch by its name, when known (else `verts`). */
  presize?: (name: string) => number | undefined;
  /** Its ground batches are street paving: worn edges, earth in the joints (shaderPatch SK_EDGE). */
  streetEdge?: boolean;
  /**
   * Generations: a batch with this many live vertices is retired (it stays in the scene, but gets no
   * more geometry) and the next `get` for its key starts a new one. The caller finishes and uploads the
   * retired ones (`takeRetired`), so only the current generation's arrays are alive. Landmarks on phones.
   */
  maxLive?: number;
  /**
   * Materials whose instances may each have a colour (`addGroup`'s `tint`). All batches of such a
   * material carry the colours, so its program never flips between draws.
   */
  tinted?: ReadonlySet<string>;
}

/** A set of instances added together (a block level, a street piece…), toggled and removed as one. */
export class BatchHandle {
  visible = true;
  constructor(readonly refs: BatchRef[]) {}

  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    for (const r of this.refs) r.batch.mesh.setVisibleAt(r.inst, v);
  }

  dispose() {
    for (const r of this.refs) r.batch.remove(r);
    this.refs.length = 0;
  }

  get vertexCount() {
    let n = 0;
    for (const r of this.refs) n += r.verts;
    return n;
  }
}

export class BatchPool {
  readonly group = new THREE.Group();
  private batches = new Map<string, Batch>();
  /** The pool's copies of library materials, keyed by source uuid (+ ':off' for the offset copy). */
  private copies = new Map<string, { src: THREE.Material; copy: THREE.Material; version: number; offset: boolean }>();
  private trimAt = 0;

  constructor(parent: THREE.Object3D, private readonly opts: PoolOptions = {}) {
    this.group.name = opts.name ? `${opts.name}:batches` : 'city:batches';
    this.group.matrixAutoUpdate = false; // at the origin for good, like its batches
    parent.add(this.group);
  }

  /**
   * The batch for a material. `tag` keeps a family of geometry in batches of its own (the mid
   * level's, whose shadows the streamer can switch off as a whole, see `setShadows`).
   */
  get(material: THREE.Material, castShadow: boolean, offset = false, tag = ''): Batch {
    const key = `${material.uuid}|${castShadow ? 1 : 0}|${offset ? 1 : 0}|${tag}`;
    let b = this.batches.get(key);
    if (b && this.opts.maxLive && b.liveVertices >= this.opts.maxLive) {
      this.retired.push(b);
      this.batches.delete(key);
      b = undefined;
    }
    if (!b) {
      const name = `${this.opts.name ?? 'city'}:${material.name || 'mat'}${castShadow ? '' : ':ns'}${offset ? ':off' : ''}${tag ? `:${tag}` : ''}`;
      b = new Batch(this.own(material, offset), castShadow, name, this.opts.presize?.(name) ?? this.opts.verts, 64, this.opts.growth);
      b.tag = tag;
      b.shadowCaster = castShadow;
      b.tinted = !!this.opts.tinted?.has(material.name);
      if (castShadow && this.shadowsOff.has(tag)) b.mesh.castShadow = false;
      this.batches.set(key, b);
      this.group.add(b.mesh);
    }
    return b;
  }

  private shadowsOff = new Set<string>();
  private retired: Batch[] = [];

  /** The batches retired since the last call (see `PoolOptions.maxLive`); the caller owns them from here. */
  takeRetired(): Batch[] {
    const r = this.retired;
    this.retired = [];
    return r;
  }

  /** Switch the shadows of every shadow-casting batch of a tag on or off. */
  setShadows(tag: string, on: boolean) {
    if (on) this.shadowsOff.delete(tag);
    else this.shadowsOff.add(tag);
    for (const b of this.batches.values()) if (b.tag === tag && b.shadowCaster) b.mesh.castShadow = on;
  }

  /**
   * The material a batch draws with: for a library material, the pool's copy (with the polygon
   * offset baked in for ground batches); the city's own materials (far massing, torch flames) as
   * they are.
   */
  private own(src: THREE.Material, offset: boolean): THREE.Material {
    const library = allMaterials().get(src.name as never) === src;
    if (!library) {
      // The city's own materials (far massing, torch flames) are drawn by the pool only.
      if (offset) Object.assign(src, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
      return src;
    }
    const key = `${src.uuid}${offset ? ':off' : ''}`;
    let c = this.copies.get(key);
    if (!c) {
      c = { src, copy: copyMaterial(src, offset, this.opts.streetEdge), version: src.version, offset };
      this.copies.set(key, c);
    }
    return c.copy;
  }

  /**
   * Keep the copies in step with their library materials (textures arrive after creation, quality
   * settings change maps), and now and then give unused batch capacity back. Call once a frame.
   */
  sync() {
    for (const c of this.copies.values()) {
      if (c.src.version === c.version) continue;
      c.version = c.src.version;
      refreshCopy(c.copy, c.src, c.offset, this.opts.streetEdge);
    }
    // Every second, batches holding mostly dead capacity, ≤ ~400k live vertices copied per round.
    if (this.opts.trim !== false && ++this.trimAt % 60 === 0) {
      let copied = 0;
      for (const b of this.batches.values()) {
        if (copied > 400_000) break;
        if (b.trim()) copied += b.liveVertices;
      }
    }
  }

  /** Add every mesh of a MeshBuilder-built group (world-space geometry) as one instance each. */
  addGroup(group: THREE.Object3D, opts: { offset?: boolean | ((material: THREE.Material) => boolean); shadows?: boolean; tag?: string; tint?: (material: string) => THREE.Color | undefined } = {}): BatchHandle {
    const refs: BatchRef[] = [];
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
      const off = typeof opts.offset === 'function' ? opts.offset(mat) : !!opts.offset;
      const batch = this.get(mat, mesh.castShadow && opts.shadows !== false, off, opts.tag);
      const g = mesh.geometry;
      if (!g.getAttribute('position')?.count) return;
      const im = mesh as THREE.InstancedMesh;
      if (im.isInstancedMesh) {
        // Instanced parts (e.g. kit columns): one batch instance per instance matrix.
        const key = `${g.uuid}`;
        const m = new THREE.Matrix4();
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m);
          refs.push(batch.instance(key, () => g, mesh.matrixWorld.clone().multiply(m)));
        }
        return;
      }
      const isIdentity = mesh.matrixWorld.equals(IDENTITY);
      refs.push(batch.add(g, isIdentity ? undefined : mesh.matrixWorld, opts.tint?.(mat.name)));
    });
    // The batches copied the data: free the builder's geometry.
    group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    return new BatchHandle(refs);
  }

  /** Wrap refs added straight to a batch as one handle. */
  handle(refs: BatchRef[]): BatchHandle {
    return new BatchHandle(refs);
  }

  all(): Batch[] {
    return [...this.batches.values()];
  }

  /** Vertex counts (live) per batch, for debugging. */
  stats() {
    let verts = 0, cap = 0, inst = 0;
    for (const b of this.batches.values()) {
      verts += b.liveVertices;
      cap += b.capacity;
      inst += b.mesh.instanceCount;
    }
    return { batches: this.batches.size, verts, cap, instances: inst };
  }
}

const IDENTITY = new THREE.Matrix4();
const WHITE = new THREE.Color(1, 1, 1);

/** A copy of a library material, shader patch included (three's copy() drops it). */
function copyMaterial(src: THREE.Material, offset: boolean, streetEdge = false): THREE.Material {
  const m = src.clone();
  refreshCopy(m, src, offset, streetEdge);
  return m;
}

function refreshCopy(m: THREE.Material, src: THREE.Material, offset: boolean, streetEdge = false) {
  m.copy(src);
  const s = src as THREE.Material & { defines?: Record<string, unknown> };
  (m as THREE.Material & { defines?: Record<string, unknown> }).defines = s.defines ? { ...s.defines } : undefined;
  m.onBeforeCompile = src.onBeforeCompile;
  m.customProgramCacheKey = src.customProgramCacheKey;
  m.userData = src.userData;
  // Street paving runs out into the earth (shaderPatch SK_EDGE); a landmark's courts, a few centimetres up, stay clean.
  if (streetEdge && offset && src.userData.skEdge) Object.assign((m as THREE.MeshStandardMaterial).defines ??= {}, { SK_EDGE: src.userData.skEdge });
  // Ground-hugging batches draw a little toward the camera, so they never fight the terrain.
  m.polygonOffset = offset;
  m.polygonOffsetFactor = offset ? -1 : 0;
  m.polygonOffsetUnits = offset ? -4 : 0;
  m.needsUpdate = true;
}

