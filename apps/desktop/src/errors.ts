/** What can go wrong in the app's own process. Each says what happened in words for the user. */
import { Schema } from "effect";

/** The project's server did not come up: it exited, or said nothing in time. */
export class ServerStartError extends Schema.TaggedError<ServerStartError>()(
  "ServerStartError",
  { message: Schema.String }
) {}

/** The app's own files in its data directory could not be read or written. */
export class StoreError extends Schema.TaggedError<StoreError>()("StoreError", {
  message: Schema.String,
}) {}

/** A project the list does not have. */
export class UnknownProject extends Schema.TaggedError<UnknownProject>()(
  "UnknownProject",
  { id: Schema.String }
) {
  override get message() {
    return `no project ${this.id} in the list`;
  }
}

/** A project that cannot be taken off the list while it is open, or opening. */
export class ProjectOpen extends Schema.TaggedError<ProjectOpen>()(
  "ProjectOpen",
  { name: Schema.String }
) {
  override get message() {
    return `${this.name} is open. Close its tab, then remove it from the list.`;
  }
}

/**
 * A project's place can't change to the one given (ADR 0005): another project of the list is
 * there, or it would change the project's kind. Says why, in words for the person.
 */
export class PlaceRefused extends Schema.TaggedError<PlaceRefused>()(
  "PlaceRefused",
  { message: Schema.String }
) {}

/**
 * The person's folder can't move where they picked (ADR 0004): into itself, onto another
 * `.ultrapaint`, or a copy that failed. Says why and what to pick instead.
 */
export class FolderMoveRefused extends Schema.TaggedError<FolderMoveRefused>()(
  "FolderMoveRefused",
  { message: Schema.String }
) {}

/**
 * The person's folder moved, but its old copy couldn't be removed: where it is now, and what is
 * left for the person to delete.
 */
export class FolderMovedOldKept extends Schema.TaggedError<FolderMovedOldKept>()(
  "FolderMovedOldKept",
  { message: Schema.String, user: Schema.String }
) {}

/**
 * The open project's server was started outside the app (the app only attached to it): it uses
 * the folder it was started with, which the app cannot stop or point elsewhere.
 */
export class ServerNotOurs extends Schema.TaggedError<ServerNotOurs>()(
  "ServerNotOurs",
  { message: Schema.String }
) {}

/** The system's file manager couldn't show a folder: gone, say. */
export class PathNotShown extends Schema.TaggedError<PathNotShown>()(
  "PathNotShown",
  { message: Schema.String }
) {}

/** The page called a capability of the shell bridge with what its input does not take. */
export class BridgeInputError extends Schema.TaggedError<BridgeInputError>()(
  "BridgeInputError",
  { capability: Schema.String, message: Schema.String }
) {}

/** The page called a capability the open project does not show: this machine's, for a remote one. */
export class HiddenCapability extends Schema.TaggedError<HiddenCapability>()(
  "HiddenCapability",
  { capability: Schema.String }
) {
  override get message() {
    return `${this.capability} is not shown for a project on another machine`;
  }
}

/** GitHub could not say which release is the latest: offline, rate-limited, or another answer. */
export class UpdateCheckError extends Schema.TaggedError<UpdateCheckError>()(
  "UpdateCheckError",
  { message: Schema.String }
) {}
