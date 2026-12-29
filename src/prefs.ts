import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
// Only deselected models are stored, so models added to the account later start selected.
export type Prefs = {
  read(): Promise<string[]>;
  write(hidden: string[]): Promise<void>;
};
export function hiddenList(value: unknown): string[] | undefined {
  if (
    !Array.isArray(value) ||
    value.length > 500 ||
    !value.every((v) => typeof v === "string" && v && v.length <= 200)
  )
    return;
  return [...new Set<string>(value)];
}
export function memoryPrefs(): Prefs {
  let saved: string[] = [];
  return {
    read: async () => saved,
    write: async (hidden) => {
      saved = hidden;
    },
  };
}
export function filePrefs(dir: string): Prefs {
  const path = join(dir, "models.json");
  return {
    async read() {
      let text;
      try {
        text = await readFile(path, "utf8");
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw e;
      }
      const hidden = hiddenList(JSON.parse(text)?.hidden);
      if (!hidden) throw Error("invalid model preferences");
      return hidden;
    },
    async write(hidden) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const temp = path + "." + process.pid + ".tmp";
      await writeFile(temp, JSON.stringify({ hidden }) + "\n", { mode: 0o600 });
      await rename(temp, path);
    },
  };
}
