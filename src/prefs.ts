import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
// Only deselected models are stored, so models added to the account later start selected.
export type Choices = { hidden: string[]; search: boolean; fast: boolean };
const defaults: Choices = { hidden: [], search: false, fast: false };
export type Prefs = {
  read(): Promise<Choices>;
  write(choices: Choices): Promise<void>;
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
  let saved = defaults;
  return {
    read: async () => saved,
    write: async (choices) => {
      saved = choices;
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
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return defaults;
        throw e;
      }
      const saved = JSON.parse(text);
      const hidden = hiddenList(saved?.hidden);
      if (!hidden) throw Error("invalid model preferences");
      return {
        hidden,
        search: saved.search === true,
        fast: saved.fast === true,
      };
    },
    async write(choices) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const temp = path + "." + process.pid + ".tmp";
      await writeFile(temp, JSON.stringify(choices) + "\n", { mode: 0o600 });
      await rename(temp, path);
    },
  };
}
