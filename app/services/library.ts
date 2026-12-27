import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";

import carolOfTheBells from "#app/songs/carol-of-the-bells.mid?url";
import korobeiniki from "#app/songs/korobeiniki.mid?url";
import { parseSong, type Song, UnreadableMidiError } from "#utils/song.ts";
import { type Upload, uploadStore } from "#utils/upload-store.ts";

export interface LibraryEntry {
  id: string;
  song: Song;
  isUpload: boolean;
}

const BUILT_IN = [
  { id: "carol-of-the-bells", title: "Carol of the Bells", url: carolOfTheBells },
  { id: "korobeiniki", title: "Korobeiniki (Tetris theme)", url: korobeiniki },
];

export default class LibraryService extends Service {
  @tracked entries: readonly LibraryEntry[] = [];

  /** One message for each file that could not be added */
  @tracked problems: readonly string[] = [];

  #loading: Promise<void> | undefined;

  load() {
    return (this.#loading ??= this.#load());
  }

  find(id: string) {
    return this.entries.find((entry) => entry.id === id);
  }

  /** Returns the songs that could be added */
  add = async (files: File[]) => {
    const problems: string[] = [];
    const added: LibraryEntry[] = [];

    this.problems = [];

    for (const file of files) {
      const upload: Upload = {
        id: crypto.randomUUID(),
        fileName: file.name,
        addedAt: Date.now(),
        bytes: new Uint8Array(await file.arrayBuffer()),
      };

      try {
        const entry = toEntry(upload);

        added.push(entry);
        this.entries = [...this.entries, entry];
      } catch (error) {
        if (!(error instanceof UnreadableMidiError)) throw error;

        problems.push(`${file.name}: ${error.message}`);
        continue;
      }

      try {
        await uploadStore.add(upload);
      } catch {
        problems.push(`${file.name}: The browser could not save it, so it is gone after a reload.`);
      }
    }

    this.problems = problems;

    return added;
  };

  remove = async (id: string) => {
    this.entries = this.entries.filter((entry) => entry.id !== id);
    await uploadStore.remove(id);
  };

  dismissProblems = () => {
    this.problems = [];
  };

  async #load() {
    const builtIn = await Promise.all(
      BUILT_IN.map(async ({ id, title, url }) => {
        const response = await fetch(url);

        if (!response.ok) throw new Error(`Could not load ${title}`);

        const bytes = new Uint8Array(await response.arrayBuffer());

        return { id, song: parseSong(bytes, title), isUpload: false };
      }),
    );

    this.entries = [...builtIn, ...(await this.#loadUploads())];
  }

  async #loadUploads() {
    let uploads: Upload[];

    try {
      uploads = await uploadStore.all();
    } catch {
      // private windows can have no storage: the built-in songs still work
      return [];
    }

    return uploads
      .sort((a, b) => a.addedAt - b.addedAt)
      .flatMap((upload) => {
        try {
          return [toEntry(upload)];
        } catch {
          // a newer version of the parser can refuse an old file, and the rest must still load
          return [];
        }
      });
  }
}

function toEntry(upload: Upload): LibraryEntry {
  const title = upload.fileName.replace(/\.(mid|midi|kar)$/i, "");

  return { id: upload.id, song: parseSong(upload.bytes, title), isUpload: true };
}

declare module "@ember/service" {
  interface Registry {
    library: LibraryService;
  }
}
