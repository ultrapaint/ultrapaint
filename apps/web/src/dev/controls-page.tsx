/**
 * The Controls page (ADR 0023): a section for each wrapper of `components/ui`, listed from the folder,
 * each from the file of its name in `sections/`. The theme and the colour preset are the editor's
 * own, set as its settings set them.
 */
import { type ComponentType, type ReactNode, useId } from "react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "../components/ui/segmented-control.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select.tsx";
import { COLOR_PRESETS } from "../lib/editor-theme.ts";
import { usePreferences } from "../state/preferences.ts";
import { useTheme } from "../state/theme.ts";

const EXTENSION_RE = /\.tsx$/;
const TEST_RE = /\.test\.tsx$/;
const COMPONENT_RE = /^[A-Z].*[a-z]/;
const HYPHENS_RE = /-/g;

const fileOf = (path: string) =>
  path.slice(path.lastIndexOf("/") + 1).replace(EXTENSION_RE, "");

const isComponent = (name: string, value: unknown) =>
  COMPONENT_RE.test(name) && value instanceof Object;

export interface Control {
  /** The wrapper's file in `components/ui`, without its extension. */
  readonly file: string;
  /** The component the file is about, as code imports it: `NumberInput` for `number-input`. */
  readonly name: string;
  /** What shows it; none until its section is written. */
  readonly Section: ComponentType | undefined;
}

const nameOf = (file: string, components: readonly string[]) => {
  const flat = file.replace(HYPHENS_RE, "");
  return (
    components.find((name) => name.toLowerCase() === flat) ??
    components[0] ??
    file
  );
};

/** Every wrapper that exports a component, by file, each with its section. */
export const controlsOf = (
  wrappers: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  sections: Readonly<Record<string, ComponentType>>
): Control[] => {
  const byFile = new Map(
    Object.entries(sections).map(([path, shown]) => [fileOf(path), shown])
  );
  return Object.entries(wrappers)
    .filter(([path]) => !TEST_RE.test(path))
    .flatMap(([path, exports]) => {
      const components = Object.entries(exports)
        .filter(([name, value]) => isComponent(name, value))
        .map(([name]) => name);
      const file = fileOf(path);
      return components.length === 0
        ? []
        : [{ file, name: nameOf(file, components), Section: byFile.get(file) }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
};

export const CONTROLS = controlsOf(
  import.meta.glob(["../components/ui/*.tsx", "!**/*.test.tsx"], {
    eager: true,
  }),
  import.meta.glob<ComponentType>("./sections/*.tsx", {
    eager: true,
    import: "default",
  })
);

const THEMES = [
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
] as const;

const Look = () => {
  const theme = useTheme();
  const preset = usePreferences((s) => s.colorPreset);
  const setPreference = usePreferences((s) => s.set);
  return (
    <div className="flex items-center gap-2">
      <SegmentedControl
        aria-label="Theme"
        className="w-32"
        onValueChange={(value) => theme.set(value as "light" | "dark")}
        value={theme.resolved}
      >
        {THEMES.map(({ label, value }) => (
          <SegmentedControlItem key={value} value={value}>
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <Select
        onValueChange={(value) => {
          const next = COLOR_PRESETS.find((p) => p.id === value);
          if (next) {
            setPreference("colorPreset", next.id);
          }
        }}
        value={preset}
      >
        <SelectTrigger aria-label="Colour preset" className="w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {COLOR_PRESETS.map(({ id, label }) => (
            <SelectItem key={id} value={id}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

const Section = ({ children, name }: { children: ReactNode; name: string }) => {
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="flex scroll-mt-6 flex-col gap-4"
      data-control={name}
      id={name}
    >
      <h2 className="font-heading-small" id={heading}>
        {name}
      </h2>
      <div className="flex flex-wrap items-start gap-x-8 gap-y-6">
        {children}
      </div>
    </section>
  );
};

export const ControlsPage = ({
  controls = CONTROLS,
}: {
  controls?: readonly Control[];
}) => (
  <div className="flex h-full flex-col">
    <header className="flex shrink-0 items-center justify-between gap-4 border-b px-6 py-3">
      <h1 className="font-heading-small">Controls</h1>
      <Look />
    </header>
    <div className="flex min-h-0 flex-1">
      <nav
        aria-label="Controls"
        className="hidden w-56 shrink-0 overflow-y-auto border-r p-3 md:block"
      >
        {controls.map(({ name }) => (
          <a
            className="flex min-h-control items-center rounded-md px-2 font-control text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            href={`#${name}`}
            key={name}
          >
            {name}
          </a>
        ))}
      </nav>
      <main className="flex min-w-0 flex-1 flex-col gap-14 overflow-y-auto p-6">
        {controls.map(({ file, name, Section: Shown }) => (
          <Section key={name} name={name}>
            {Shown ? (
              <Shown />
            ) : (
              <p className="font-body text-destructive" data-missing={file}>
                src/dev/sections/{file}.tsx is missing.
              </p>
            )}
          </Section>
        ))}
      </main>
    </div>
  </div>
);
