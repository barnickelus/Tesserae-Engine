/**
 * BrushMark: the painted primitive, the tessera's counterpart.
 *
 * A mark is held to a point on a surface, so it rides with its object and
 * holds still while the camera moves. Every frame it is repainted from the
 * picture it stands in for. One mark carries all of a painter's decisions for
 * one touch of the brush.
 *
 * The fields split in two:
 *   - placed: chosen once, per mark, from the style and a seed (where it sits,
 *     how big, how the brush is set);
 *   - read: filled each frame from the picture under it (colour, tone, the edge
 *     it is near, focus).
 * The kit packs a mark into six vec4 instance attributes; see
 * docs/brush-mark.md for the layout and the rules in ./brush.ts.
 */
import type { RGB, Vec3 } from './optics';

export interface BrushMark {
  // ---- where it sits (placed) ----
  /** Point on its surface, in its carrier's space. */
  anchor: Vec3;
  /** Surface normal there. */
  normal: Vec3;
  /** The surface's flow there (unit tangent): which way the form runs. */
  flow: Vec3;
  /** Painting pass, 0 (block-in) to 4 (highlights). Later passes lie on top. */
  layer: number;
  /** Per-mark random seed, 0–1. */
  seed: number;

  // ---- the brush (placed) ----
  /** Stroke length and width, in the carrier's units. */
  length: number;
  width: number;
  /** Bend of the stroke, −1 to 1 (a share of its length). */
  curve: number;
  /** Brush speed, 0–1: slow is blunt and loaded; fast tapers and runs dry. */
  speed: number;
  /** Bristle coarseness, 0–1: smooth sable to stiff hog. */
  texture: number;
  /** Paint thickness, 0–1, before value scales it (fatOverLean). */
  impasto: number;
  /** 0 a continuous stroke … 1 a row of separate dabs. */
  stipple: number;
  /** Optical blend: how far the colour splits from its neighbour's (opticalPair). */
  blend: number;
  /** Edge control, 0 found (sharp) … 1 lost (soft). */
  edge: number;
  /** Tone: a value shift in stops (−: darker, +: lighter). */
  tone: number;
  /** Opacity, 0 glaze … 1 opaque, before value scales it (leanDarks). */
  opacity: number;

  // ---- what the picture gives it (read, each frame) ----
  /** Linear colour of the picture under the mark, pre-filtered to its size. */
  color?: RGB;
  /** Luminance contrast of the picture across the mark (0 flat … 1 hard edge). */
  contrast?: number;
  /** Lens blur at its depth, in pixels. */
  cocPx?: number;
}

/** The painting passes, bottom to top. */
export enum BrushLayer {
  /** Big, dark, loose: the whole canvas blocked in, anchored to the screen. */
  BlockIn = 0,
  /** The masses of each form, on its surface. */
  Masses = 1,
  /** The modelling: planes turning from light to shade. */
  Modelling = 2,
  /** Small marks, only where the picture has an edge or detail. */
  Detail = 3,
  /** Thick lights, only where the picture is brighter than around it. */
  Accents = 4,
}
