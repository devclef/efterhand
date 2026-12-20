// Feature: 07-judge-journey
//
// The Demo chip in the Top_Bar can be turned on by a child of the Scene. The
// Top_Bar sits above the page content (SceneShell renders it first), so the
// child reports up through DemoChipReportContext and SceneShell holds the flag
// for the Top_Bar, the same way StageReportContext works. A live demo letter's
// Opening_Flow turns the chip on once its header says the letter is a demo.
// A real letter never reports, so its Top_Bar shows no chip.
//
// DemoChipContext carries the flag to the Top_Bar. Null on the report side
// means no Scene listens, and the report does nothing.

import { createContext, useContext } from "react";

/** Whether the Top_Bar shows the Demo chip because a child turned it on. */
export const DemoChipContext = createContext<boolean>(false);

export function useDemoChipOn(): boolean {
  return useContext(DemoChipContext);
}

/** The callback a Demo chip flag is reported through, or null when nothing listens. */
export const DemoChipReportContext = createContext<
  ((on: boolean) => void) | null
>(null);

export function useDemoChipReport(): ((on: boolean) => void) | null {
  return useContext(DemoChipReportContext);
}
