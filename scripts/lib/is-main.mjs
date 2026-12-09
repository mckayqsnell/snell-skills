// isMain(import.meta.url): true when this file is the script node was started with.
// Both sides go through realpath: on Windows one can be a short 8.3 path (RUNNER~1) and the other the long one,
// and a plain compare then skips the script's work with no error.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

export const isMain = (url) => Boolean(process.argv[1]) && real(resolve(process.argv[1])) === real(fileURLToPath(url));
