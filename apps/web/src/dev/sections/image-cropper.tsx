import type { ComponentProps } from "react";
import {
  ImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "../../components/ui/image-cropper.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

/** A landscape of flat shapes, so nothing is fetched. */
const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="#d9e3e0"/><circle cx="470" cy="120" r="46" fill="#e0a33a"/><path d="M0 300 180 130 330 290 430 210 640 340V420H0Z" fill="#6f8f7f"/><path d="M0 360 240 270 640 390V420H0Z" fill="#3f5f51"/></svg>'
)}`;

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

const Cropped = ({
  force,
  frame,
  ...props
}: Partial<ComponentProps<typeof ImageCropper>> & {
  force?: string;
  frame?: boolean;
}) => (
  <ImageCropper
    aria-label="Cover"
    mode={frame ? "frame" : "box"}
    src={PICTURE}
    {...props}
  >
    <ImageCropperViewport>
      <ImageCropperImage alt="Hills under a low sun" />
      <ImageCropperSelection data-force={force}>
        <ImageCropperGrid />
      </ImageCropperSelection>
      {frame
        ? null
        : HANDLES.map((position) => (
            <ImageCropperHandle
              data-force={position === "se" ? force : undefined}
              key={position}
              position={position}
            />
          ))}
    </ImageCropperViewport>
    <div className="flex items-center gap-1">
      <ImageCropperZoom data-force={force} />
      <ImageCropperRotate />
      <ImageCropperFlip />
      <ImageCropperFlip direction="vertical" />
    </div>
  </ImageCropper>
);

export default () => (
  <>
    <Specimen className="w-72" name="A part of the picture">
      <Cropped />
    </Specimen>
    <Specimen className="w-72" name="The picture moves in a round frame">
      <Cropped aspectRatio={1} frame shape="circle" />
    </Specimen>
    <Specimen className="w-72" name="Focus">
      <Cropped force={FORCED[1].force} />
    </Specimen>
    <Specimen className="w-72" name="Disabled">
      <Cropped disabled />
    </Specimen>
    <Specimen className="w-72" name="A picture that did not load">
      <Cropped src="data:image/png;base64,AA" />
    </Specimen>
  </>
);
