/**
 * Helpers for the browser walks (spec 12, Q1 and Q2): headless Chromium with a
 * virtual passkey, a passkey prompt counter, a throwaway Postgres container for
 * the real walk, and a box check. They run only when a walk test calls them.
 */

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";

import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import postgres from "postgres";

import { assertQaDatabaseUrl } from "../../../tools/qa/qa-letters.mjs";
import { WRITE_COPY } from "../../components/write/copy";
import { openLetter, parseBackupKey } from "../../lib/crypto";

/** The app the browser walks drive: a local production build. */
export const WALK_BASE_URL = "http://localhost:3000";

/** The two widths the walks run at (Q2.1). */
export const WALK_SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** One check's outcome. `expected` says what had to hold, so a defect can quote it. */
export type StepCheck = {
  ok: boolean;
  expected: string;
  message: string;
};

/* ---------------------------------------------------------------------------
 * Passkey prompt counting (Q1.2).
 * ------------------------------------------------------------------------- */

/**
 * Init script for `page.addInitScript`. It wraps `navigator.credentials.create`
 * and `navigator.credentials.get`, and records each call in
 * `window.__passkeyCalls` as `"create"` or `"get"` before the real call runs.
 * A call is counted even when the browser rejects it, so a cancelled prompt
 * still shows up. Plain string, so the page runs it unchanged.
 */
export const PASSKEY_INIT_SCRIPT = `(function () {
  var w = window;
  w.__passkeyCalls = [];
  var creds = w.navigator && w.navigator.credentials;
  if (!creds) return;
  ["create", "get"].forEach(function (kind) {
    var original = creds[kind];
    if (typeof original !== "function") return;
    creds[kind] = function () {
      w.__passkeyCalls.push(kind);
      return original.apply(this, arguments);
    };
  });
})();`;

/** The prompts this page has opened since it loaded, as `PASSKEY_INIT_SCRIPT` counted them. */
export async function passkeyCalls(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __passkeyCalls: string[] }).__passkeyCalls);
}

/**
 * Init script that records, in order, when the seal route's good answer reached
 * the page ("stored") and when wax with a pattern first showed ("sealed"). A
 * pattern before the answer would claim a seal that may not exist.
 */
export const SEAL_ORDER_INIT_SCRIPT = `(function () {
  var order = (window.__sealOrder = []);
  var real = window.fetch;
  window.fetch = function (input) {
    var url = new URL(input instanceof Request ? input.url : String(input), location.href);
    return real.apply(this, arguments).then(function (response) {
      if (url.pathname === "/api/letters/seal" && response.ok) order.push("stored");
      return response;
    });
  };
  new MutationObserver(function () {
    if (order.indexOf("sealed") < 0 && document.querySelector('[data-wax="sealed"]')) order.push("sealed");
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-wax"] });
})();`;

/** What `SEAL_ORDER_INIT_SCRIPT` recorded since the page loaded. */
export async function sealOrder(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __sealOrder: string[] }).__sealOrder);
}

/**
 * Opens the letter card on the Sealed screen and returns the letter's ID from
 * the link on it. The screen shows no link until a card is open.
 */
export async function letterIdFromCard(page: Page): Promise<string> {
  await page.getByRole("button", { name: WRITE_COPY.saveLetterCard, exact: true }).click();
  const link = await page.locator("[data-live-letter-card] [data-live-card-link]").textContent();
  const id = /\/l\/([A-Za-z0-9_-]+)$/.exec(link?.trim() ?? "")?.[1];
  if (!id) throw new Error("the letter card shows no letter link");
  return id;
}

/** Opens the backup key card on the Sealed screen, in place of its button. */
export async function openKeyCard(page: Page): Promise<void> {
  await page.getByRole("button", { name: WRITE_COPY.saveBackupKey, exact: true }).click();
  await page.locator("[data-live-backup-card]").waitFor({ state: "visible" });
}

/** Save a screenshot of what the page shows, in a folder git ignores. The name carries the size. */
export async function saveShot(page: Page, dir: string, name: string, width: number, height: number): Promise<void> {
  await page.screenshot({ path: path.join(dir, `${name}-${width}x${height}.png`) });
}

