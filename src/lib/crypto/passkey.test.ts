// Passkey_Module tests (requirements R7, design.md Properties 9 and 10).
//
// Every test uses the fake Authenticator_Port, so no WebAuthn or DOM is needed.
// The call-order tests call each function without `await` and check the port
// was already called once, which is the first-async-step rule.

import { describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import type {
  AuthenticatorPort,
  PortCreateOptions,
  PortGetOptions,
} from "./authenticator-port";
import {
  CHALLENGE_BYTES,
  CREDENTIAL_ID_MAX_BYTES,
  PASSKEY_RP_NAME,
  PASSKEY_TIMEOUT_MS,
  PRF_OUTPUT_BYTES,
  PRF_SALT_BYTES,
  USER_ID_BYTES,
  assertPasskey,
  confirmPasskey,
  createPasskey,
  getSealingPasskey,
  openShelf,
} from "./passkey";
import {
  SHELF_SALT,
  decryptShelfName,
  deriveShelfNameKey,
  deriveShelfToken,
  encryptShelfName,
} from "./shelf";
import { createFakeAuthenticator } from "./testing/fake-authenticator";
import { BRAND } from "../brand";
import type { FakeAuthenticator } from "./testing/fake-authenticator";

const RP_ID = "revenant.devclef.se";
const LETTER_NAME = BRAND.passkey.userName("5 Nov 2030");

/** A port that returns a fixed credential ID from `get`, to test a mismatch. */
function portReturningOtherCredential(fake: FakeAuthenticator): AuthenticatorPort {
  return {
    isAvailable: () => fake.isAvailable(),
    create: (options) => fake.create(options),
    get: async (options) => {
      const result = await fake.get(options);
      return {
        credentialId: result.credentialId.map((b) => b ^ 0x01),
        prfResult: result.prfResult,
        secondPrfOutput: result.secondPrfOutput,
      };
    },
  };
}

describe("createPasskey", () => {
  it("calls port.create synchronously, before any await", async () => {
    const fake = createFakeAuthenticator();
    const pending = createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    expect(fake.calls.length).toBe(1);
    expect(fake.calls[0].method).toBe("create");
    await pending;
  });

  it("uses the name given to createPasskey as userName and userDisplayName", async () => {
    const fake = createFakeAuthenticator();
    const name = BRAND.passkey.userName("5 Nov 2030");
    await createPasskey(fake, { rpId: RP_ID, userName: name });
    const options = fake.calls[0].options as unknown as Record<string, unknown>;
    expect(options.userName).toBe(name);
    expect(options.userDisplayName).toBe(name);
    expect(name).toBe("Efterhand letter · opens 5 Nov 2030");
  });

  it("sends the R7.2 create options", async () => {
    const fake = createFakeAuthenticator();
    await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    const options = fake.calls[0].options as unknown as Record<string, unknown>;

    expect(options.rpId).toBe(RP_ID);
    expect(options.rpName).toBe(BRAND.passkey.rpName);
    expect(PASSKEY_RP_NAME).toBe(BRAND.passkey.rpName);
    expect(options.userName).toBe(LETTER_NAME);
    expect(options.userDisplayName).toBe(LETTER_NAME);

    const userId = options.userId as Uint8Array;
    expect(userId).toBeInstanceOf(Uint8Array);
    expect(userId.length).toBe(USER_ID_BYTES);
    expect(USER_ID_BYTES).toBe(16);

    const challenge = options.challenge as Uint8Array;
    expect(challenge.length).toBe(CHALLENGE_BYTES);
    expect(CHALLENGE_BYTES).toBe(32);

    expect(options.pubKeyCredParams).toEqual([
      { type: "public-key", alg: -7 },
      { type: "public-key", alg: -257 },
    ]);
    expect(options.residentKey).toBe("required");
    expect(options.userVerification).toBe("required");
    expect(options.attestation).toBe("none");
    expect(options.timeoutMs).toBe(120_000);
    expect(PASSKEY_TIMEOUT_MS).toBe(120_000);

    const prfSalt = options.prfSalt as Uint8Array;
    expect(prfSalt.length).toBe(PRF_SALT_BYTES);
    expect(PRF_SALT_BYTES).toBe(32);
  });

  it("never sends an authenticatorAttachment", async () => {
    const fake = createFakeAuthenticator();
    await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    expect(Object.keys(fake.calls[0].options)).not.toContain(
      "authenticatorAttachment",
    );
  });

  it("returns the credential, the salt and the created PRF on success", async () => {
    const fake = createFakeAuthenticator({ createPrf: "results" });
    const result = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.credentialId.length).toBeGreaterThan(0);
    expect(result.credentialId.length).toBeLessThanOrEqual(
      CREDENTIAL_ID_MAX_BYTES,
    );
    expect(result.prfSalt).toEqual(
      fake.calls[0].options.prfSalt as Uint8Array,
    );
    expect(result.createdPrf?.length).toBe(PRF_OUTPUT_BYTES);
  });

  it("returns createdPrf null when create carried no PRF", async () => {
    const fake = createFakeAuthenticator({ createPrf: "none" });
    const result = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    expect(result).toMatchObject({ ok: true, createdPrf: null });
  });

  it("reports unsupported when the port is not available", async () => {
    const fake = createFakeAuthenticator({ available: false });
    const result = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    expect(result).toEqual({ ok: false, reason: "unsupported" });
    expect(fake.calls.length).toBe(0);
  });

  it("reports cancelled when the user dismisses the prompt", async () => {
    const fake = createFakeAuthenticator({ failure: "cancel_create" });
    expect(await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME })).toEqual({
      ok: false,
      reason: "cancelled",
    });
  });

  it("reports failed for any other port error", async () => {
    const fake = createFakeAuthenticator({ failure: "error_create" });
    expect(await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME })).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("reports failed for an empty credential ID", async () => {
    const empty: AuthenticatorPort = {
      isAvailable: () => true,
      create: async () => ({
        credentialId: new Uint8Array(0),
        prfResult: null,
        secondPrfOutput: null,
      }),
      get: async () => {
        throw new Error("not used");
      },
    };
    expect(await createPasskey(empty, { rpId: RP_ID, userName: LETTER_NAME })).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("reports failed for an oversized credential ID", async () => {
    const big: AuthenticatorPort = {
      isAvailable: () => true,
      create: async () => ({
        credentialId: new Uint8Array(CREDENTIAL_ID_MAX_BYTES + 1),
        prfResult: null,
        secondPrfOutput: null,
      }),
      get: async () => {
        throw new Error("not used");
      },
    };
    expect(await createPasskey(big, { rpId: RP_ID, userName: LETTER_NAME })).toEqual({
      ok: false,
      reason: "failed",
    });
  });
});

