import { createContext } from "react";
import { BoxTravel } from "./BoxTravel";

/** The tab's travelling box. A test provides its own. */
export const BoxTravelContext = createContext(new BoxTravel());
