import { ImageIcon, LayoutTemplateIcon } from "lucide-react";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuLinkIcon,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "../../components/ui/navigation-menu.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Bar = ({ force }: { force?: string }) => (
  <NavigationMenuList>
    <NavigationMenuItem value="library">
      <NavigationMenuTrigger data-force={force}>Library</NavigationMenuTrigger>
      <NavigationMenuContent>
        <NavigationMenuLink href="#templates">
          <NavigationMenuLinkIcon>
            <LayoutTemplateIcon aria-hidden />
          </NavigationMenuLinkIcon>
          Templates
        </NavigationMenuLink>
        <NavigationMenuLink href="#pictures">
          <NavigationMenuLinkIcon>
            <ImageIcon aria-hidden />
          </NavigationMenuLinkIcon>
          Pictures
        </NavigationMenuLink>
      </NavigationMenuContent>
    </NavigationMenuItem>
    <NavigationMenuItem value="help">
      <NavigationMenuTrigger>Help</NavigationMenuTrigger>
      <NavigationMenuContent className="w-48">
        <NavigationMenuLink href="#shortcuts">Shortcuts</NavigationMenuLink>
        <NavigationMenuLink href="#guides">Guides</NavigationMenuLink>
        <NavigationMenuLink href="#news">What is new</NavigationMenuLink>
      </NavigationMenuContent>
    </NavigationMenuItem>
    <NavigationMenuItem>
      <NavigationMenuLink current href="#pages">
        Pages
      </NavigationMenuLink>
    </NavigationMenuItem>
    <NavigationMenuItem>
      <NavigationMenuLink data-force={force} href="#canvas">
        Canvas
      </NavigationMenuLink>
    </NavigationMenuItem>
  </NavigationMenuList>
);

export default () => (
  <>
    <Specimen className="w-80" name="Each name opens its own panel">
      <NavigationMenu aria-label="Editor">
        <Bar />
      </NavigationMenu>
    </Specimen>
    <Specimen className="w-80" name="One panel for all, and a line under it">
      <NavigationMenu aria-label="Editor, one panel" className="pb-1">
        <Bar />
        <NavigationMenuIndicator />
        <NavigationMenuViewport />
      </NavigationMenu>
    </Specimen>
    <Specimen className="w-80" name="Down the side, and a line before it">
      <NavigationMenu
        aria-label="Editor, down the side"
        className="w-40 pl-1"
        orientation="vertical"
      >
        <Bar />
        <NavigationMenuIndicator />
      </NavigationMenu>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen className="w-80" key={name} name={name}>
        <NavigationMenu aria-label={`Editor, ${name}`}>
          <Bar force={force} />
        </NavigationMenu>
      </Specimen>
    ))}
  </>
);
