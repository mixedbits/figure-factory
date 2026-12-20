/**
 * The closed lists a part chooses its looks from: what it is made of, how it is shaded, what texture lies on it. A
 * spec names one of these; it never carries a colour of its own. Materials are the one palette that is not the
 * theme's: they are the colours of rock, water and tissue, each in the tones a body needs to look lit. Everything
 * else an illustration draws (text, leaders, arrows, the surface) comes from the theme, like any other figure.
 */
/** A colour as hue (degrees), saturation and lightness (percent). */
export type Hsl = readonly [number, number, number];
export declare const SHADE_NAMES: readonly ["round", "soft", "flat", "sphere", "glow"];
export type ShadeName = (typeof SHADE_NAMES)[number];
export declare const TEXTURE_NAMES: readonly ["none", "strata", "stipple", "ripples", "cells", "hatch", "speckle", "bubbles"];
export type TextureName = (typeof TEXTURE_NAMES)[number];
export type Material = {
    colour: Hsl;
    shade: ShadeName;
    texture: TextureName;
    /** Less than 1 for things seen through: glass, vapour, a membrane. */
    alpha: number;
};
/**
 * What a part can be made of. Natural stuff first, then plain colours for anything else. The plain colours sit within
 * a few degrees of hue of the theme's colour of the same name (its rose, amber, green, violet…), softer because they
 * fill large shaded areas, so a "blue" part, a "blue" arrow and a blue card on one page are one blue.
 */
export declare const MATERIALS: {
    readonly rock: Material;
    readonly bedrock: Material;
    readonly soil: Material;
    readonly humus: Material;
    readonly sand: Material;
    readonly clay: Material;
    readonly magma: Material;
    readonly lava: Material;
    readonly fire: Material;
    readonly water: Material;
    readonly ice: Material;
    readonly air: Material;
    readonly cloud: Material;
    readonly ash: Material;
    readonly metal: Material;
    readonly steel: Material;
    readonly glass: Material;
    readonly wood: Material;
    readonly leaf: Material;
    readonly stem: Material;
    readonly tissue: Material;
    readonly muscle: Material;
    readonly bone: Material;
    readonly fat: Material;
    readonly membrane: Material;
    readonly fluid: Material;
    readonly vapour: Material;
    readonly red: Material;
    readonly orange: Material;
    readonly yellow: Material;
    readonly green: Material;
    readonly lime: Material;
    readonly teal: Material;
    readonly cyan: Material;
    readonly blue: Material;
    readonly sky: Material;
    readonly indigo: Material;
    readonly purple: Material;
    readonly pink: Material;
    readonly brown: Material;
    readonly grey: Material;
    readonly white: Material;
    readonly dark: Material;
};
export type MaterialName = keyof typeof MATERIALS;
export declare const MATERIAL_NAMES: MaterialName[];
export type ThemeName = "light" | "dark";
export declare function hslToHex(hue: number, saturation: number, lightness: number): string;
/** The tones one material is drawn in: all the same hue, so a shadow or an outline never reads as grey or black. */
export type Tones = {
    base: string;
    light: string;
    lighter: string;
    shade: string;
    deep: string;
    outline: string;
    hot: string;
};
export declare function tonesOf(colour: Hsl, theme: ThemeName): Tones;
export declare function materialTones(name: MaterialName, theme: ThemeName): Tones;