describe("confirmPasskey", () => {
  async function created(fake: FakeAuthenticator) {
    const result = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    if (!result.ok) throw new Error("create failed in test setup");
    return result;
  }

  it("calls port.get synchronously, before any await", async () => {
    const fake = createFakeAuthenticator();
    const c = await created(fake);
    const before = fake.calls.length;
    const pending = confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    expect(fake.calls.length).toBe(before + 1);
    expect(fake.calls[before].method).toBe("get");
    await pending;
  });

  it("passes the same salt, the credential and a fresh challenge to get", async () => {
    const fake = createFakeAuthenticator();
    const c = await created(fake);
    await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    const options = fake.calls[1].options as unknown as Record<string, unknown>;
    expect(options.rpId).toBe(RP_ID);
    expect(options.userVerification).toBe("required");
    expect(options.allowCredentialIds).toEqual([c.credentialId]);
    expect(options.prfSalt).toEqual(c.prfSalt);
    expect((options.challenge as Uint8Array).length).toBe(CHALLENGE_BYTES);
  });

  it("returns prfOutput equal to the created PRF on success", async () => {
    const fake = createFakeAuthenticator({ createPrf: "results" });
    const c = await created(fake);
    const result = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.prfOutput.length).toBe(PRF_OUTPUT_BYTES);
    expect(result.prfOutput).toEqual(c.createdPrf as Uint8Array);
  });

  it("succeeds with no created PRF when get gives a 32-byte PRF", async () => {
    const fake = createFakeAuthenticator({ createPrf: "none" });
    const c = await created(fake);
    const result = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: null,
    });
    expect(result).toMatchObject({ ok: true });
  });

  it("reports no_prf when get has no PRF result", async () => {
    const fake = createFakeAuthenticator({ getPrf: "none" });
    const c = await created(fake);
    const result = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    expect(result).toEqual({ ok: false, reason: "no_prf" });
    expect("prfOutput" in result).toBe(false);
  });

  it("reports no_prf for a 31-byte PRF result", async () => {
    const fake = createFakeAuthenticator({ getPrf: "short" });
    const c = await created(fake);
    const result = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    expect(result).toEqual({ ok: false, reason: "no_prf" });
  });

  it("reports prf_mismatch when get differs from the created PRF", async () => {
    const fake = createFakeAuthenticator({
      createPrf: "results",
      getPrf: "mismatch",
    });
    const c = await created(fake);
    const result = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    expect(result).toEqual({ ok: false, reason: "prf_mismatch" });
    expect("prfOutput" in result).toBe(false);
  });

  it("reports failed when get returns a different credential", async () => {
    const fake = createFakeAuthenticator();
    const c = await created(fake);
    const result = await confirmPasskey(portReturningOtherCredential(fake), {
      rpId: RP_ID,
      credentialId: c.credentialId,
      prfSalt: c.prfSalt,
      createdPrf: c.createdPrf,
    });
    expect(result).toEqual({ ok: false, reason: "failed" });
  });

  it("reports cancelled when the user dismisses the get prompt", async () => {
    const fake = createFakeAuthenticator();
    const c = await created(fake);
    fake.configure({ failure: "cancel_get" });
    expect(
      await confirmPasskey(fake, {
        rpId: RP_ID,
        credentialId: c.credentialId,
        prfSalt: c.prfSalt,
        createdPrf: c.createdPrf,
      }),
    ).toEqual({ ok: false, reason: "cancelled" });
  });

  it("reports failed for any other get error", async () => {
    const fake = createFakeAuthenticator();
    const c = await created(fake);
    fake.configure({ failure: "error_get" });
    expect(
      await confirmPasskey(fake, {
        rpId: RP_ID,
        credentialId: c.credentialId,
        prfSalt: c.prfSalt,
        createdPrf: c.createdPrf,
      }),
    ).toEqual({ ok: false, reason: "failed" });
  });
});

