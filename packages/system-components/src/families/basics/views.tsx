/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Separator } from "@ui-sdk/react/separator";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  has,
  marksOf,
  named,
  type SystemComponentProps,
  type SystemComponentViews,
  str,
} from "../views-kit.tsx";

function Button(props: SystemComponentProps) {
  const loading = bool(props.loading);
  return (
    <button
      type="button"
      {...marksOf(props)}
      data-loading={loading || undefined}
      data-size={str(props.size, "md")}
      data-slot="root"
      data-system="button"
      data-variant={str(props.variant, "primary")}
      disabled={bool(props.disabled) || loading}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {loading && <span aria-hidden data-slot="button-spinner" />}
      {props.children}
    </button>
  );
}

function Badge(props: SystemComponentProps) {
  return (
    <span
      {...marksOf(props)}
      data-slot="root"
      data-system="badge"
      data-variant={str(props.variant, "default")}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {props.children}
    </span>
  );
}

/** The button's spinner on its own. */
function Spinner(props: SystemComponentProps) {
  return (
    <span
      aria-label="Loading"
      role="status"
      {...marksOf(props)}
      data-size={str(props.size, "md")}
      data-slot="root"
      data-system="spinner"
      onClickCapture={props.onClickCapture}
      style={props.style}
    />
  );
}

function SystemAvatar(props: SystemComponentProps) {
  const src = str(props.src);
  const { container } = useComponentFrame();
  return (
    <Avatar
      {...marksOf(props)}
      data-size={str(props.size, "md")}
      data-system="avatar"
      onClickCapture={props.onClickCapture}
      render={named("root", "span")}
      style={props.style}
    >
      {/* At rest, outside a frame, nothing loads the picture: the fallback stands for it. */}
      {src !== "" && container && (
        <AvatarImage data-slot="avatar-image" src={src} />
      )}
      <AvatarFallback data-slot="avatar-fallback">
        {str(props.fallback, "AL")}
      </AvatarFallback>
    </Avatar>
  );
}

function Card(props: SystemComponentProps) {
  const title = str(props.title);
  const description = str(props.description);
  const header = props.slots?.["card-header"];
  const footer = props.slots?.["card-footer"];
  return (
    <div
      {...marksOf(props)}
      data-slot="root"
      data-system="card"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {has(header) || title || description ? (
        <div data-slot="card-header">
          {header ?? (
            <>
              {title && <div data-slot="card-title">{title}</div>}
              {description && (
                <div data-slot="card-description">{description}</div>
              )}
            </>
          )}
        </div>
      ) : null}
      {has(props.children) ? (
        <div data-slot="card-content">{props.children}</div>
      ) : null}
      {has(footer) ? <div data-slot="card-footer">{footer}</div> : null}
    </div>
  );
}

function SystemSeparator(props: SystemComponentProps) {
  const orientation =
    str(props.orientation, "horizontal") === "vertical"
      ? "vertical"
      : "horizontal";
  return (
    <Separator
      {...marksOf(props)}
      data-system="separator"
      orientation={orientation}
      render={named("root")}
      style={props.style}
    />
  );
}

/** The family's views, by the name an instance gives. */
export const BASICS_VIEWS: SystemComponentViews = {
  Avatar: SystemAvatar,
  Badge,
  Button,
  Card,
  Separator: SystemSeparator,
  Spinner,
};
