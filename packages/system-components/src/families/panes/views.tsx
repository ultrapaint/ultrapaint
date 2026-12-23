/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Carousel,
  CarouselContent,
  CarouselIndicator,
  CarouselIndicatorGroup,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  CarouselViewport,
} from "@ui-sdk/react/carousel";
import {
  ImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  type ImageCropperHandlePosition,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "@ui-sdk/react/image-cropper";
import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "@ui-sdk/react/resizable";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import {
  Children,
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  Chevron,
  Mirror,
  named,
  num,
  orientationOf,
  Rotate,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  str,
  useAtRest,
} from "../views-kit.tsx";
import { BARS, CROP_SHAPES, CROPS } from "./catalogue.ts";

/** How many slides show where a carousel goes, before it has any. */
const BLANKS = 3;

/** The slides by the page they are on. */
const pagesOf = (slides: readonly ReactNode[], perPage: number) =>
  Array.from({ length: Math.ceil(slides.length / perPage) }, (_, page) => ({
    number: page + 1,
    slides: slides.slice(page * perPage, (page + 1) * perPage),
  }));

function SystemCarousel(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const orientation = orientationOf(props);
  const perPage = Math.max(1, Math.floor(num(props.slidesPerPage, 1)));
  const given = Children.toArray(props.children);
  // A frame shows where the slides go; the markup at rest has those there are.
  const blank = !useAtRest() && given.length === 0;
  const pages = pagesOf(
    blank ? Array.from({ length: BLANKS * perPage }, () => null) : given,
    perPage
  );
  const page = Math.min(
    Math.max(1, Math.floor(num(props.page, 1))),
    Math.max(1, pages.length)
  );
  return (
    <Carousel
      {...(interactive ? { defaultPage: page } : { page })}
      aria-label="Carousel"
      key={startKey(interactive, String(page))}
      loop={bool(props.loop)}
      orientation={orientation}
      render={<div {...rootOf(props, "carousel")} />}
    >
      <CarouselViewport>
        <CarouselContent>
          {pages.map(({ number, slides }) => (
            <CarouselItem
              key={number}
              render={named("carousel-page")}
              style={{ "--slides": perPage } as CSSProperties}
            >
              {slides.map((slide, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the slide has its own key, and this is its place
                <div data-slot="carousel-item" key={at}>
                  {slide}
                </div>
              ))}
            </CarouselItem>
          ))}
        </CarouselContent>
      </CarouselViewport>
      {pages.length > 1 ? (
        <div data-slot="carousel-controls">
          <CarouselPrevious aria-label="Previous">
            <Chevron />
          </CarouselPrevious>
          <CarouselIndicatorGroup
            aria-label="Pages"
            render={named("carousel-indicators")}
          >
            {pages.map(({ number }) => (
              <CarouselIndicator
                aria-label={`Page ${number}`}
                key={number}
                page={number}
              />
            ))}
          </CarouselIndicatorGroup>
          <CarouselNext aria-label="Next">
            <Chevron />
          </CarouselNext>
        </div>
      ) : null}
    </Carousel>
  );
}

/** The edges and the corners a crop is sized from. */
const HANDLES: readonly ImageCropperHandlePosition[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];
/** What stands for a picture there is none of yet, so that there is something to crop: hills, in greys. */
const NO_PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><path fill="#d4d4d8" d="M0 0h600v400H0z"/><circle cx="440" cy="110" r="44" fill="#f4f4f5"/><path fill="#a1a1aa" d="m0 290 170-150 140 140 90-70 200 150v40H0z"/><path fill="#71717a" d="m0 350 220-90 380 110v30H0z"/></svg>'
)}`;

/** A pinch, or a wheel with ⌘ or Ctrl, zooms the canvas: not the picture under it as well. */
const leavePinch = (event: WheelEvent) => {
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
  }
};
/** Heard before ui-sdk's own, which React's handlers come after and cannot prevent. */
const leavesPinches = (area: HTMLElement | null) => {
  const heard = { capture: true, passive: false };
  area?.addEventListener("wheel", leavePinch, heard);
  return () => area?.removeEventListener("wheel", leavePinch, heard);
};

function SystemImageCropper(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const atRest = useAtRest();
  const mode = CROPS.find((known) => known === props.mode) ?? "box";
  const shape = CROP_SHAPES.find((known) => known === props.shape);
  // A circle is one only in a square.
  const aspectRatio =
    num(props.aspectRatio, 0) || (shape === "circle" ? 1 : undefined);
  const alt = str(props.alt);
  // Pictures are the frame's to load: at rest there is the one the design names, or none.
  const src = str(props.src) || (atRest ? undefined : NO_PICTURE);
  return (
    <ImageCropper
      aria-label={alt || "Image"}
      aspectRatio={aspectRatio}
      disabled={bool(props.disabled)}
      // It keeps its crop as its props change: it starts again, from what the design says.
      key={[interactive, mode, aspectRatio].join(":")}
      mode={mode}
      render={<div {...rootOf(props, "image-cropper")} />}
      shape={shape}
      src={src}
    >
      <ImageCropperViewport ref={leavesPinches}>
        {src ? <ImageCropperImage alt={alt} /> : null}
        <ImageCropperSelection>
          <ImageCropperGrid />
        </ImageCropperSelection>
        {mode === "box" &&
          HANDLES.map((position) => (
            <ImageCropperHandle key={position} position={position} />
          ))}
      </ImageCropperViewport>
      <div data-slot="image-cropper-tools">
        <ImageCropperZoom />
        <ImageCropperRotate aria-label="Rotate">
          <Rotate />
        </ImageCropperRotate>
        <ImageCropperFlip aria-label="Flip horizontally">
          <Mirror />
        </ImageCropperFlip>
        <ImageCropperFlip aria-label="Flip vertically" direction="vertical">
          <Mirror />
        </ImageCropperFlip>
      </div>
    </ImageCropper>
  );
}

const bar = (orientation: "horizontal" | "vertical") => (
  <ScrollAreaScrollbar orientation={orientation}>
    <ScrollAreaThumb />
  </ScrollAreaScrollbar>
);

function SystemScrollArea(props: SystemComponentProps) {
  const orientation = str(props.orientation, "vertical");
  const type = BARS.find((known) => known === props.type) ?? "auto";
  return (
    <ScrollArea
      render={
        <div {...rootOf(props, "scroll-area")} data-orientation={orientation} />
      }
      type={type}
    >
      <ScrollAreaViewport aria-label="Scrollable content" role="region">
        <ScrollAreaContent>{props.children}</ScrollAreaContent>
      </ScrollAreaViewport>
      {orientation === "horizontal" ? null : bar("vertical")}
      {orientation === "vertical" ? null : bar("horizontal")}
      {orientation === "both" ? <ScrollAreaCorner /> : null}
    </ScrollArea>
  );
}

/** A share of the whole in percent. */
const percent = (value: unknown, fallback: number) =>
  Math.min(100, Math.max(0, num(value, fallback)));

/** The handle and its grip, both lit from the handle, which is caught over more than it draws. */
const drawHandle = (
  given: ComponentPropsWithRef<"div">,
  {
    dragging,
    hovering,
  }: { readonly dragging: boolean; readonly hovering: boolean }
) => (
  <div
    {...given}
    data-active={dragging ? "" : undefined}
    data-hovered={hovering ? "" : undefined}
  >
    <span data-active={dragging ? "" : undefined} data-slot="resizable-grip" />
  </div>
);

function SystemResizable(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const minSize = Math.min(50, percent(props.minSize, 10));
  const split = Math.min(
    100 - minSize,
    Math.max(minSize, percent(props.split, 50))
  );
  const layout = [split, 100 - split];
  return (
    <Resizable
      {...(interactive ? { defaultLayout: layout } : { layout })}
      disabled={bool(props.disabled)}
      key={startKey(interactive, String(split))}
      orientation={orientationOf(props)}
      render={<div {...rootOf(props, "resizable")} />}
    >
      <ResizablePanel
        defaultSize={split}
        minSize={minSize}
        render={named("resizable-start")}
      >
        {props.children}
      </ResizablePanel>
      <ResizableHandle aria-label="Resize" render={drawHandle} />
      <ResizablePanel
        defaultSize={100 - split}
        minSize={minSize}
        render={named("resizable-end")}
      >
        {props.slots?.["resizable-end"]}
      </ResizablePanel>
    </Resizable>
  );
}

/** The family's views, by the name an instance gives. */
export const PANES_VIEWS: SystemComponentViews = {
  Carousel: SystemCarousel,
  ImageCropper: SystemImageCropper,
  Resizable: SystemResizable,
  ScrollArea: SystemScrollArea,
};
