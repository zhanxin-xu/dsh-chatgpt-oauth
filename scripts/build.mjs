import { build } from "esbuild";
await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  packages: "external",
  format: "esm",
  target: "node22",
  banner: {
    js: "// Includes modified OpenAI SIWC DevKit. See vendor/siwc/LICENSE and THIRD_PARTY_NOTICES.md.",
  },
});
await build({
  entryPoints: ["src/client.tsx"],
  outfile: "dist/client.js",
  format: "cjs",
  bundle: true,
  platform: "browser",
  external: ["react"],
  target: "es2022",
  banner: {
    js: 'window.__ModuleLoader__.load({id:"dsh-chatgpt-oauth",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
  },
  footer: { js: "return module.exports;}});" },
});