describe("assertPasskey", () => {
  it("calls port.get synchronously when the hostname matches", async () => {
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    if (!created.ok) throw new Error("setup");
    const before = fake.calls.length;
    const pending = assertPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      pageHostname: RP_ID,
    });
    expect(fake.calls.length).toBe(before + 1);
    expect(fake.calls[before].method).toBe("get");
    await pending;
  });

  it("returns the PRF output on the matching domain", async () => {
    const fake = createFakeAuthenticator({ createPrf: "results" });
    const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    if (!created.ok) throw new Error("setup");
    const result = await assertPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      pageHostname: RP_ID,
    });
    expect(result).toEqual({ ok: true, prfOutput: created.createdPrf });
  });

  it("returns wrong_domain and never calls get for another hostname", async () => {
    // Property 10: any hostname other than the rpId sends zero get calls.
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    if (!created.ok) throw new Error("setup");
    const callsBefore = fake.calls.length;
    for (const host of [
      "example.com",
      "revenant.devclef.se.evil.example",
      "REVENANT.DEVCLEF.SE",
      "",
      "localhost",
    ]) {
      const result = await assertPasskey(fake, {
        rpId: RP_ID,
        credentialId: created.credentialId,
        prfSalt: created.prfSalt,
        pageHostname: host,
      });
      expect(result).toEqual({ ok: false, reason: "wrong_domain" });
    }
    expect(fake.calls.length).toBe(callsBefore);
  });

  // Feature: 06-lock-and-unlock, Property 10: A letter for another domain never reaches the authenticator
  // rpId returns wrong_domain and never reaches get (fast-check numRuns: 100).
  it("Property 10: any other hostname returns wrong_domain with zero get calls", async () => {
    await fc.assert(
      fc.property(
        fc.string().filter((host) => host !== RP_ID),
        async (host) => {
          const fake = createFakeAuthenticator();
          const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
          if (!created.ok) throw new Error("setup");
          const callsBefore = fake.calls.length;

          const result = await assertPasskey(fake, {
            rpId: RP_ID,
            credentialId: created.credentialId,
            prfSalt: created.prfSalt,
            pageHostname: host,
          });

          expect(result).toEqual({ ok: false, reason: "wrong_domain" });
          const getCalls = fake.calls
            .slice(callsBefore)
            .filter((call) => call.method === "get");
          expect(getCalls.length).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("reports unsupported without calling get when the port is unavailable", async () => {
    const fake = createFakeAuthenticator({ available: false });
    const result = await assertPasskey(fake, {
      rpId: RP_ID,
      credentialId: new Uint8Array(32),
      prfSalt: new Uint8Array(32),
      pageHostname: RP_ID,
    });
    expect(result).toEqual({ ok: false, reason: "unsupported" });
    expect(fake.calls.length).toBe(0);
  });

  it("reports no_prf when get has no PRF result", async () => {
    const fake = createFakeAuthenticator({ getPrf: "none" });
    const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    if (!created.ok) throw new Error("setup");
    const result = await assertPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      pageHostname: RP_ID,
    });
    expect(result).toEqual({ ok: false, reason: "no_prf" });
  });

  it("reports cancelled and failed for port errors", async () => {
    const fake = createFakeAuthenticator({ failure: "cancel_get" });
    const salt = new Uint8Array(32);
    const id = new Uint8Array(32);
    expect(
      await assertPasskey(fake, {
        rpId: RP_ID,
        credentialId: id,
        prfSalt: salt,
        pageHostname: RP_ID,
      }),
    ).toEqual({ ok: false, reason: "cancelled" });

    fake.configure({ failure: "error_get" });
    expect(
      await assertPasskey(fake, {
        rpId: RP_ID,
        credentialId: id,
        prfSalt: salt,
        pageHostname: RP_ID,
      }),
    ).toEqual({ ok: false, reason: "failed" });
  });
});

// Feature: 06-lock-and-unlock, Property 9: The PRF check maps port behaviour to the specified result
describe("Property 9: the PRF check maps port behaviour to the result", () => {
  // Every combination of create PRF, get PRF and get failure, with the expected
  // outcome from R7.3 and R7.4. None of them throws.
  const createPrfs = ["results", "none"] as const;
  const getPrfs = ["results", "none", "short", "mismatch"] as const;
  const failures = [null, "cancel_get", "error_get"] as const;

  for (const createPrf of createPrfs) {
    for (const getPrf of getPrfs) {
      for (const failure of failures) {
        it(`createPrf=${createPrf} getPrf=${getPrf} failure=${failure}`, async () => {
          const fake = createFakeAuthenticator({ createPrf, getPrf: "results" });
          const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
          if (!created.ok) throw new Error("setup");
          fake.configure({ getPrf, failure });

          const result = await confirmPasskey(fake, {
            rpId: RP_ID,
            credentialId: created.credentialId,
            prfSalt: created.prfSalt,
            createdPrf: created.createdPrf,
          });

          let expected: string;
          if (failure === "cancel_get") expected = "cancelled";
          else if (failure === "error_get") expected = "failed";
          else if (getPrf === "none" || getPrf === "short") expected = "no_prf";
          else if (createPrf === "results" && getPrf === "mismatch")
            expected = "prf_mismatch";
          else expected = "ok";

          if (expected === "ok") {
            expect(result.ok).toBe(true);
          } else {
            expect(result.ok).toBe(false);
            expect(result).toMatchObject({ reason: expected });
            expect("prfOutput" in result).toBe(false);
          }
        });
      }
    }
  }
});

// --- Spec 22: the shelf salt, the returning writer and Your letters ----------

const WRITER_NAME = BRAND.passkey.lettersUserName("24 Dec 2026");

/** A fake with a different PRF key stands for a different passkey. */
function otherPasskey(config: Parameters<typeof createFakeAuthenticator>[0] = {}) {
  return createFakeAuthenticator({
    prfKey: Uint8Array.from({ length: 32 }, (_, i) => (i * 13 + 5) & 0xff),
    ...config,
  });
}

/** The shelf output a fake gives: the same HMAC it uses for the first salt. */
async function fakeShelfPrf(fake: FakeAuthenticator): Promise<Uint8Array> {
  const result = await fake.get({
    rpId: RP_ID,
    challenge: new Uint8Array(CHALLENGE_BYTES),
    userVerification: "required",
    prfSalt: SHELF_SALT.slice(),
    timeoutMs: PASSKEY_TIMEOUT_MS,
  });
  if (result.prfResult === null) throw new Error("setup");
  return result.prfResult;
}


describe("createPasskey and confirmPasskey ask for the shelf salt", () => {
  it("create sends SHELF_SALT as the second salt and returns its output", async () => {
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: WRITER_NAME });
    const options = fake.calls[0].options as PortCreateOptions;
    expect(options.secondSalt).toEqual(SHELF_SALT);
    expect(options.secondSalt).not.toBe(SHELF_SALT);
    expect(options.userName).toBe("Efterhand letters · made 24 Dec 2026");
    if (!created.ok) throw new Error("create failed");
    expect(created.createdShelfPrf).toEqual(await fakeShelfPrf(fake));
  });

  it("confirm sends the letter salt first, SHELF_SALT second, and returns shelfPrf", async () => {
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: WRITER_NAME });
    if (!created.ok) throw new Error("setup");
    const confirmed = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      createdPrf: created.createdPrf,
      createdShelfPrf: created.createdShelfPrf,
    });
    const options = fake.calls[1].options as PortGetOptions;
    expect(options.prfSalt).toEqual(created.prfSalt);
    expect(options.secondSalt).toEqual(SHELF_SALT);
    expect(options.allowCredentialIds).toEqual([created.credentialId]);
    if (!confirmed.ok) throw new Error("confirm failed");
    expect(confirmed.shelfPrf?.length).toBe(PRF_OUTPUT_BYTES);
    expect(confirmed.shelfPrf).toEqual(await fakeShelfPrf(fake));
    // The letter's own output is unchanged by the second salt.
    expect(confirmed.prfOutput).toEqual(created.createdPrf);
    expect(confirmed.prfOutput).not.toEqual(confirmed.shelfPrf);
  });

  it("a missing second output gives shelfPrf null and still succeeds", async () => {
    const fake = createFakeAuthenticator({ secondPrf: "none" });
    const created = await createPasskey(fake, { rpId: RP_ID, userName: WRITER_NAME });
    if (!created.ok) throw new Error("setup");
    expect(created.createdShelfPrf).toBeNull();
    const confirmed = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      createdPrf: created.createdPrf,
      createdShelfPrf: created.createdShelfPrf,
    });
    expect(confirmed).toMatchObject({ ok: true, shelfPrf: null });
    if (!confirmed.ok) return;
    expect(confirmed.prfOutput.length).toBe(PRF_OUTPUT_BYTES);
  });

  it("a short second output gives shelfPrf null and still succeeds", async () => {
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: WRITER_NAME });
    if (!created.ok) throw new Error("setup");
    const shortSecond: AuthenticatorPort = {
      isAvailable: () => true,
      create: (o) => fake.create(o),
      get: async (o) => {
        const r = await fake.get(o);
        return { ...r, secondPrfOutput: r.secondPrfOutput?.slice(0, 31) ?? null };
      },
    };
    const confirmed = await confirmPasskey(shortSecond, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      createdPrf: created.createdPrf,
    });
    expect(confirmed).toMatchObject({ ok: true, shelfPrf: null });
  });

  it("a created shelf output that differs from get gives shelfPrf null, not a failure", async () => {
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: WRITER_NAME });
    if (!created.ok) throw new Error("setup");
    const differing = new Uint8Array(PRF_OUTPUT_BYTES).fill(9);
    const confirmed = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      createdPrf: created.createdPrf,
      createdShelfPrf: differing,
    });
    expect(confirmed).toMatchObject({ ok: true, shelfPrf: null });
  });

  it("keeps the old call shape: confirm without createdShelfPrf still works", async () => {
    const fake = createFakeAuthenticator();
    const created = await createPasskey(fake, { rpId: RP_ID, userName: LETTER_NAME });
    if (!created.ok) throw new Error("setup");
    const confirmed = await confirmPasskey(fake, {
      rpId: RP_ID,
      credentialId: created.credentialId,
      prfSalt: created.prfSalt,
      createdPrf: created.createdPrf,
    });
    expect(confirmed.ok).toBe(true);
  });
});

