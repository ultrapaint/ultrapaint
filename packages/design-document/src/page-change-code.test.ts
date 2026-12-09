import { describe, expect, it } from "vitest";
import { springPhysics } from "./animation.ts";
import { CUT, changeOf } from "./page-change.ts";
import {
  reanimatedChangeCode,
  viewTransitionCode,
} from "./page-change-code.ts";

/** A spring's easing, as CSS writes it. */
const LINEAR_RE = /linear\(([^)]*)\)/;
/** The type a View Transition is started with. */
const TYPE_RE = /types: \["([^"]+)"\]/;
const FADE_RE = /^fade-[a-z0-9]+$/;
const PUSH_UP_RE = /^push-up-[a-z0-9]+$/;
const MORPH_RE = /^morph-[a-z0-9]+$/;

const typeIn = (code: string) => {
  const [, type] = TYPE_RE.exec(code) as RegExpExecArray;
  return type;
};

const names = {
  href: "/paid",
  page: "Bag",
  pressed: "Buy",
  to: "Paid",
};

const ease = {
  curve: [0.22, 1, 0.36, 1],
  duration: 300,
  type: "ease",
} as const;

describe("viewTransitionCode", () => {
  it("navigates alone for a cut", () => {
    expect(viewTransitionCode(CUT, names)).toBe(
      [
        "// Pressing Buy on Bag goes to Paid at once.",
        'onClick={() => goTo("/paid")}',
      ].join("\n")
    );
  });

  it("starts a View Transition typed for a fade, its CSS timed by the change's ease", () => {
    const code = viewTransitionCode(
      changeOf({ style: "fade", transition: ease }),
      names
    );
    const type = typeIn(code);
    expect(type).toMatch(FADE_RE);
    expect(code).toContain(
      `document.startViewTransition({ update: () => goTo("/paid"), types: ["${type}"] })`
    );
    expect(code).toContain(
      `html:active-view-transition-type(${type})::view-transition-old(root),`
    );
    expect(code).toContain("animation-duration: 300ms;");
    expect(code).toContain(
      "animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);"
    );
  });

  it("scopes each change's CSS to its own timing, changes timed alike sharing one", () => {
    const fade = (duration: number) =>
      viewTransitionCode(
        changeOf({ style: "fade", transition: { ...ease, duration } }),
        names
      );
    const short = typeIn(fade(300));
    const long = typeIn(fade(700));
    expect(short).toMatch(FADE_RE);
    expect(long).toMatch(FADE_RE);
    expect(short).not.toBe(long);
    expect(typeIn(fade(300))).toBe(short);
    expect(fade(700)).toContain(
      `html:active-view-transition-type(${long})::view-transition-old(root),`
    );
  });

  it("moves both pages' pictures the push's way", () => {
    const code = viewTransitionCode(
      changeOf({ direction: "up", style: "push", transition: ease }),
      names
    );
    const type = typeIn(code);
    expect(type).toMatch(PUSH_UP_RE);
    expect(code).toContain(
      `@keyframes ${type}-out { to { translate: 0 -100%; } }`
    );
    expect(code).toContain(
      `@keyframes ${type}-in { from { translate: 0 100%; } }`
    );
    expect(code).toContain(
      `animation: 300ms cubic-bezier(0.22, 1, 0.36, 1) both ${type}-in;`
    );
  });

  it("draws a spring as a linear() easing that ends at 1 and passes it on a bounce", () => {
    const code = viewTransitionCode(
      changeOf({
        style: "fade",
        transition: { bounce: 0.4, duration: 400, type: "spring" },
      }),
      names
    );
    const [, points] = LINEAR_RE.exec(code) as RegExpExecArray;
    const easing = String(points).split(", ").map(Number);
    expect(easing[0]).toBe(0);
    expect(easing.at(-1)).toBe(1);
    expect(Math.max(...easing)).toBeGreaterThan(1);
  });
});

