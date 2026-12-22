import type { ComponentProps } from "react";
import {
  Carousel,
  CarouselContent,
  CarouselIndicator,
  CarouselIndicatorGroup,
  CarouselItem,
  CarouselNext,
  CarouselPlayToggle,
  CarouselPrevious,
  CarouselViewport,
} from "../../components/ui/carousel.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const PAGES = ["Home", "Pricing", "Checkout", "Account"];

const Pages = ({ basis }: { basis?: string }) => (
  <CarouselContent>
    {PAGES.map((page) => (
      <CarouselItem className={basis} key={page}>
        <div className="flex h-28 items-center justify-center rounded-lg bg-muted font-body">
          {page}
        </div>
      </CarouselItem>
    ))}
  </CarouselContent>
);

const Dots = ({ force }: { force?: string }) => (
  <CarouselIndicatorGroup aria-label="Pages">
    {PAGES.map((page, index) => (
      <CarouselIndicator
        aria-label={page}
        data-force={index === 2 ? force : undefined}
        key={page}
        page={index + 1}
      />
    ))}
  </CarouselIndicatorGroup>
);

const Shown = ({
  basis,
  force,
  play,
  ...props
}: ComponentProps<typeof Carousel> & {
  basis?: string;
  force?: string;
  play?: boolean;
}) => (
  <Carousel aria-label="Pages" {...props}>
    <CarouselViewport>
      <Pages basis={basis} />
    </CarouselViewport>
    <div className="flex items-center justify-between">
      <CarouselPrevious data-force={force} />
      <Dots force={force} />
      {play ? <CarouselPlayToggle /> : null}
      <CarouselNext />
    </div>
  </Carousel>
);

export default () => (
  <>
    <Specimen className="w-72" name="One to a view, at its first">
      <Shown />
    </Specimen>
    <Specimen className="w-72" name="Two to a view">
      <Shown basis="basis-[calc(50%-4px)]" defaultPage={1} />
    </Specimen>
    <Specimen className="w-72" name="Turns on its own, paused">
      <Shown defaultPage={2} loop play />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen className="w-72" key={name} name={name}>
        <Shown defaultPage={2} force={force} />
      </Specimen>
    ))}
    <Specimen className="w-72" name="Down the page">
      <Carousel aria-label="Pages, stacked" orientation="vertical">
        <CarouselPrevious className="self-center" />
        <CarouselViewport className="h-28">
          <Pages />
        </CarouselViewport>
        <CarouselNext className="self-center" />
      </Carousel>
    </Specimen>
  </>
);