/** A box in CSS pixels, as `getBoundingClientRect` reports it. */
export type BoxRect = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/* ---------------------------------------------------------------------------
 * Browser, passkey, container and box helpers for the real walk.
 * ------------------------------------------------------------------------- */

/**
 * Start headless Chromium for the walk. It uses `CHROMIUM_PATH` when that is set,
 * otherwise Playwright's own build. The caller closes the browser.
 */
export async function launchWalkBrowser(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
}

let walkClients = 0;

/**
 * Give this context its own client address, so walks that run together don't
 * meet the limit on letters from one address.
 */
export async function asOwnClient(context: BrowserContext): Promise<void> {
  walkClients += 1;
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${walkClients}` });
}

/**
 * Attach a virtual WebAuthn authenticator to the page's target. It is an internal
 * CTAP2 platform authenticator with resident keys, user verification and the PRF
 * extension, so `navigator.credentials` calls complete without a real device.
 * Without `hasPrf` it is a device whose passkey can't lock a letter. Without
 * `isUserVerified` every prompt is refused, as when the writer closes it.
 * Returns the authenticator id that the CDP session reports.
 */
export async function attachPrfAuthenticator(page: Page, hasPrf = true, isUserVerified = true): Promise<string> {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable", { enableUI: false });
  const result = (await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified,
      hasPrf,
      automaticPresenceSimulation: true,
    },
  })) as { authenticatorId: string };
  return result.authenticatorId;
}

/** The image the walk database runs. It matches the image the Helm chart deploys. */
export const TEST_POSTGRES_IMAGE = "postgres:17-alpine";

/** The database created inside the throwaway container. */
export const TEST_DB_NAME = "revenant";

const TEST_DB_USER = "postgres";

/** A throwaway Postgres container. The URL holds the generated password, so never log it. */
export type TestPostgres = { name: string; databaseUrl: string };

/**
 * A new container name. It always contains "test", which the remover checks
 * before it removes anything.
 */
export function testContainerName(): string {
  return `revenant-test-pg-${randomBytes(4).toString("hex")}`;
}

/**
 * Run the docker CLI with the given argv. Returns trimmed stdout. Errors carry
 * docker's stderr, which never contains a secret, because secrets go through
 * `env` and never through argv.
 */
function runDocker(args: string[], env: NodeJS.ProcessEnv = process.env): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "docker",
      args,
      { env, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = stderr.trim() || error.message;
          reject(new Error(`docker ${args[0]} failed: ${detail}`));
          return;
        }
        resolve(stdout.trim());
      },
    );
  });
}

/**
 * The environment for one child command that needs the database. It is a fresh
 * object, so `DATABASE_URL` is passed to that command only and is never set on
 * `process.env`.
 */
export function databaseCommandEnv(databaseUrl: string): NodeJS.ProcessEnv {
  return { ...process.env, DATABASE_URL: databaseUrl };
}

/** Wait for the container's Postgres to accept TCP connections, up to `attempts` seconds. */
async function waitForPostgres(name: string, attempts: number): Promise<void> {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await runDocker([
        "exec",
        name,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        TEST_DB_USER,
      ]);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`Postgres in container ${name} did not accept connections in time`);
}

/**
 * Start a throwaway Postgres container on a free loopback port and wait until it
 * accepts connections. The password reaches docker through its environment, not
 * argv. If start-up fails, the container is removed before the error is thrown.
 */
export async function startTestPostgres(): Promise<TestPostgres> {
  const name = testContainerName();
  const password = randomBytes(18).toString("base64url");
  try {
    await runDocker(
      [
        "run",
        "-d",
        "--name",
        name,
        "-e",
        "POSTGRES_PASSWORD",
        "-e",
        `POSTGRES_DB=${TEST_DB_NAME}`,
        "-p",
        "127.0.0.1::5432",
        TEST_POSTGRES_IMAGE,
      ],
      { ...process.env, POSTGRES_PASSWORD: password },
    );
    const mapping = await runDocker(["port", name, "5432"]);
    const firstLine = mapping.split("\n")[0]?.trim() ?? "";
    const port = Number(firstLine.split(":").pop());
    if (!Number.isInteger(port) || port <= 0) {
      throw new Error(`could not read the host port of container ${name}`);
    }
    await waitForPostgres(name, 60);
    return {
      name,
      databaseUrl: `postgres://${TEST_DB_USER}:${encodeURIComponent(password)}@127.0.0.1:${port}/${TEST_DB_NAME}`,
    };
  } catch (error) {
    await removeTestPostgres(name).catch(() => undefined);
    throw error;
  }
}

