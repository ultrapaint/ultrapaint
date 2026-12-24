/**
 * The selected element's animations (ADR 0012), in the Design tab: how it moves when its trigger
 * sets it off. Shown while the Animations place is open, or when the element has one. An element
 * with several shows one at a time, picked by its number. What plays it is the first field: the
 * page's entrance, its exit, or a press of one of the page's elements, each said as the Animations
 * place lists that animation ("Entrance", "Press Buy"). Every value is typed, stepped or scrubbed
 * (`NumberField`); an ease's curve is dragged or typed, from its presets; a spring is its duration
 * and bounce; a repeat is its plays, its gap and whether every other runs back. Where it starts
 * and ends are offsets from its designed state, or another element's place; the fields set only
 * in the document (colours, sizes, stops) are named under them.
 */
import type {
  Animation,
  AnimationPose,
  AnimationRepeat,
  Bezier,
  Transition,
  TransitionType,
} from "@ultrapaint/contracts/animation";
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  animationsOf,
  bounceOf,
  curveName,
  curveNames,
  curveOf,
  curves,
  durationOf,
  newAnimation,
  type Trigger,
  triggerOf,
  withAnimationAt,
  withTrigger,
} from "@ultrapaint/design-document/animation";
import { childrenOf, nodeLabel } from "@ultrapaint/design-document/tree";
import { Code2, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "../components/icon-button.tsx";
import { NumberField, settle } from "../components/number-field.tsx";
import { Segmented } from "../components/segmented.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import { updateSelection } from "../lib/node-actions.ts";
import { opacityOf, percentOf } from "../lib/opacity.ts";
import { rootOfFrame, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import {
  AddOrRemove,
  Row,
  Section,
  SectionAction,
  useReveal,
} from "./inspector-fields.tsx";

/** Writes the node's whole animation field, one animation or several. */
const writeAll = (animation: unknown, label: string) =>
  updateSelection({ animation: animation as JsonValue }, label);

/** The fields an end can leave out, written so: a pose with nothing set is no pose. */
const tidyPose = (pose: AnimationPose): AnimationPose | undefined => {
  const kept = Object.fromEntries(
    Object.entries(pose).filter(([, v]) => v !== undefined)
  );
  return Object.keys(kept).length > 0 ? kept : undefined;
};

const withPose = (
  animation: Animation,
  end: "from" | "to",
  field: keyof AnimationPose,
  value: number | string | undefined
): Animation => {
  const pose = tidyPose({ ...animation[end], [field]: value });
  const { [end]: _old, ...rest } = animation;
  return pose ? { ...rest, [end]: pose } : rest;
};

const TYPES: { label: string; value: TransitionType }[] = [
  { label: "Spring", value: "spring" },
  { label: "Ease", value: "ease" },
  { label: "Instant", value: "instant" },
];

const SIZE = 120;
const PAD = 12;

/**
 * An ease's curve, its two handles dragged in a square from (0, 0) to (1, 1), the y free to pass
 * either edge for an anticipation or an overshoot.
 */
const CurveEditor = ({
  curve,
  onChange,
}: {
  curve: Bezier;
  onChange: (curve: Bezier, done: boolean) => void;
}) => {
  const box = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<0 | 1 | null>(null);
  const [x1, y1, x2, y2] = curve;
  const span = SIZE - PAD * 2;
  const px = (x: number) => PAD + x * span;
  const py = (y: number) => SIZE - PAD - y * span;
  const toCurve = (handle: 0 | 1, clientX: number, clientY: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) {
      return curve;
    }
    const scale = rect.width / SIZE;
    const x = settle((clientX - rect.left - PAD * scale) / (span * scale), {
      fine: 0.01,
      max: 1,
      min: 0,
    });
    const y = settle((SIZE - PAD - (clientY - rect.top) / scale) / span, {
      fine: 0.01,
      max: 2,
      min: -1,
    });
    return (handle === 0
      ? [x, y, x2, y2]
      : [x1, y1, x, y]) as unknown as Bezier;
  };
  return (
    <svg
      aria-label="Curve"
      className="w-full touch-none rounded-md border bg-muted"
      onPointerMove={(e) => {
        if (dragging !== null) {
          onChange(toCurve(dragging, e.clientX, e.clientY), false);
        }
      }}
      onPointerUp={(e) => {
        if (dragging !== null) {
          onChange(toCurve(dragging, e.clientX, e.clientY), true);
          setDragging(null);
        }
      }}
      ref={box}
      role="img"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
    >
      <rect
        className="fill-none stroke-border"
        height={span}
        width={span}
        x={PAD}
        y={PAD}
      />
      <line
        className="stroke-muted-foreground/50"
        x1={px(0)}
        x2={px(x1)}
        y1={py(0)}
        y2={py(y1)}
      />
      <line
        className="stroke-muted-foreground/50"
        x1={px(1)}
        x2={px(x2)}
        y1={py(1)}
        y2={py(y2)}
      />
      <path
        className="fill-none stroke-foreground"
        d={`M ${px(0)} ${py(0)} C ${px(x1)} ${py(y1)}, ${px(x2)} ${py(y2)}, ${px(1)} ${py(1)}`}
        strokeWidth={2}
      />
      {([0, 1] as const).map((h) => (
        <circle
          className="cursor-grab fill-background stroke-primary"
          cx={px(h === 0 ? x1 : x2)}
          cy={py(h === 0 ? y1 : y2)}
          key={h}
          onPointerDown={(e) => {
            e.currentTarget.ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging(h);
          }}
          r={5}
          strokeWidth={2}
        />
      ))}
    </svg>
  );
};

const PoseRows = ({
  animation,
  end,
  others,
  write,
}: {
  animation: Animation;
  end: "from" | "to";
  others: readonly DesignNode[];
  write: (animation: Animation, label: string) => void;
}) => {
  const pose = animation[end] ?? {};
  const set = (
    field: keyof AnimationPose,
    value: number | string | undefined
  ) =>
    write(
      withPose(animation, end, field, value),
      `Change ${end === "from" ? "start" : "end"}`
    );
  return (
    <>
      <Row label={end === "from" ? "From" : "To"}>
        <OptionSelect
          aria-label={`${end === "from" ? "Starts" : "Ends"} at`}
          onChange={(v) => set("at", v === "" ? undefined : v)}
          options={[
            { label: "Its own place", value: "" },
            ...others.map((n) => ({
              group: "Another element's place",
              label: nodeLabel(n),
              value: n.id,
            })),
          ]}
          size="sm"
          value={pose.at ?? ""}
        />
      </Row>
      <Row>
        <NumberField
          label="X"
          onCommit={(v) => set("x", v)}
          optional
          placeholder="0"
          title={`${end === "from" ? "Start" : "End"}: pixels right`}
          value={pose.x}
        />
        <NumberField
          label="Y"
          onCommit={(v) => set("y", v)}
          optional
          placeholder="0"
          title={`${end === "from" ? "Start" : "End"}: pixels down`}
          value={pose.y}
        />
      </Row>
      <Row>
        <NumberField
          fine={0.01}
          label="S"
          min={0}
          onCommit={(v) => set("scale", v)}
          optional
          placeholder="1"
          step={0.1}
          title={`${end === "from" ? "Start" : "End"}: scale, 1 as designed`}
          value={pose.scale}
        />
        <NumberField
          label="R"
          onCommit={(v) => set("rotate", v)}
          optional
          placeholder="0"
          suffix="°"
          title={`${end === "from" ? "Start" : "End"}: rotation in degrees`}
          value={pose.rotate}
        />
      </Row>
      <Row>
        <NumberField
          fine={1}
          label="O"
          max={100}
          min={0}
          onCommit={(percent, bare) => {
            // A bare number typed is read as any opacity is: `0.4` is 40%.
            const next =
              percent === undefined
                ? undefined
                : opacityOf(bare ? String(percent) : `${percent}%`);
            if (next !== pose.opacity) {
              set("opacity", next ?? undefined);
            }
          }}
          optional
          placeholder="as designed"
          precision={0.01}
          step={10}
          suffix="%"
          title={`${end === "from" ? "Start" : "End"}: opacity`}
          value={
            pose.opacity === undefined ? undefined : percentOf(pose.opacity)
          }
        />
      </Row>
    </>
  );
};

/** One handle of an ease's curve as its two numbers: x held between 0 and 1, y free. */
const CurveHandle = ({
  curve,
  handle,
  onCommit,
}: {
  curve: Bezier;
  handle: 0 | 1;
  onCommit: (curve: Bezier) => void;
}) => {
  const which = handle === 0 ? "first" : "second";
  const field = (axis: "x" | "y") => {
    const i = handle * 2 + (axis === "x" ? 0 : 1);
    return (
      <NumberField
        fine={0.01}
        label={`${axis.toUpperCase()}${handle + 1}`}
        {...(axis === "x" && { max: 1, min: 0 })}
        onCommit={(v) => {
          const next: [number, number, number, number] = [...curve];
          next[i] = v ?? 0;
          onCommit(next);
        }}
        step={0.05}
        title={`Curve ${which} handle ${axis}`}
        value={curve[i]}
      />
    );
  };
  return (
    <Row>
      {field("x")}
      {field("y")}
    </Row>
  );
};

/** The elements of the page the frame draws, in the tree's order, the page itself left out. */
const usePageElements = (frame: string): readonly DesignNode[] => {
  const root = useDocuments((d) =>
    rootOfFrame(d.docs, useEditor.getState().canvas, frame)
  );
  const out: DesignNode[] = [];
  const walk = (n: DesignNode) => {
    if (n.type !== "page") {
      out.push(n);
    }
    childrenOf(n).forEach(walk);
  };
  if (root) {
    walk(root);
  }
  return out;
};

/** A trigger as the Plays in field's value: "enter", "leave" or "press:<id>". */
const triggerValue = (trigger: Trigger) =>
  trigger.kind === "press" ? `press:${trigger.node}` : trigger.kind;

const PRESS_VALUE = "press:";

const triggerOfValue = (value: string): Trigger => {
  if (value.startsWith(PRESS_VALUE)) {
    return { kind: "press", node: value.slice(PRESS_VALUE.length) };
  }
  return value === "leave" ? { kind: "leave" } : { kind: "enter" };
};

/** What the delay counts from, as its field's tip says it. */
const DELAY_FROM: Record<Trigger["kind"], string> = {
  enter: "after the page starts playing",
  leave: "after the page starts to leave",
  press: "after the press",
};

/**
 * Whether an element is offered to press: one a person would name, a named layer, a text, an
 * instance, an image or a link; an unnamed container is a layout's own.
 */
const isOfferedToPress = (node: DesignNode) =>
  node.name !== undefined ||
  node.link !== undefined ||
  node.type === "text" ||
  node.type === "instance" ||
  node.type === "image";

/**
 * What plays the animation: the page's entrance, its exit, or a press of one of the page's named
 * elements, the animated element and the one pressed now among them, each said as the Animations
 * place lists it.
 */
const PlaysRow = ({
  animation,
  elements,
  self,
  write,
}: {
  animation: Animation;
  elements: readonly DesignNode[];
  /** The animated element's id. */
  self: string;
  write: (animation: Animation, label: string) => void;
}) => {
  const trigger = triggerOf(animation);
  const pressed = trigger.kind === "press" ? trigger.node : null;
  const gone = pressed !== null && !elements.some((n) => n.id === pressed);
  const offered = elements.filter(
    (n) => n.id === self || n.id === pressed || isOfferedToPress(n)
  );
  return (
    <Row label="Plays in">
      <OptionSelect
        aria-label="What plays it"
        onChange={(v) =>
          write(withTrigger(animation, triggerOfValue(v)), "Change trigger")
        }
        options={[
          { label: "Entrance", value: "enter" },
          { label: "Exit", value: "leave" },
          ...offered.map((n) => ({
            group: "Presses",
            label: `Press ${nodeLabel(n)}`,
            value: `${PRESS_VALUE}${n.id}`,
          })),
          ...(gone
            ? [
                {
                  group: "Presses",
                  label: "Press a removed element",
                  value: triggerValue(trigger),
                },
              ]
            : []),
        ]}
        size="sm"
        value={triggerValue(trigger)}
      />
    </Row>
  );
};

/** The fields an end or a stop sets that the section does not show, named for the designer. */
const SHOWN = new Set(["at", "x", "y", "scale", "rotate", "opacity"]);

const FIELD_NAMES: Record<string, string> = {
  borderColor: "border colour",
  color: "text colour",
  count: "count",
  fill: "fill",
  height: "height",
  radius: "radius",
  rotateX: "turn in 3D (X)",
  rotateY: "turn in 3D (Y)",
  scaleX: "width scale",
  scaleY: "height scale",
  text: "words",
  width: "width",
};

const alsoMoves = (animation: Animation) => {
  const poses = [animation.from, animation.to, ...(animation.via ?? [])];
  const names = new Set(
    poses.flatMap((p) =>
      Object.keys(p ?? {}).filter((k) => !SHOWN.has(k) && k !== "time")
    )
  );
  const stops = animation.via?.length ?? 0;
  const parts = [...names].map((k) => FIELD_NAMES[k] ?? k);
  if (stops > 0) {
    parts.push(stops === 1 ? "1 stop between" : `${stops} stops between`);
  }
  return parts;
};

type RepeatKind = "once" | "times" | "forever";

const REPEATS: { label: string; value: RepeatKind }[] = [
  { label: "Once", value: "once" },
  { label: "Times", value: "times" },
  { label: "For ever", value: "forever" },
];

const repeatKind = (repeat: AnimationRepeat | undefined): RepeatKind => {
  if (!repeat) {
    return "once";
  }
  return repeat.count === undefined ? "forever" : "times";
};

/** How the animation plays again: its plays, the wait after each, and whether it runs back. */
const RepeatRows = ({
  animation,
  write,
}: {
  animation: Animation;
  write: (animation: Animation, label: string) => void;
}) => {
  const { repeat } = animation;
  const kind = repeatKind(repeat);
  const setRepeat = (next: AnimationRepeat | undefined, label: string) => {
    const { repeat: _old, ...rest } = animation;
    write(next ? { ...rest, repeat: next } : rest, label);
  };
  const tidy = (r: AnimationRepeat): AnimationRepeat =>
    Object.fromEntries(
      Object.entries(r).filter(([, v]) => v !== undefined && v !== false)
    );
  return (
    <>
      <Row label="Repeat">
        <Segmented<RepeatKind>
          aria-label="How often it plays"
          className="w-full"
          onChange={(next) => {
            const kept = { gap: repeat?.gap, mirror: repeat?.mirror };
            if (next === "once") {
              setRepeat(undefined, "Play once");
            } else if (next === "forever") {
              setRepeat(tidy(kept), "Repeat for ever");
            } else {
              setRepeat(tidy({ ...kept, count: repeat?.count ?? 2 }), "Repeat");
            }
          }}
          options={REPEATS}
          value={kind}
        />
      </Row>
      {repeat ? (
        <>
          <Row>
            {kind === "times" ? (
              <NumberField
                fine={1}
                label="N"
                min={1}
                onCommit={(v) =>
                  setRepeat(
                    tidy({ ...repeat, count: Math.max(1, Math.round(v ?? 2)) }),
                    "Change plays"
                  )
                }
                step={1}
                title="Plays in all, the first included"
                value={repeat.count}
              />
            ) : null}
            <NumberField
              fine={1}
              label="G"
              min={0}
              onCommit={(v) =>
                setRepeat(
                  tidy({ ...repeat, gap: v || undefined }),
                  "Change gap"
                )
              }
              optional
              placeholder="0"
              step={10}
              suffix="ms"
              title="Gap: milliseconds it waits after each play"
              value={repeat.gap}
            />
          </Row>
          <Row label="">
            {/* biome-ignore lint/a11y/noLabelWithoutControl: the checkbox inside is a control */}
            <label className="flex items-center gap-2 font-body-small">
              <Checkbox
                checked={repeat.mirror === true}
                onCheckedChange={(checked) =>
                  setRepeat(
                    tidy({ ...repeat, mirror: checked === true }),
                    checked
                      ? "Run every other play back"
                      : "Run every play forward"
                  )
                }
              />
              Every other play runs back
            </label>
          </Row>
        </>
      ) : null}
    </>
  );
};

/**
 * How something moves, in rows of a section: a spring, an ease or instant, its duration, a
 * spring's bounce and an ease's curve. An animation's transition, and a link's page change.
 */
export const TransitionRows = ({
  onChange,
  transition: t,
}: {
  /** The transition with one field changed, and what the change is called as an undo step. */
  onChange: (transition: Transition, label: string) => void;
  transition: Transition;
}) => {
  const [curveDraft, setCurveDraft] = useState<Bezier | null>(null);
  const setTransition = (next: Partial<Transition>, label: string) =>
    onChange({ ...t, ...next }, label);
  const curve = curveDraft ?? curveOf(t);
  const named = curveName(curve);
  return (
    <>
      <Row label="Type">
        <Segmented<TransitionType>
          aria-label="How it moves"
          className="w-full"
          onChange={(type) => setTransition({ type }, "Change motion")}
          options={TYPES}
          value={t.type}
        />
      </Row>
      {t.type === "instant" ? null : (
        <Row label="Duration">
          <NumberField
            fine={1}
            label="T"
            min={0}
            onCommit={(v) =>
              setTransition({ duration: v ?? durationOf(t) }, "Change duration")
            }
            step={1}
            suffix="ms"
            title={
              t.type === "spring"
                ? "Duration: the time the spring takes to visibly arrive"
                : "Duration"
            }
            value={durationOf(t)}
          />
        </Row>
      )}
      {t.type === "spring" ? (
        <Row label="Bounce">
          <NumberField
            fine={0.01}
            label="B"
            max={1}
            min={0}
            onCommit={(v) =>
              setTransition({ bounce: v ?? bounceOf(t) }, "Change bounce")
            }
            step={0.05}
            title="Bounce: 0 arrives without passing its end, 0.3 is lively"
            value={bounceOf(t)}
          />
        </Row>
      ) : null}
      {t.type === "ease" ? (
        <>
          <Row label="Curve">
            <OptionSelect
              aria-label="Curve preset"
              onChange={(v) =>
                setTransition(
                  { curve: curves[v as keyof typeof curves] },
                  "Change curve"
                )
              }
              options={[
                ...curveNames.map((n) => ({
                  label: n[0]?.toUpperCase() + n.slice(1),
                  value: n,
                })),
                ...(named ? [] : [{ label: "Custom", value: "custom" }]),
              ]}
              size="sm"
              value={named ?? "custom"}
            />
          </Row>
          <Row>
            <CurveEditor
              curve={curve}
              onChange={(next, done) => {
                if (done) {
                  setCurveDraft(null);
                  setTransition({ curve: next }, "Change curve");
                } else {
                  setCurveDraft(next);
                }
              }}
            />
          </Row>
          {([0, 1] as const).map((handle) => (
            <CurveHandle
              curve={curve}
              handle={handle}
              key={handle}
              onCommit={(next) =>
                setTransition({ curve: next }, "Change curve")
              }
            />
          ))}
        </>
      ) : null}
    </>
  );
};

export const AnimationSection = ({
  frame,
  node,
  onShowCode,
}: {
  frame: string;
  node: DesignNode;
  /** Opens the code that moves the same way, when the inspector offers it. */
  onShowCode?: () => void;
}) => {
  const open = useEditor((s) => s.leftTab === "animations");
  const [revealed, reveal] = useReveal();
  const elements = usePageElements(frame);
  const others = elements.filter((n) => n.id !== node.id);
  const [picked, pick] = useState(0);
  const all = animationsOf(node.animation);
  const index = Math.min(picked, Math.max(all.length - 1, 0));
  const animation = all[index];
  if (!(animation || open || revealed)) {
    return null;
  }
  /** Writes the animation shown, the others kept. */
  const write = (next: Animation | null, label: string) =>
    writeAll(withAnimationAt(node.animation, index, next), label);
  const action = (
    <>
      {animation && onShowCode ? (
        <IconButton
          className="text-muted-foreground"
          onClick={onShowCode}
          size="icon-sm"
          tooltip="Code"
        >
          <Code2 />
        </IconButton>
      ) : null}
      {animation ? (
        <SectionAction
          onClick={() => {
            pick(all.length);
            writeAll([...all, newAnimation()], "Add another animation");
          }}
          tooltip="Add another animation: its own transition and delay"
        >
          <Plus />
        </SectionAction>
      ) : null}
      <AddOrRemove
        name={all.length > 1 ? `animation ${index + 1}` : "animation"}
        onAdd={() => {
          reveal(true);
          writeAll(newAnimation(), "Add animation");
        }}
        onRemove={() => {
          if (all.length <= 1) {
            reveal(false);
          }
          pick(Math.max(0, index - 1));
          write(null, "Remove animation");
        }}
        present={animation !== undefined}
      />
    </>
  );
  if (!animation) {
    return <Section action={action} title="Animation" />;
  }
  const also = alsoMoves(animation);
  return (
    <Section action={action} title="Animation">
      {all.length > 1 ? (
        <Row label="">
          <Segmented<string>
            aria-label="Which animation"
            className="w-full"
            onChange={(v) => pick(Number(v))}
            options={all.map((_, i) => ({
              label: String(i + 1),
              value: String(i),
            }))}
            value={String(index)}
          />
        </Row>
      ) : null}
      <PlaysRow
        animation={animation}
        elements={elements}
        self={node.id}
        write={write}
      />
      <TransitionRows
        key={index}
        onChange={(transition, label) =>
          write({ ...animation, transition }, label)
        }
        transition={animation.transition}
      />
      <Row label="Delay">
        <NumberField
          fine={1}
          label="D"
          min={0}
          onCommit={(v) =>
            write({ ...animation, delay: v ?? 0 }, "Change delay")
          }
          step={1}
          suffix="ms"
          title={`Delay: milliseconds ${DELAY_FROM[triggerOf(animation).kind]}`}
          value={animation.delay ?? 0}
        />
      </Row>
      <RepeatRows animation={animation} write={write} />
      <PoseRows
        animation={animation}
        end="from"
        others={others}
        write={write}
      />
      <PoseRows animation={animation} end="to" others={others} write={write} />
      {also.length > 0 ? (
        <p className="px-3 pb-1 font-body-small text-muted-foreground">
          Also moves: {also.join(", ")}.
        </p>
      ) : null}
    </Section>
  );
};
