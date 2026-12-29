import { customType } from "drizzle-orm/pg-core";
import { z } from "zod";

/** The packages a game can be drawn as. Anything BGG files under no container family is a `box`. */
export const PACKAGE_SHAPES = [
  "box",
  "rect-tin",
  "round-tin",
  "tube",
  "foil-bag",
  "pouch",
] as const;

/** Where a stored shape came from: BGG's container families, or a hand edit. */
export const PACKAGE_SHAPE_SOURCES = ["bgg", "manual"] as const;

/**
 * Where a stored box size came from: the median of BGG's editions, the category and weight
 * estimate, or a hand edit.
 */
export const BOX_SIZE_SOURCES = ["measured", "estimated", "manual"] as const;

export type PackageShape = (typeof PACKAGE_SHAPES)[number];
export type BoxSizeSource = (typeof BOX_SIZE_SOURCES)[number];

const fractionSchema = z.number().min(0).max(1);
const millimetresSchema = z.number().positive();

/**
 * The widest and narrowest a pouch silhouette may be, width over height. Real pouches sit near 2;
 * the bounds only catch a hand-edit typo such as `18` for `1.8`.
 */
const MIN_POUCH_ASPECT = 0.1;
const MAX_POUCH_ASPECT = 10;

const hangHoleSchema = z.strictObject({
  left: fractionSchema,
  top: fractionSchema,
  right: fractionSchema,
  bottom: fractionSchema,
  circleRadius: z.number().positive(),
  slotRounding: fractionSchema.optional(),
});

const hangTabSchema = z.strictObject({
  url: z.string().min(1),
  // The tab's height as a fraction of the box's: never zero, never taller than the box.
  heightFraction: z.number().positive().max(1),
  widthFraction: fractionSchema.optional(),
  cornerRadius: z.number().min(0).optional(),
  hole: hangHoleSchema.optional(),
});

const pouchOutlineSchema = z.strictObject({
  aspect: z.number().min(MIN_POUCH_ASPECT).max(MAX_POUCH_ASPECT),
  points: z.array(z.tuple([fractionSchema, fractionSchema])).min(3),
});

/**
 * What a shape needs beyond the stored size, all set by hand: a tube's or round tin's diameter
 * and height in millimetres, a rectangular tin's corner radius as a fraction of its shorter front
 * edge, a box's hang tab, and a pouch's cutout artwork and outline. A sync stores none, so params
 * survive a sync only while `package_shape_source` is `manual`.
 */
export const packageShapeParamsSchema = z.strictObject({
  diameter: millimetresSchema.optional(),
  height: millimetresSchema.optional(),
  cornerRadius: z.number().min(0).max(0.5).optional(),
  hangTab: hangTabSchema.optional(),
  cutout: z.string().min(1).optional(),
  outline: pouchOutlineSchema.optional(),
});

export type PackageShapeParams = z.output<typeof packageShapeParamsSchema>;

/**
 * A jsonb column holding `PackageShapeParams`. A write is checked against the schema and throws.
 * A read that does not match reads as null instead, because the column is edited by hand in SQL:
 * a typo there falls back to the shape's defaults rather than failing every page that reads the
 * game.
 */
export const packageShapeParamsColumn = customType<{
  data: PackageShapeParams | null;
  driverData: unknown;
}>({
  dataType() {
    return "jsonb";
  },
  toDriver(params) {
    if (params === null) {
      return null;
    }

    return JSON.stringify(packageShapeParamsSchema.parse(params));
  },
  fromDriver(stored) {
    const parsed = packageShapeParamsSchema.safeParse(stored);

    return parsed.success ? parsed.data : null;
  },
});
