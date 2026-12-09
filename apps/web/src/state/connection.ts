import {
  Connection,
  type ConnectionState,
} from "@ultrapaint/client-runtime/connection";
import { Effect } from "effect";
import { create } from "zustand";
import { serverUrlWhenTold } from "../platform.ts";

interface ConnectionStore {
  connection: Connection;
  state: ConnectionState;
}

export const useConnection = create<ConnectionStore>((set) => ({
  connection: new Connection({
    onState: (state) => set({ state }),
    url: Effect.promise(serverUrlWhenTold),
  }),
  state: "connecting",
}));

export const api = () => useConnection.getState().connection;
