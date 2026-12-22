import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPanel,
  StepperPrevious,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "../../components/ui/stepper.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const steps = [
  {
    about: "Where it is",
    text: "Choose the project's folder.",
    title: "Folder",
  },
  {
    about: "How it runs",
    text: "Name the command that serves it.",
    title: "Server",
  },
  { about: "What it takes", text: "Pick the tokens to keep.", title: "Tokens" },
];

const list = ({
  disabled,
  force,
}: {
  disabled?: string;
  force?: string;
} = {}) => (
  <StepperList>
    {steps.map(({ about, title }, i) => (
      <StepperItem disabled={title === disabled} key={title} value={title}>
        <StepperTrigger data-force={i === 0 ? force : undefined}>
          <StepperIndicator>{i + 1}</StepperIndicator>
        </StepperTrigger>
        <StepperTitle>{title}</StepperTitle>
        <StepperDescription>{about}</StepperDescription>
        {i < steps.length - 1 && <StepperSeparator />}
      </StepperItem>
    ))}
  </StepperList>
);

export default () => (
  <>
    <Specimen
      className="w-full max-w-xl"
      name="One done, one current, one to come"
    >
      <Stepper aria-label="Set up" defaultValue="Server">
        {list()}
        {steps.map(({ text, title }) => (
          <StepperPanel key={title} value={title}>
            {text}
          </StepperPanel>
        ))}
        <div className="flex gap-2">
          <StepperPrevious>Back</StepperPrevious>
          <StepperNext>Next</StepperNext>
        </div>
      </Stepper>
    </Specimen>
    <Specimen name="Vertical">
      <Stepper aria-label="Set up" defaultValue="Server" orientation="vertical">
        {list()}
      </Stepper>
    </Specimen>
    <Specimen name="A step that cannot be chosen">
      <Stepper aria-label="Set up" defaultValue="Folder" orientation="vertical">
        {list({ disabled: "Server" })}
      </Stepper>
    </Specimen>
    {FORCED.slice(1, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Stepper
          aria-label="Set up"
          defaultValue="Server"
          orientation="vertical"
        >
          {list({ force })}
        </Stepper>
      </Specimen>
    ))}
  </>
);
