export declare function setPrinting(on: boolean): void;
export declare function printing(): boolean;
/**
 * Something outlined in the colour of the page so that what is behind it stops short: its outline first and the
 * thing itself over it. On screen that is one element with `paint-order`; on paper it is two, in that order.
 * `open` is the element up to its paint (`<text x="…"`), `close` what follows (`>label</text>`).
 */
export declare function outlined(open: string, outline: string, fill: string, close: string): string;