describe("getSealingPasskey (the returning writer)", () => {
  it("calls port.get synchronously, before any await", async () => {
    const fake = createFakeAuthenticator();
    const pending = getSealingPasskey(fake, { rpId: RP_ID });
    expect(fake.calls.length).toBe(1);
    expect(fake.calls[0].method).toBe("get");
    await pending;
  });

  it("makes exactly one prompt with no allowCredentials and both salts", async () => {
    const fake = createFakeAuthenticator();
    const result = await getSealingPasskey(fake, { rpId: RP_ID });
    expect(fake.calls.length).toBe(1);
    const options = fake.calls[0].options as PortGetOptions;
    expect("allowCredentialIds" in options).toBe(false);
    expect(options.rpId).toBe(RP_ID);
    expect(options.userVerification).toBe("required");
    expect(options.challenge.length).toBe(CHALLENGE_BYTES);
    expect(options.prfSalt.length).toBe(PRF_SALT_BYTES);
    expect(options.secondSalt).toEqual(SHELF_SALT);
    if (!result.ok) throw new Error("returning path failed");
    expect(result.prfSalt).toEqual(options.prfSalt);
    expect(result.prfSalt).not.toEqual(SHELF_SALT);
  });

  it("returns the credential ID, the letter's PRF output and the shelf output", async () => {
    const fake = createFakeAuthenticator();
    const result = await getSealingPasskey(fake, { rpId: RP_ID });
    if (!result.ok) throw new Error("returning path failed");
    expect(result.credentialId.length).toBeGreaterThan(0);
    expect(result.prfOutput.length).toBe(PRF_OUTPUT_BYTES);
    expect(result.shelfPrf).toEqual(await fakeShelfPrf(fake));

    // The letter's output matches what opening that letter asks for later.
    const opened = await assertPasskey(fake, {
      rpId: RP_ID,
      credentialId: result.credentialId,
      prfSalt: result.prfSalt,
      pageHostname: RP_ID,
    });
    expect(opened).toEqual({ ok: true, prfOutput: result.prfOutput });
  });

  it("gives every letter its own salt and its own PRF output", async () => {
    const fake = createFakeAuthenticator();
    const a = await getSealingPasskey(fake, { rpId: RP_ID });
    const b = await getSealingPasskey(fake, { rpId: RP_ID });
    if (!a.ok || !b.ok) throw new Error("setup");
    expect(a.prfSalt).not.toEqual(b.prfSalt);
    expect(a.prfOutput).not.toEqual(b.prfOutput);
    expect(a.shelfPrf).toEqual(b.shelfPrf);
  });

  it("a missing second output gives shelfPrf null and still succeeds", async () => {
    const fake = createFakeAuthenticator({ secondPrf: "none" });
    const result = await getSealingPasskey(fake, { rpId: RP_ID });
    expect(result).toMatchObject({ ok: true, shelfPrf: null });
  });

  it("reports no_prf without a 32-byte letter output", async () => {
    for (const getPrf of ["none", "short"] as const) {
      const fake = createFakeAuthenticator({ getPrf });
      const result = await getSealingPasskey(fake, { rpId: RP_ID });
      expect(result).toEqual({ ok: false, reason: "no_prf" });
    }
  });

  it("reports unsupported, cancelled and failed", async () => {
    const off = createFakeAuthenticator({ available: false });
    expect(await getSealingPasskey(off, { rpId: RP_ID })).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(off.calls.length).toBe(0);
    const cancel = createFakeAuthenticator({ failure: "cancel_get" });
    expect(await getSealingPasskey(cancel, { rpId: RP_ID })).toEqual({
      ok: false,
      reason: "cancelled",
    });
    const error = createFakeAuthenticator({ failure: "error_get" });
    expect(await getSealingPasskey(error, { rpId: RP_ID })).toEqual({
      ok: false,
      reason: "failed",
    });
    const emptyId: AuthenticatorPort = {
      isAvailable: () => true,
      create: async () => {
        throw new Error("not used");
      },
      get: async () => ({
        credentialId: new Uint8Array(0),
        prfResult: new Uint8Array(32).fill(1),
        secondPrfOutput: null,
      }),
    };
    expect(await getSealingPasskey(emptyId, { rpId: RP_ID })).toEqual({
      ok: false,
      reason: "failed",
    });
  });
});

