import { ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  choice,
  DISABLED,
  flag,
  number,
  ORIENTATIONS,
  type SystemComponentMeta,
  text,
} from "../catalogue-kit.ts";

/** The ways a ScrollArea scrolls; the first is the default. */
const SCROLLS = ["vertical", "horizontal", "both"] as const;
/** When its bars show: while there is more to see, under the pointer, while it scrolls, always. */
export const BARS = ["auto", "hover", "scroll", "always"] as const;

/** What moves in a cropper: the crop, over the whole picture, or the picture, under a frame that stays. */
export const CROPS = ["box", "frame"] as const;
export const CROP_SHAPES = ["rectangle", "circle"] as const;

export const PANES: readonly SystemComponentMeta[] = [
  {
    category: "Display",
    description:
      "Slides shown a page at a time, moved by its arrows, its dots, a swipe or the keys. Each child is a slide; `slidesPerPage` shows several at once, `page` is the one shown, and `loop` goes round.",
    example: {},
    name: "Carousel",
    partsWithin: 4,
    pointedByPart: true,
    props: [
      number("page", 1),
      number("slidesPerPage", 1),
      flag("loop"),
      choice("orientation", ORIENTATIONS),
    ],
    slots: [
      { label: "Carousel", name: ROOT_SLOT },
      { label: "Viewport", name: "carousel-viewport" },
      { label: "Slides", name: "carousel-content" },
      {
        holds: "default",
        label: "Slide",
        layout: "column",
        name: "carousel-item",
        wrapsEach: true,
      },
      { label: "Controls", name: "carousel-controls", optional: true },
      { label: "Previous", name: "carousel-previous", optional: true },
      { label: "Next", name: "carousel-next", optional: true },
      { label: "Dots", name: "carousel-indicators", optional: true },
      { label: "Dot", name: "carousel-indicator" },
    ],
    states: ["hover", "focus", "active", "disabled"],
    takesWidth: true,
    variants: { orientation: ORIENTATIONS },
  },
  {
    category: "Forms",
    description:
      "The part of a picture to keep. In a `box`, the crop is moved and sized over the whole picture; in a `frame`, the picture is moved and zoomed under a crop that stays. `aspectRatio` holds the crop to a width over its height, and `alt` says what the picture is.",
    example: { aspectRatio: 1 },
    name: "ImageCropper",
    pointedByPart: true,
    props: [
      text("src"),
      text("alt"),
      number("aspectRatio"),
      choice("mode", CROPS),
      choice("shape", CROP_SHAPES),
      DISABLED,
    ],
    slots: [
      { label: "Cropper", name: ROOT_SLOT },
      { label: "Area", name: "image-cropper-viewport" },
      { label: "Picture", name: "image-cropper-image" },
      { label: "Crop", name: "image-cropper-selection" },
      { label: "Grid", name: "image-cropper-grid", optional: true },
      { label: "Handle", name: "image-cropper-handle" },
      { label: "Tools", name: "image-cropper-tools", optional: true },
      { label: "Zoom", name: "image-cropper-zoom", optional: true },
      { label: "Rotate", name: "image-cropper-rotate", optional: true },
      { label: "Flip", name: "image-cropper-flip", optional: true },
    ],
    states: ["hover", "focus", "active", "disabled"],
    takesWidth: true,
    variants: { mode: CROPS, shape: CROP_SHAPES },
  },
  {
    category: "Layout",
    description:
      "A box whose children scroll inside it, with bars of its own. Give it a height, or a width where it scrolls sideways; `type` says when its bars show.",
    example: {},
    name: "ScrollArea",
    partsWithin: 2,
    pointedByPart: true,
    props: [choice("orientation", SCROLLS), choice("type", BARS)],
    slots: [
      { label: "Scroll area", name: ROOT_SLOT },
      { label: "Viewport", name: "scroll-area-viewport" },
      {
        holds: "default",
        label: "Content",
        layout: "column",
        name: "scroll-area-content",
      },
      { label: "Scrollbar", name: "scroll-area-scrollbar", optional: true },
      { label: "Thumb", name: "scroll-area-thumb" },
    ],
    states: ["hover", "focus", "active"],
    takesWidth: true,
    text: "Everything you add stays in this list until you take it out. The newest comes first, and what you have already seen is dimmed. Scroll to go back in time: older entries load as you reach them, and the list keeps its place when you come back to it. To find one faster, search by its name or by the day you added it. An entry you take out can be put back within thirty days, after which it is gone for good. Entries you share stay yours: the people you share them with can read them and add a note, and nobody else sees them. You choose what you hear about, from every change to none at all, and you can change your mind whenever you like.",
    variants: { orientation: SCROLLS },
  },
  {
    category: "Layout",
    description:
      "Two panels with a handle between them that shares the space out. The children go in the first, those marked `resizable-end` in the second; `split` is the first one's share in percent, and neither goes under `minSize`. Another goes inside a panel for a third.",
    example: { split: 40 },
    name: "Resizable",
    partsWithin: 2,
    pointedByPart: true,
    props: [
      number("split", 50),
      number("minSize", 10),
      choice("orientation", ORIENTATIONS),
      DISABLED,
    ],
    slots: [
      { label: "Resizable", name: ROOT_SLOT },
      {
        holds: "default",
        label: "First panel",
        layout: "column",
        name: "resizable-start",
      },
      { label: "Handle", name: "resizable-handle" },
      { label: "Grip", name: "resizable-grip", optional: true },
      {
        holds: "nodes",
        label: "Second panel",
        layout: "column",
        name: "resizable-end",
      },
    ],
    states: ["hover", "focus", "active", "disabled"],
    takesWidth: true,
    variants: { orientation: ORIENTATIONS },
  },
];
