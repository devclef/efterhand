// Tests for the Fetch_Job's adapter wiring (spec 08-judge-polish, task 16; design.md
// "The daily figure fetch", "Adapters"). Every download goes through a stub
// fetcher that answers 500, so no test touches the network, and the failure
// reasons prove which requests were made.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CATALOGUE } from "@/lib/figures";

import { createFetchAdapters } from "./fetch-adapters";
import { ColumnMovedError, failureReason } from "./fetch-job";
import { BULLETIN_PAGE } from "./oil-bulletin";
import type { FetchResult } from "./types";
import {
  buildXlsx,
  emptyCell,
  numberCell,
  serialCell,
  textCell,
  type CellSpec,
} from "./test-support/workbook";

/** A fetcher that answers every request with HTTP 500 and records each URL. */
function failingFetcher(): { urls: string[]; fetcher: (url: string) => Promise<FetchResult> } {
  const urls: string[] = [];
  return {
    urls,
    fetcher: async (url: string): Promise<FetchResult> => {
      urls.push(url);
      return { status: 500, url, body: new Uint8Array([0]) };
    },
  };
}

function hostOf(url: string): string {
  return new URL(url).host;
}

describe("createFetchAdapters", () => {
  it("has one adapter per Catalogue series", () => {
    const adapters = createFetchAdapters({ fetcher: failingFetcher().fetcher });

    expect(Object.keys(adapters).sort()).toEqual(
      CATALOGUE.map((c) => c.metric.id).sort(),
    );
  });

  it("downloads each EIA series from the EIA host, and a failure keeps its reason token", async () => {
    const stub = failingFetcher();
    const adapters = createFetchAdapters({ fetcher: stub.fetcher });

    const adapter = adapters["us-gasoline-regular"];
    const outcome = await adapter().then(
      () => null,
      (err: unknown) => err,
    );

    expect(failureReason(outcome)).toBe("http 500");
    expect(stub.urls).toHaveLength(1);
    expect(hostOf(stub.urls[0])).toBe("www.eia.gov");
    expect(stub.urls[0]).toContain("EMM_EPMR_PTE_NUS_DPG");
  });

  it("makes one Weekly Oil Bulletin download for both EU series", async () => {
    const stub = failingFetcher();
    const adapters = createFetchAdapters({ fetcher: stub.fetcher });

    const results = await Promise.allSettled([
      adapters["eu-petrol-euro95"](),
      adapters["eu-diesel"](),
    ]);

    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    // The page request failed, so the workbook was never requested, and the two
    // series share the one request made.
    expect(stub.urls).toHaveLength(1);
    expect(hostOf(stub.urls[0])).toBe("energy.ec.europa.eu");
  });

  it("reuses one run's download when the same EIA series is read twice", async () => {
    const stub = failingFetcher();
    const adapters = createFetchAdapters({ fetcher: stub.fetcher });

    await Promise.allSettled([adapters["us-diesel"](), adapters["us-diesel"]()]);

    expect(stub.urls).toHaveLength(1);
  });
});

// --- Bulletin column check and gaps (issue 21) -------------------------------
//
// FIXTURES. The Bulletin page is the recorded excerpt from `__recorded__`; the
// workbooks are clearly-fake Bulletin-shaped files built in this test with the
// test-support writer. Every number below is invented here and is not a
// published figure (data-integrity.md).

const RECORDED_DIR = join(dirname(fileURLToPath(import.meta.url)), "__recorded__");
const BULLETIN_HTML = readFileSync(join(RECORDED_DIR, "oil-bulletin-page.html"), "utf8");
const GASOLINE_URL = "https://www.eia.gov/dnav/pet/hist_xls/EMM_EPMR_PTE_NUS_DPGw.xls";
const GASOLINE_BYTES = new Uint8Array(readFileSync(join(RECORDED_DIR, "eia-gasoline.xls")));
const RESOLVED_FILE_URL =
  "https://energy.ec.europa.eu/document/download/906e60ca-8b6a-44e7-8589-652854d2fd3f_en?filename=Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx";

const EURO95 = "EU_price_with_tax_euro95";
const EU_DIESEL = "EU_price_with_tax_diesel";
const LABEL = "Consumer prices of petroleum products inclusive of duties and taxes";

