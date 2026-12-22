import type { ComponentProps } from "react";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "../../components/ui/color-picker.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const SWATCHES = ["#3f7d58", "#c2553d", "#e0a33a", "#4a6fa5", "#ffffff"];

const Whole = ({
  force,
  invalid,
  ...props
}: ComponentProps<typeof ColorPicker> & {
  force?: string;
  invalid?: boolean;
}) => (
  <ColorPicker aria-label="Fill" defaultValue="#3f7d58cc" {...props}>
    <ColorPickerArea>
      <ColorPickerAreaThumb data-force={force} />
    </ColorPickerArea>
    <ColorPickerSlider channel="hue">
      <ColorPickerSliderThumb data-force={force} />
    </ColorPickerSlider>
    <ColorPickerSlider channel="alpha">
      <ColorPickerSliderThumb />
    </ColorPickerSlider>
    <div className="flex items-center gap-1.5">
      <ColorPickerSwatch />
      <ColorPickerInput
        aria-invalid={invalid}
        aria-label="Hex"
        data-force={force}
      />
      <ColorPickerEyeDropper />
    </div>
    <ColorPickerSwatches aria-label="Colours of the page">
      {SWATCHES.map((color, index) => (
        <ColorPickerSwatchItem
          data-force={index === 1 ? force : undefined}
          key={color}
          value={color}
        />
      ))}
    </ColorPickerSwatches>
  </ColorPicker>
);

export default () => (
  <>
    <Specimen name="Every part">
      <Whole />
    </Specimen>
    <Specimen name="A chosen swatch">
      <Whole defaultValue="#c2553d" />
    </Specimen>
    <Specimen name="White">
      <Whole defaultValue="#ffffff" />
    </Specimen>
    <Specimen name="An area painted, and channels as numbers">
      <ColorPicker
        aria-label="Accent"
        defaultValue="oklch(0.65 0.15 150)"
        space="oklch"
      >
        <ColorPickerArea>
          <ColorPickerAreaCanvas />
          <ColorPickerAreaThumb />
        </ColorPickerArea>
        <div className="flex gap-1.5">
          <ColorPickerChannelInput aria-label="Lightness" channel="lightness" />
          <ColorPickerChannelInput aria-label="Chroma" channel="chroma" />
          <ColorPickerChannelInput aria-label="Hue" channel="hue" />
        </div>
      </ColorPicker>
    </Specimen>
    <Specimen name="Upright channels">
      <ColorPicker aria-label="Stroke" defaultValue="#4a6fa5">
        <div className="flex gap-4 p-2">
          <ColorPickerSlider channel="hue" orientation="vertical">
            <ColorPickerSliderThumb />
          </ColorPickerSlider>
          <ColorPickerSlider channel="alpha" orientation="vertical">
            <ColorPickerSliderThumb />
          </ColorPickerSlider>
        </div>
      </ColorPicker>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Whole force={force} />
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <Whole disabled />
    </Specimen>
    <Specimen name="Invalid">
      <Whole invalid />
    </Specimen>
  </>
);