describe("reanimatedChangeCode", () => {
  it("enters the next screen and exits the page left on the push's slides", () => {
    const code = reanimatedChangeCode(
      changeOf({ style: "push", transition: ease }),
      names
    );
    expect(code).toContain(
      "exiting={SlideOutLeft.duration(300).easing(Easing.bezier(0.22, 1, 0.36, 1))}"
    );
    expect(code).toContain(
      "entering={SlideInRight.duration(300).easing(Easing.bezier(0.22, 1, 0.36, 1))}"
    );
  });

  it("springs a fade on the editor's physics", () => {
    const transition = { bounce: 0.2, duration: 500, type: "spring" } as const;
    const { damping, stiffness } = springPhysics(transition);
    const code = reanimatedChangeCode(
      changeOf({ style: "fade", transition }),
      names
    );
    expect(code).toContain(
      `entering={FadeIn.springify().damping(${Number(damping.toFixed(2))}).mass(1).stiffness(${Number(stiffness.toFixed(2))})}`
    );
  });

  it("writes no layout animation for a cut", () => {
    expect(reanimatedChangeCode(CUT, names)).not.toContain("Animated.View");
  });
});

describe("a morph as code", () => {
  const morph = changeOf({ style: "morph", transition: ease });
  const shared = {
    ...names,
    shared: [
      { from: "Photo", to: "Hero" },
      { from: "Title", to: "Title" },
      { from: "Title", to: "Heading" },
      { from: "Root", to: "Root" },
    ],
  };

  it("names each element both pages share the same on either page, its View Transition timed by the change", () => {
    const code = viewTransitionCode(morph, shared);
    expect(code).toContain("// Pressing Buy on Bag goes to Paid with a morph.");
    const type = typeIn(code);
    expect(type).toMatch(MORPH_RE);
    expect(code).toContain(
      '// Photo on Bag and Hero on Paid: data-morph="photo"'
    );
    expect(code).toContain(
      `html:active-view-transition-type(${type}) [data-morph="photo"] { view-transition-name: photo; }`
    );
    // Two names alike, and one the root's, each made its own.
    expect(code).toContain("view-transition-name: title; }");
    expect(code).toContain("view-transition-name: title-2; }");
    expect(code).toContain("view-transition-name: root-2; }");
    expect(code).toContain(
      `html:active-view-transition-type(${type})::view-transition-group(*),`
    );
    expect(code).toContain("animation-duration: 300ms;");
  });

  it("fades the pages when they share nothing", () => {
    const code = viewTransitionCode(morph, names);
    expect(code).toContain("with a morph, a fade as the pages share nothing");
    expect(code).not.toContain("view-transition-name");
  });

  it("gives each shared element Reanimated's shared transition, tagged the same on both screens", () => {
    const code = reanimatedChangeCode(morph, shared);
    expect(code).toContain(
      "const morph = SharedTransition.custom((values) => {"
    );
    expect(code).toContain(
      "originX: withTiming(values.targetOriginX, { duration: 300, easing: Easing.bezier(0.22, 1, 0.36, 1) }),"
    );
    expect(code).toContain("// Photo");
    expect(code).toContain("// Hero");
    expect(
      code.match(/sharedTransitionTag="photo" sharedTransitionStyle=\{morph\}/g)
    ).toHaveLength(2);
    expect(code).toContain("entering={FadeIn.duration(300)");
  });

  it("springs a shared transition on the editor's physics", () => {
    const transition = { bounce: 0.2, duration: 500, type: "spring" } as const;
    const { damping, stiffness } = springPhysics(transition);
    const code = reanimatedChangeCode(
      changeOf({ style: "morph", transition }),
      shared
    );
    expect(code).toContain(
      `width: withSpring(values.targetWidth, { damping: ${Number(damping.toFixed(2))}, mass: 1, stiffness: ${Number(stiffness.toFixed(2))} }),`
    );
  });
});
