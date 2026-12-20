import type { Schema } from "./schema.ts";
/**
 * Checks a value against a JSON Schema, for the part of draft 2020-12 the spec's schema is written in. It is here
 * so the package can check its own schema against its own reader without a dependency; a full validator gives the
 * same answers on this schema. `KEYWORDS` is every keyword it understands: a test fails if the schema uses another.
 */
export declare const KEYWORDS: readonly string[];
export declare function isObject(value: unknown): value is Record<string, unknown>;
export declare function hasType(value: unknown, type: unknown): boolean;
/** The definition a `$ref` of this schema names; every reference in it is to `#/$defs/<name>`. */
export declare function resolve(root: Schema, schema: Schema): Schema;
/**
 * Whether `value` is an object that has every key the form `schema` requires, each required key that is one fixed
 * word or one of a list holding one of them. Of the forms a figure, a part or a solid may take, that picks the one
 * its `type` or its shape names.
 */
export declare function isMeant(value: unknown, schema: Schema): boolean;
/** What is wrong with `value` as an instance of `schema`: nothing when it is valid. */
export declare function checkAgainst(schema: Schema, value: unknown): string[];
