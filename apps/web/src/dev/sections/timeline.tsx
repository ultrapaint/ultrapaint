import { CheckIcon, ClockIcon, ImageIcon } from "lucide-react";
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "../../components/ui/timeline.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const events = [
  {
    at: "2026-11-02T09:10",
    icon: <CheckIcon />,
    status: "complete",
    text: "Two pages and the header.",
    time: "09:10",
    title: "Saved a version",
  },
  {
    at: "2026-11-02T09:42",
    icon: <ImageIcon />,
    status: "current",
    text: "Checkout, at three widths.",
    time: "09:42",
    title: "Pictures drawn",
  },
  {
    at: "2026-11-02T10:00",
    icon: <ClockIcon />,
    status: "upcoming",
    text: "Once the pictures are in.",
    time: "10:00",
    title: "Review",
  },
] as const;

const items = ({ force, icons }: { force?: string; icons?: boolean } = {}) =>
  events.map(({ at, icon, status, text, time, title }, i) => (
    <TimelineItem
      data-force={i === 0 ? force : undefined}
      key={title}
      status={status}
    >
      <TimelineMarker>{icons ? icon : null}</TimelineMarker>
      <TimelineConnector />
      <TimelineTitle>{title}</TimelineTitle>
      <TimelineTime dateTime={at}>{time}</TimelineTime>
      <TimelineDescription>{text}</TimelineDescription>
    </TimelineItem>
  ));

export default () => (
  <>
    <Specimen className="w-72" name="Done, current, to come">
      <Timeline aria-label="Today">{items()}</Timeline>
    </Specimen>
    <Specimen className="w-72" name="With icons">
      <Timeline aria-label="Today">{items({ icons: true })}</Timeline>
    </Specimen>
    {FORCED.slice(1, 2).map(({ force, name }) => (
      <Specimen className="w-72" key={name} name={name}>
        <Timeline aria-label="Today">{items({ force })}</Timeline>
      </Specimen>
    ))}
    <Specimen className="w-full max-w-xl" name="Horizontal">
      <Timeline aria-label="Today" orientation="horizontal">
        {items()}
      </Timeline>
    </Specimen>
  </>
);
