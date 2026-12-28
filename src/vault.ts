import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import type { CredentialEncryption } from "../vendor/siwc/types.js";

// SDK serializes access with a cross-process lock. Never replace a lost key on read.
export function vault(
  load = async () => {
    const { AsyncEntry } = await import("@napi-rs/keyring");
    return new AsyncEntry("dsh-chatgpt-oauth", "local-v1", {
      linux: { store: "secret-service" },
    });
  },
): CredentialEncryption {
  async function key(create: boolean) {
    const entry = await load();
    let saved = await entry.getPassword();
    if (saved === null && create) {
      const next = randomBytes(32).toString("base64");
      await entry.setPassword(next);
      saved = await entry.getPassword();
      if (saved !== next) throw Error("keyring write failed");
    }
    if (!saved || Buffer.from(saved, "base64").length !== 32)
      throw Error("keyring unavailable");
    return Buffer.from(saved, "base64");
  }
  return {
    id: "dsh-keyring-v1",
    isAvailable: async () => {
      await (await load()).getPassword();
      return true;
    },
    async encrypt(text) {
      const iv = randomBytes(12),
        c = createCipheriv("aes-256-gcm", await key(true), iv);
      const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), data]);
    },
    async decrypt(data) {
      const c = createDecipheriv(
        "aes-256-gcm",
        await key(false),
        data.subarray(0, 12),
      );
      c.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([c.update(data.subarray(28)), c.final()]).toString(
        "utf8",
      );
    },
  };
}