// 1900 date-system serials for in-window Mondays.
const SERIAL_2026_10_19 = 46314;
const SERIAL_2026_10_26 = 46321;
const SERIAL_2026_11_02 = 46328;

/**
 * FIXTURE: a fake Bulletin workbook. `moved` puts euro95 in column E instead of
 * the catalogue's C. The diesel column holds an empty cell on 2026-10-26 and a
 * text cell on 2026-11-02, so the adapter reports two gaps for diesel.
 */
function fakeBulletin(moved: boolean): Uint8Array {
  const euro = (n: number): CellSpec => numberCell(n);
  const header: CellSpec[] = moved
    ? [textCell(LABEL), textCell("CTR"), emptyCell(), textCell(EU_DIESEL), textCell(EURO95)]
    : [textCell(LABEL), textCell("CTR"), textCell(EURO95), textCell(EU_DIESEL)];
  const units: CellSpec[] = moved
    ? [textCell("Date"), emptyCell(), emptyCell(), textCell("1000 l"), textCell("1000 l")]
    : [textCell("Date"), emptyCell(), textCell("1000 l"), textCell("1000 l")];
  const row = (serial: number, e: number, d: CellSpec): CellSpec[] =>
    moved
      ? [serialCell(serial, "dd/mm/yy"), textCell("EU_"), emptyCell(), d, euro(e)]
      : [serialCell(serial, "dd/mm/yy"), textCell("EU_"), euro(e), d];
  return buildXlsx({
    sheets: [
      {
        name: "Prices with taxes",
        rows: [
          header,
          [],
          units,
          row(SERIAL_2026_10_19, 1111.0, numberCell(2222.0)),
          row(SERIAL_2026_10_26, 1112.0, emptyCell()),
          row(SERIAL_2026_11_02, 1113.0, textCell("n/a")),
        ],
      },
    ],
  });
}

/** FIXTURE fetcher: the recorded page and EIA excerpt, and a fake Bulletin workbook. */
function bulletinFetcher(workbook: Uint8Array): (url: string) => Promise<FetchResult> {
  return async (url: string): Promise<FetchResult> => {
    if (url === BULLETIN_PAGE) {
      return { status: 200, url, body: new TextEncoder().encode(BULLETIN_HTML) };
    }
    if (url === RESOLVED_FILE_URL) return { status: 200, url, body: workbook };
    if (url === GASOLINE_URL) return { status: 200, url, body: GASOLINE_BYTES };
    return { status: 500, url, body: new Uint8Array([0]) };
  };
}

const fixedNow = (): Date => new Date("2026-11-05T12:00:00Z");

describe("createFetchAdapters: Bulletin column check", () => {
  it("fails only the series whose column moved, with the column moved token", async () => {
    const adapters = createFetchAdapters({
      fetcher: bulletinFetcher(fakeBulletin(true)),
      now: fixedNow,
    });

    const [petrol, diesel] = await Promise.allSettled([
      adapters["eu-petrol-euro95"](),
      adapters["eu-diesel"](),
    ]);

    expect(petrol.status).toBe("rejected");
    const err = (petrol as PromiseRejectedResult).reason;
    expect(err).toBeInstanceOf(ColumnMovedError);
    expect(failureReason(err)).toBe(
      "column moved: EU_price_with_tax_euro95 catalogue C found E",
    );
    expect(diesel.status).toBe("fulfilled");
  });

  it("passes the Bulletin series' gaps through", async () => {
    const adapters = createFetchAdapters({
      fetcher: bulletinFetcher(fakeBulletin(false)),
      now: fixedNow,
    });

    const diesel = await adapters["eu-diesel"]();
    const petrol = await adapters["eu-petrol-euro95"]();

    expect(diesel.gaps).toEqual([
      { period: "2026-10-26", reason: "no_number" },
      { period: "2026-11-02", reason: "not_a_number" },
    ]);
    expect(diesel.points.map((p) => p.period)).toEqual(["2026-10-19"]);
    expect(petrol.gaps).toEqual([]);
  });

  it("passes the EIA result's gaps through", async () => {
    const adapters = createFetchAdapters({
      fetcher: bulletinFetcher(fakeBulletin(false)),
      now: fixedNow,
    });

    const gasoline = await adapters["us-gasoline-regular"]();

    expect(Array.isArray(gasoline.gaps)).toBe(true);
  });
});
