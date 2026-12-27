import type { AppLink } from "@ultrapaint/contracts/app-link";
import { describe, expect, it } from "vitest";
import { linkTarget } from "./link-target.ts";
import type { Project } from "./projects.ts";

const local = (path: string): Project => ({
  id: `local ${path}`,
  kind: "local",
  name: path,
  path,
});
const ssh = (host: string, path: string): Project => ({
  host,
  id: `${host} ${path}`,
  kind: "ssh",
  name: path,
  path,
});

/** What a link leads to on the machine `laptop`, by the project's id or what is asked. */
const leadsTo = (
  link: Omit<AppLink, "place">,
  projects: readonly Project[],
  folderHere = false
) => {
  const target = linkTarget(
    { place: "/", ...link },
    { folderHere, machine: "laptop", projects }
  );
  return target._tag === "Project" ? target.project.id : target;
};

describe("linkTarget", () => {
  it("is the project of the list with the link's folder on this machine", () => {
    expect(
      leadsTo({ machine: "Laptop.local", project: "/work/shop" }, [
        ssh("devbox", "/work/shop"),
        local("/work/shop"),
      ])
    ).toBe("local /work/shop");
  });

  it("is a folder to ask about when the list does not have it", () => {
    expect(
      leadsTo({ machine: "laptop", project: "/work/shop" }, [], true)
    ).toEqual({ _tag: "Folder", folder: "/work/shop" });
  });

  it("is the project on the machine the browser reached, not a folder here of the same path", () => {
    const projects = [
      local("/work/shop"),
      ssh("other", "/work/shop"),
      ssh("me@devbox", "/work/shop"),
    ];
    expect(
      leadsTo(
        { host: "devbox.lan", machine: "a1b2c3", project: "/work/shop" },
        projects,
        true
      )
    ).toBe("me@devbox /work/shop");
    expect(
      leadsTo(
        { host: "10.0.0.4", machine: "devbox", project: "/work/shop" },
        projects,
        true
      )
    ).toBe("me@devbox /work/shop");
  });

  it("knows a folder typed under the home of its machine", () => {
    for (const home of ["/home/me", "/Users/me", "/root"]) {
      expect(
        leadsTo(
          { host: "devbox", machine: "devbox", project: `${home}/shop` },
          [ssh("devbox", "~/shop")]
        )
      ).toBe("devbox ~/shop");
    }
  });

  it("is the only remote project with that folder when its host is an alias", () => {
    const link = {
      host: "10.0.0.4",
      machine: "a1b2c3",
      project: "/work/shop",
    };
    expect(leadsTo(link, [ssh("work", "/work/shop")])).toBe("work /work/shop");
    // Two could be the one: the person says which.
    expect(
      leadsTo(link, [ssh("work", "/work/shop"), ssh("spare", "/work/shop")])
    ).toEqual({ _tag: "Connect", host: "10.0.0.4", path: "/work/shop" });
  });

  it("does not take two addresses that start alike for one machine", () => {
    expect(
      leadsTo({ host: "10.0.0.4", machine: "a1b2c3", project: "/work/shop" }, [
        ssh("10.0.0.5", "/work/shop"),
        ssh("10.0.0.6", "/work/shop"),
      ])
    ).toEqual({ _tag: "Connect", host: "10.0.0.4", path: "/work/shop" });
  });

  it("is this machine's project under a name the machine had before, or none", () => {
    const projects = [local("/work/shop")];
    expect(
      leadsTo({ machine: "laptop-7", project: "/work/shop" }, projects)
    ).toBe("local /work/shop");
    expect(leadsTo({ project: "/work/shop" }, projects)).toBe(
      "local /work/shop"
    );
  });

  it("is a machine to connect to when no project names it, whatever folder is here", () => {
    expect(
      leadsTo(
        { host: "devbox.lan", machine: "devbox", project: "/work/shop" },
        [local("/work/shop")],
        true
      )
    ).toEqual({ _tag: "Connect", host: "devbox.lan", path: "/work/shop" });
  });
});
