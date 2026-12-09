import {
  Connection,
  type ConnectionState,
} from "@ultrapaint/client-runtime/connection";
import { Effect } from "effect";
import { create } from "zustand";
import { onServerTold } from "../platform.ts";

interface ConnectionStore {
  connection: Connection;
  state: ConnectionState;
}

export const useConnection = create<ConnectionStore>((set) => ({
  connection: new Connection({
    onState: (state) => set({ state }),
    // Asked again for each session; a session cut while it waits stops waiting.
    url: Effect.callback<string>((resume) => {
      const stop = onServerTold((url) => resume(Effect.succeed(url)));
      return Effect.sync(stop);
    }),
  }),
  state: "connecting",
}));

export const api = () => useConnection.getState().connection;