describe("openShelf (Your letters)", () => {
  it("calls port.get synchronously, before any await", async () => {
    const fake = createFakeAuthenticator();
    const pending = openShelf(fake, { rpId: RP_ID });
    expect(fake.calls.length).toBe(1);
    expect(fake.calls[0].method).toBe("get");
    await pending;
  });

  it("makes one prompt with SHELF_SALT as first, no second salt, no allowCredentials", async () => {
    const fake = createFakeAuthenticator();
    await openShelf(fake, { rpId: RP_ID });
    expect(fake.calls.length).toBe(1);
    const options = fake.calls[0].options as PortGetOptions;
    expect(options.prfSalt).toEqual(SHELF_SALT);
    expect(options.prfSalt).not.toBe(SHELF_SALT);
    expect("secondSalt" in options).toBe(false);
    expect("allowCredentialIds" in options).toBe(false);
    expect(options.userVerification).toBe("required");
  });

  it("returns the token and name key that shelf.ts derives from the shelf output", async () => {
    const fake = createFakeAuthenticator();
    const result = await openShelf(fake, { rpId: RP_ID });
    if (!result.ok) throw new Error("openShelf failed");
    const shelfPrf = await fakeShelfPrf(fake);
    expect(result.shelfToken).toEqual(await deriveShelfToken(shelfPrf));
    expect(result.shelfToken.length).toBe(32);

    // The name key is non-extractable: a name sealed with shelf.ts's key opens with it.
    const expectedKey = await deriveShelfNameKey(shelfPrf);
    const sealed = await encryptShelfName(expectedKey, "letter-1", "The year ahead");
    expect(await decryptShelfName(result.shelfNameKey, "letter-1", sealed)).toBe(
      "The year ahead",
    );
    expect(result.shelfNameKey.extractable).toBe(false);
  });

  it("finds the same shelf that sealing wrote", async () => {
    const fake = createFakeAuthenticator();
    const sealing = await getSealingPasskey(fake, { rpId: RP_ID });
    if (!sealing.ok || sealing.shelfPrf === null) throw new Error("setup");
    const shelf = await openShelf(fake, { rpId: RP_ID });
    if (!shelf.ok) throw new Error("openShelf failed");
    expect(shelf.shelfToken).toEqual(await deriveShelfToken(sealing.shelfPrf));
  });

  it("zeroes the raw shelf PRF bytes after deriving", async () => {
    const fake = createFakeAuthenticator();
    let raw: Uint8Array | null = null;
    const watching: AuthenticatorPort = {
      isAvailable: () => true,
      create: (o) => fake.create(o),
      get: async (o) => {
        const r = await fake.get(o);
        raw = r.prfResult;
        return r;
      },
    };
    const result = await openShelf(watching, { rpId: RP_ID });
    expect(result.ok).toBe(true);
    expect(raw).not.toBeNull();
    expect(Array.from(raw as unknown as Uint8Array).every((b) => b === 0)).toBe(true);
  });

  it("a different passkey gives another token", async () => {
    const mine = await openShelf(createFakeAuthenticator(), { rpId: RP_ID });
    const theirs = await openShelf(otherPasskey(), { rpId: RP_ID });
    if (!mine.ok || !theirs.ok) throw new Error("setup");
    expect(mine.shelfToken).not.toEqual(theirs.shelfToken);
    const sealed = await encryptShelfName(mine.shelfNameKey, "letter-1", "Work");
    await expect(
      decryptShelfName(theirs.shelfNameKey, "letter-1", sealed),
    ).rejects.toMatchObject({ kind: "tampered" });
  });

  it("reports no_prf, unsupported, cancelled and failed", async () => {
    for (const getPrf of ["none", "short"] as const) {
      expect(
        await openShelf(createFakeAuthenticator({ getPrf }), { rpId: RP_ID }),
      ).toEqual({ ok: false, reason: "no_prf" });
    }
    const off = createFakeAuthenticator({ available: false });
    expect(await openShelf(off, { rpId: RP_ID })).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(off.calls.length).toBe(0);
    expect(
      await openShelf(createFakeAuthenticator({ failure: "cancel_get" }), { rpId: RP_ID }),
    ).toEqual({ ok: false, reason: "cancelled" });
    expect(
      await openShelf(createFakeAuthenticator({ failure: "error_get" }), { rpId: RP_ID }),
    ).toEqual({ ok: false, reason: "failed" });
  });
});

