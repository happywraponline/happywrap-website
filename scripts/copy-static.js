import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

await mkdir(resolve(root, "client/public/wed"), { recursive: true });
await rm(resolve(root, "client/public/wed"), { recursive: true, force: true });
await cp(resolve(root, "wed"), resolve(root, "client/public/wed"), { recursive: true });

await mkdir(resolve(root, "client/dist"), { recursive: true });
await mkdir(resolve(root, "client/dist/wed"), { recursive: true });
await rm(resolve(root, "client/dist/wed"), { recursive: true, force: true });
await cp(resolve(root, "wed"), resolve(root, "client/dist/wed"), { recursive: true });
