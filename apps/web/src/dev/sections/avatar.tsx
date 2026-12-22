import { UsersIcon } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "../../components/ui/avatar.tsx";
import { Specimen } from "../specimen.tsx";

const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#c9b8a0"/><circle cx="16" cy="13" r="6" fill="#5d4a36"/><circle cx="16" cy="32" r="11" fill="#5d4a36"/></svg>')}`;

export default () => (
  <>
    <Specimen name="Picture">
      <Avatar>
        <AvatarImage alt="Mira Okafor" src={picture} />
        <AvatarFallback>MO</AvatarFallback>
      </Avatar>
    </Specimen>
    <Specimen name="Initials, small to large">
      <div className="flex items-center gap-3">
        {(["sm", "default", "lg"] as const).map((size) => (
          <Avatar key={size} size={size}>
            <AvatarFallback>MO</AvatarFallback>
          </Avatar>
        ))}
      </div>
    </Specimen>
    <Specimen name="Icon">
      <Avatar>
        <AvatarFallback>
          <UsersIcon aria-label="Team" />
        </AvatarFallback>
      </Avatar>
    </Specimen>
  </>
);
