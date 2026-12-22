import {
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallMark,
  WaterfallRow,
  WaterfallRowHeader,
} from "../../components/ui/waterfall.tsx";
import { Specimen } from "../specimen.tsx";

const requests = [
  { duration: 182, label: "/", size: "14 kB", start: 0, value: "document" },
  {
    duration: 96,
    label: "app.css",
    size: "8 kB",
    start: 190,
    value: "styles",
  },
  {
    duration: 410,
    label: "app.js",
    size: "212 kB",
    start: 192,
    value: "script",
  },
  {
    duration: 240,
    label: "api/pages",
    size: "1 kB",
    start: 610,
    value: "pages",
  },
];

const run = [
  {
    children: [
      { duration: 900, label: "Read the page", start: 100, value: "read" },
      {
        children: [
          { duration: 700, label: "Header", start: 1200, value: "header" },
          { duration: 1300, label: "Form", start: 1500, value: "form" },
        ],
        duration: 1900,
        label: "Draw",
        start: 1100,
        value: "draw",
      },
    ],
    duration: 3200,
    label: "Checkout",
    start: 0,
    value: "run",
  },
];

export default () => (
  <>
    <Specimen className="w-[32rem]" name="An axis, a mark and a cell">
      <Waterfall
        aria-label="Requests"
        className="grid-cols-[auto_auto_minmax(0,1fr)]"
        defaultValue="script"
        items={requests}
      >
        <WaterfallHeaderRow>
          <WaterfallColumnHeader>Name</WaterfallColumnHeader>
          <WaterfallColumnHeader>Size</WaterfallColumnHeader>
          <WaterfallColumnHeader aria-label="Time">
            <WaterfallAxis maxTicks={5} />
            <WaterfallMark time={620}>Ready</WaterfallMark>
          </WaterfallColumnHeader>
        </WaterfallHeaderRow>
        {requests.map(({ label, size, value }) => (
          <WaterfallRow key={value} value={value}>
            <WaterfallRowHeader>{label}</WaterfallRowHeader>
            <WaterfallCell>{size}</WaterfallCell>
            <WaterfallBar />
          </WaterfallRow>
        ))}
      </Waterfall>
    </Specimen>
    <Specimen className="w-96" name="From data, with spans in spans">
      <Waterfall
        aria-label="Run"
        defaultExpanded={["run", "draw"]}
        items={run}
      />
    </Specimen>
    <Specimen className="w-96" name="Hover and focus">
      <Waterfall aria-label="Requests" items={requests.slice(0, 2)}>
        <WaterfallRow data-force="hover" value="document">
          <WaterfallRowHeader>Hover</WaterfallRowHeader>
          <WaterfallBar />
        </WaterfallRow>
        <WaterfallRow data-force="focus focus-visible" value="styles">
          <WaterfallRowHeader>Focus</WaterfallRowHeader>
          <WaterfallBar />
        </WaterfallRow>
      </Waterfall>
    </Specimen>
  </>
);
