import { Button } from "../../components/ui/button.tsx";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "../../components/ui/drawer.tsx";
import { Specimen } from "../specimen.tsx";

const SIDES = ["bottom", "right", "left", "top"] as const;

export default () => (
  <>
    {SIDES.map((side) => (
      <Specimen key={side} name={`From the ${side}`}>
        <Drawer side={side}>
          <DrawerTrigger render={<Button variant="outline" />}>
            Page settings, {side}
          </DrawerTrigger>
          <DrawerContent>
            {side === "bottom" ? <DrawerHandle /> : null}
            <DrawerHeader>
              <DrawerTitle>Page settings</DrawerTitle>
              <DrawerDescription>
                Its address changes with its name.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerFooter>
              <DrawerClose render={<Button variant="outline" />}>
                Cancel
              </DrawerClose>
              <DrawerClose render={<Button />}>Save</DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      </Specimen>
    ))}
    <Specimen name="Rests at half, then opens whole">
      <Drawer snapPoints={[0.5, 1]}>
        <DrawerTrigger render={<Button variant="outline" />}>
          Page history
        </DrawerTrigger>
        <DrawerContent className="h-[85dvh]">
          <DrawerHandle />
          <DrawerTitle>Page history</DrawerTitle>
        </DrawerContent>
      </Drawer>
    </Specimen>
  </>
);
