import pino from "pino";
import path from "path";

const DATA_DIR = path.join(process.env.HOME ?? "~", ".chofer");

export const logger = pino(
  { level: "debug" },
  pino.destination(path.join(DATA_DIR, "chofer.log"))
);
