// bus.js - tiny event bus. The game says what happened; effects and sound decide how it looks.
export class Bus {
  constructor() { this.handlers = new Map(); }
  on(name, fn) {
    if (!this.handlers.has(name)) this.handlers.set(name, []);
    this.handlers.get(name).push(fn);
    return () => this.off(name, fn);
  }
  off(name, fn) {
    const list = this.handlers.get(name);
    if (list) this.handlers.set(name, list.filter((f) => f !== fn));
  }
  emit(name, data = {}) {
    // effects must never be able to break the match
    for (const fn of this.handlers.get(name) || []) {
      try { fn(data); } catch (error) { console.error(`fx handler for ${name}`, error); }
    }
  }
  clear() { this.handlers.clear(); }
}