describe("the new paths leak no PRF output or token", () => {
  function hex(bytes: Uint8Array): string {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  it("failure results and console output carry no secret bytes", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    try {
      const fake = createFakeAuthenticator();
      const shelfPrf = await fakeShelfPrf(fake);
      const token = await deriveShelfToken(shelfPrf);
      const secrets = [hex(shelfPrf), hex(token)];

      const results: unknown[] = [];
      for (const config of [
        { getPrf: "none" as const },
        { getPrf: "short" as const },
        { failure: "cancel_get" as const },
        { failure: "error_get" as const },
        { available: false },
      ]) {
        const f = createFakeAuthenticator(config);
        results.push(await getSealingPasskey(f, { rpId: RP_ID }));
        f.configure(config);
        results.push(await openShelf(f, { rpId: RP_ID }));
      }
      const mismatch = createFakeAuthenticator({ createPrf: "results" });
      const created = await createPasskey(mismatch, { rpId: RP_ID, userName: WRITER_NAME });
      if (!created.ok) throw new Error("setup");
      mismatch.configure({ getPrf: "mismatch" });
      results.push(
        await confirmPasskey(mismatch, {
          rpId: RP_ID,
          credentialId: created.credentialId,
          prfSalt: created.prfSalt,
          createdPrf: created.createdPrf,
          createdShelfPrf: created.createdShelfPrf,
        }),
      );

      for (const r of results) {
        expect(r).toMatchObject({ ok: false });
        expect(Object.keys(r as object).sort()).toEqual(["ok", "reason"]);
        const text = JSON.stringify(r);
        for (const s of secrets) expect(text).not.toContain(s);
      }
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});
