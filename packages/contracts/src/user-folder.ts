/**
 * Where the person's folder (`.ultrapaint`) is once it was moved out of their home folder (ADR
 * 0091): a small file in the system's per-user configuration folder, written by the desktop app
 * when it moves the folder and read by every server and `ultrapaint mcp` that is given no
 * `--user-dir` or `ULTRAPAINT_USER_DIR`, so an agent outside the app finds it too.
 */
import { Schema } from "effect";
import { configFolder, type Machine } from "./system-folders.ts";

export const UserFolderLocation = Schema.Struct({
  /** The folder the person's folder is in, absolute. */
  userDirIn: Schema.String,
  version: Schema.Literal(1),
});
export type UserFolderLocation = typeof UserFolderLocation.Type;

/** The location file's text as JSON, read and written alike. */
export const UserFolderLocationJson = Schema.fromJsonString(UserFolderLocation);

/** The location file: `Ultrapaint/user-folder.json` in the per-user configuration folder. */
export const userFolderLocationFile = (machine: Machine) =>
  `${configFolder(machine)}/Ultrapaint/user-folder.json`;
