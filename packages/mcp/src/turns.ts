/**
 * Turns at something one caller may do at a time. Waiting callers go smallest first, and in the order they came when
 * the same size; `take` resolves with the function that ends the turn.
 */
export class Turns {
  private readonly waiting: { size: number; go: () => void }[] = [];
  private held = false;

  take(size: number): Promise<() => void> {
    return new Promise((resolve) => {
      const go = (): void => {
        this.held = true;
        let ended = false;
        resolve(() => {
          if (ended) return;
          ended = true;
          this.pass();
        });
      };
      if (!this.held) return go();
      const at = this.waiting.findIndex((each) => each.size > size);
      this.waiting.splice(at < 0 ? this.waiting.length : at, 0, { size, go });
    });
  }

  private pass(): void {
    const next = this.waiting.shift();
    if (next) next.go();
    else this.held = false;
  }
}
