/**
 * Turns at something at most `capacity` callers may do at once. Waiting callers go smallest first, and in the order
 * they came when the same size; `take` resolves with the function that ends the turn.
 */
export class Turns {
    waiting = [];
    held = 0;
    capacity;
    constructor(capacity = 1) {
        this.capacity = capacity;
    }
    take(size) {
        return new Promise((resolve) => {
            const go = () => {
                this.held++;
                let ended = false;
                resolve(() => {
                    if (ended)
                        return;
                    ended = true;
                    this.pass();
                });
            };
            if (this.held < this.capacity)
                return go();
            const at = this.waiting.findIndex((each) => each.size > size);
            this.waiting.splice(at < 0 ? this.waiting.length : at, 0, { size, go });
        });
    }
    pass() {
        this.held--;
        this.waiting.shift()?.go();
    }
}
