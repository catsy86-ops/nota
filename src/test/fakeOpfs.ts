/** Atrapa katalogu OPFS w pamięci — kopie dzienne (`dailySnapshot.ts`) w testach bez przeglądarki. */
const notFound = () => new DOMException("brak", "NotFoundError");

export class FakeDir {
  files = new Map<string, Uint8Array>();
  dirs = new Map<string, FakeDir>();
  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    if (!this.dirs.has(name)) {
      if (!opts?.create) throw notFound();
      this.dirs.set(name, new FakeDir());
    }
    return this.dirs.get(name)!;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    if (!this.files.has(name)) {
      if (!opts?.create) throw notFound();
      this.files.set(name, new Uint8Array());
    }
    return {
      getFile: async () => {
        const b = this.files.get(name);
        if (!b) throw notFound();
        const copy = b.slice();
        return { size: copy.length, arrayBuffer: async () => copy.buffer };
      },
    };
  }
  async removeEntry(name: string) {
    if (!this.files.delete(name)) throw notFound();
  }
  async *keys() {
    for (const k of [...this.files.keys()]) yield k;
  }
}