/**
 * Force-remove a test container. It refuses any name without "test", so it cannot
 * remove a container it did not start. A container that is already gone is not an error.
 */
export async function removeTestPostgres(name: string): Promise<void> {
  if (!name.includes("test")) {
    throw new Error(`Refusing to remove container "${name}": its name must contain "test".`);
  }
  try {
    await runDocker(["rm", "-f", "-v", name]);
  } catch (error) {
    if (error instanceof Error && /No such container/i.test(error.message)) return;
    throw error;
  }
}

/** A database for one walk, and how to let go of it. */
export type WalkDatabase = { databaseUrl: string; stop: () => Promise<void> };

/**
 * The walk's own database: a new container, or the one `WALK_DATABASE_URL` names,
 * for a machine without Docker. That one must be a throwaway: its name must
 * contain "test" or "qa", or nothing starts. It is left as it is afterwards.
 */
export async function startWalkDatabase(
  env: Record<string, string | undefined> = process.env,
): Promise<WalkDatabase> {
  const given = env.WALK_DATABASE_URL;
  if (given) {
    assertQaDatabaseUrl(given);
    return { databaseUrl: given, stop: async () => undefined };
  }
  const { name, databaseUrl } = await startTestPostgres();
  return { databaseUrl, stop: () => removeTestPostgres(name) };
}

/** The stored envelope of a letter, as text. */
export async function storedEnvelope(databaseUrl: string, letterId: string): Promise<string> {
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    const [row] = await sql<{ envelope: string }[]>`SELECT envelope FROM letters WHERE id = ${letterId}`;
    if (!row) throw new Error("The sealed letter is not in the database.");
    return row.envelope;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Open the stored letter as its writer could after the date, and return what was sealed. */
export async function openStoredLetter(databaseUrl: string, letterId: string, keyText: string) {
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    const [row] = await sql<{ envelope: string; envelope_hash: string; server_secret: Buffer }[]>`
      SELECT envelope, envelope_hash, server_secret FROM letters WHERE id = ${letterId}`;
    if (!row) throw new Error("The sealed letter is not in the database.");
    const key = parseBackupKey(keyText);
    if (!key.ok) throw new Error("The key on the backup card does not parse.");
    const opened = await openLetter({
      envelope: JSON.parse(row.envelope),
      envelopeHash: row.envelope_hash,
      serverSecret: new Uint8Array(row.server_secret),
      backupKey: key.key,
    });
    if (!opened.ok) throw new Error(`The sealed letter did not open: ${opened.error.kind}.`);
    return { payload: opened.payload, envelope: row.envelope };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Slack, in CSS pixels, for subpixel rounding when a box is checked against the
 * box that holds it.
 */
export const BOX_INSIDE_TOLERANCE_PX = 0.5;

/**
 * Whether `inner` lies fully inside `outer` on every side, within `tolerance`.
 * An empty inner box (zero width or height) is not inside anything, so it fails.
 */
export function rectInside(
  inner: BoxRect,
  outer: BoxRect,
  tolerance: number = BOX_INSIDE_TOLERANCE_PX,
): boolean {
  if (inner.right <= inner.left || inner.bottom <= inner.top) return false;
  return (
    inner.left >= outer.left - tolerance &&
    inner.right <= outer.right + tolerance &&
    inner.top >= outer.top - tolerance &&
    inner.bottom <= outer.bottom + tolerance
  );
}

/** One check for `rectInside`, with both boxes in the message so a failure shows the geometry. */
export function checkRectInside(
  label: string,
  inner: BoxRect,
  outer: BoxRect,
): StepCheck {
  const expected = `${label} sits fully inside its container`;
  const geometry = `inner ${JSON.stringify(inner)}, outer ${JSON.stringify(outer)}`;
  if (rectInside(inner, outer)) {
    return { ok: true, expected, message: `PASS ${expected}` };
  }
  return { ok: false, expected, message: `FAIL ${label} is not fully inside its container (${geometry})` };
}
