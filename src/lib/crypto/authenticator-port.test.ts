// Tests for the browser Authenticator_Port (authenticator-port.ts). The browser
// API is replaced with stubs on globalThis, so these run in Node with no DOM.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PortError,
  browserAuthenticatorPort,
  type PortCreateOptions,
  type PortGetOptions,
} from "./authenticator-port";
import { BRAND } from "../brand";

const RP_ID = "revenant.devclef.se";

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function buffer(...values: number[]): ArrayBuffer {
  return Uint8Array.from(values).buffer;
}

const LETTER_NAME = BRAND.passkey.userName("5 Nov 2030");

function createOptions(): PortCreateOptions {
  return {
    rpId: RP_ID,
    rpName: "Revenant",
    userId: bytes(1, 2, 3),
    userName: LETTER_NAME,
    userDisplayName: LETTER_NAME,
    challenge: bytes(9, 9),
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    residentKey: "required",
    userVerification: "required",
    attestation: "none",
    prfSalt: bytes(4, 5, 6),
    timeoutMs: 120_000,
  };
}

function getOptions(): PortGetOptions {
  return {
    rpId: RP_ID,
    challenge: bytes(7, 7),
    allowCredentialIds: [bytes(8, 8, 8)],
    userVerification: "required",
    prfSalt: bytes(4, 5, 6),
    timeoutMs: 120_000,
  };
}

/** A credential shaped like the browser's PublicKeyCredential, by duck typing. */
function credential(prfFirst?: ArrayBuffer): unknown {
  return {
    rawId: buffer(1, 2, 3, 4),
    getClientExtensionResults: () =>
      prfFirst === undefined ? {} : { prf: { results: { first: prfFirst } } },
  };
}

function domException(name: string): DOMException {
  return new DOMException("browser says something private", name);
}

function stubCredentials(create: unknown, get: unknown = vi.fn()): void {
  vi.stubGlobal("navigator", { credentials: { create, get } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("browserAuthenticatorPort.isAvailable", () => {
  it("is false when PublicKeyCredential is missing", () => {
    stubCredentials(vi.fn());
    vi.stubGlobal("PublicKeyCredential", undefined);
    expect(browserAuthenticatorPort.isAvailable()).toBe(false);
  });

  it("is false when navigator.credentials.create is missing", () => {
    vi.stubGlobal("PublicKeyCredential", class {});
    vi.stubGlobal("navigator", { credentials: {} });
    expect(browserAuthenticatorPort.isAvailable()).toBe(false);
  });

  it("is true when both the class and create are present", () => {
    vi.stubGlobal("PublicKeyCredential", class {});
    stubCredentials(vi.fn());
    expect(browserAuthenticatorPort.isAvailable()).toBe(true);
  });
});

describe("browserAuthenticatorPort call-time lookup", () => {
  it("calls a create replacement installed after import", async () => {
    const replacement = vi.fn(async () => credential(buffer(1)));
    stubCredentials(replacement);

    await browserAuthenticatorPort.create(createOptions());

    expect(replacement).toHaveBeenCalledTimes(1);
  });

  it("calls a get replacement installed after import", async () => {
    const replacement = vi.fn(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), replacement);

    await browserAuthenticatorPort.get(getOptions());

    expect(replacement).toHaveBeenCalledTimes(1);
  });
});

describe("browserAuthenticatorPort create options", () => {
  it("sends the PRF salt in extensions, with no authenticatorAttachment", async () => {
    const create = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(create);

    await browserAuthenticatorPort.create(createOptions());

    const arg = create.mock.calls[0]?.[0] as {
      publicKey: Record<string, unknown>;
    };
    const publicKey = arg.publicKey;
    expect(publicKey).toMatchObject({
      rp: { id: RP_ID, name: "Revenant" },
      user: { name: LETTER_NAME, displayName: LETTER_NAME },
      attestation: "none",
      timeout: 120_000,
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
      },
    });
    expect(publicKey).not.toHaveProperty("authenticatorAttachment");
    expect(publicKey).not.toHaveProperty("authenticatorSelection.authenticatorAttachment");
    const prf = (publicKey.extensions as { prf: { eval: { first: ArrayBuffer } } }).prf;
    expect(new Uint8Array(prf.eval.first)).toEqual(bytes(4, 5, 6));
  });

  it("copies binary fields as ArrayBuffers", async () => {
    const create = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(create);

    await browserAuthenticatorPort.create(createOptions());

    const publicKey = (create.mock.calls[0]?.[0] as { publicKey: { user: { id: unknown } } })
      .publicKey;
    expect(publicKey.user.id).toBeInstanceOf(ArrayBuffer);
  });

  it("sends allowCredentials and the PRF salt on get", async () => {
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), get);

    await browserAuthenticatorPort.get(getOptions());

    const publicKey = (get.mock.calls[0]?.[0] as { publicKey: Record<string, unknown> })
      .publicKey;
    expect(publicKey.rpId).toBe(RP_ID);
    const allow = publicKey.allowCredentials as Array<{ type: string; id: ArrayBuffer }>;
    expect(allow).toHaveLength(1);
    expect(allow[0]?.type).toBe("public-key");
    expect(new Uint8Array(allow[0]!.id)).toEqual(bytes(8, 8, 8));
  });
});

describe("browserAuthenticatorPort result parsing", () => {
  it("returns the credential ID and the PRF result read by duck typing", async () => {
    stubCredentials(vi.fn(async () => credential(buffer(10, 11, 12))));

    const result = await browserAuthenticatorPort.create(createOptions());

    expect(result.credentialId).toEqual(bytes(1, 2, 3, 4));
    expect(result.prfResult).toEqual(bytes(10, 11, 12));
  });

  it("returns a null PRF result when the extension result is absent", async () => {
    stubCredentials(vi.fn(async () => credential()));

    const result = await browserAuthenticatorPort.create(createOptions());

    expect(result.prfResult).toBeNull();
  });

  it("accepts a credential that is not an instance of PublicKeyCredential", async () => {
    vi.stubGlobal("PublicKeyCredential", class Real {});
    stubCredentials(vi.fn(), vi.fn(async () => credential(buffer(5))));

    const result = await browserAuthenticatorPort.get(getOptions());

    expect(result.prfResult).toEqual(bytes(5));
  });
});

describe("browserAuthenticatorPort error mapping", () => {
  it.each(["NotAllowedError", "AbortError"])(
    "maps %s to a cancelled PortError",
    async (name) => {
      stubCredentials(vi.fn(async () => Promise.reject(domException(name))));

      const err = await browserAuthenticatorPort.create(createOptions()).catch((e) => e);

      expect(err).toBeInstanceOf(PortError);
      expect((err as PortError).kind).toBe("cancelled");
    },
  );

  it("maps another DOMException to a failed PortError", async () => {
    stubCredentials(vi.fn(async () => Promise.reject(domException("InvalidStateError"))));

    const err = await browserAuthenticatorPort.create(createOptions()).catch((e) => e);

    expect((err as PortError).kind).toBe("failed");
  });

  it("maps a plain thrown Error to a failed PortError", async () => {
    stubCredentials(vi.fn(async () => Promise.reject(new Error("network"))));

    const err = await browserAuthenticatorPort.get(getOptions()).catch((e) => e);

    expect((err as PortError).kind).toBe("failed");
  });

  it("maps a null credential to a failed PortError", async () => {
    stubCredentials(vi.fn(async () => null));

    const err = await browserAuthenticatorPort.create(createOptions()).catch((e) => e);

    expect((err as PortError).kind).toBe("failed");
  });

  it("maps a credential with no rawId to a failed PortError", async () => {
    stubCredentials(
      vi.fn(async () => ({ getClientExtensionResults: () => ({}) })),
    );

    const err = await browserAuthenticatorPort.create(createOptions()).catch((e) => e);

    expect((err as PortError).kind).toBe("failed");
  });

  it("maps a missing credentials container to a failed PortError", async () => {
    vi.stubGlobal("navigator", {});

    const err = await browserAuthenticatorPort.get(getOptions()).catch((e) => e);

    expect((err as PortError).kind).toBe("failed");
  });

  it("uses a fixed message and never copies the browser's text", async () => {
    stubCredentials(vi.fn(async () => Promise.reject(domException("InvalidStateError"))));

    const err = (await browserAuthenticatorPort.create(createOptions()).catch((e) => e)) as Error;

    expect(err.message).not.toContain("private");
    expect(err.message).toBe("The passkey request failed.");
  });

  it("uses a fixed message for the cancelled kind", () => {
    expect(new PortError("cancelled").message).toBe("The passkey request was cancelled.");
    expect(new PortError("cancelled").name).toBe("PortError");
  });
});

describe("browserAuthenticatorPort second salt and credential choice", () => {
  type PublicKey = Record<string, unknown> & {
    extensions: { prf: { eval: { first: ArrayBuffer; second?: ArrayBuffer } } };
  };

  function sentPublicKey(fn: { mock: { calls: unknown[][] } }): PublicKey {
    return (fn.mock.calls[0]?.[0] as { publicKey: PublicKey }).publicKey;
  }

  function credentialWith(results: Record<string, ArrayBuffer>): unknown {
    return {
      rawId: buffer(1, 2, 3, 4),
      getClientExtensionResults: () => ({ prf: { results } }),
    };
  }

  it("forwards the second salt as eval.second on create", async () => {
    const create = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(create);

    await browserAuthenticatorPort.create({ ...createOptions(), secondSalt: bytes(7, 8) });

    const evalInput = sentPublicKey(create).extensions.prf.eval;
    expect(new Uint8Array(evalInput.first)).toEqual(bytes(4, 5, 6));
    expect(evalInput.second).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(evalInput.second!)).toEqual(bytes(7, 8));
  });

  it("forwards the second salt as eval.second on get", async () => {
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), get);

    await browserAuthenticatorPort.get({ ...getOptions(), secondSalt: bytes(7, 8) });

    const evalInput = sentPublicKey(get).extensions.prf.eval;
    expect(new Uint8Array(evalInput.second!)).toEqual(bytes(7, 8));
  });

  it("sends no eval.second when no second salt is given", async () => {
    const create = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(create, get);

    await browserAuthenticatorPort.create(createOptions());
    await browserAuthenticatorPort.get(getOptions());

    expect(sentPublicKey(create).extensions.prf.eval).not.toHaveProperty("second");
    expect(sentPublicKey(get).extensions.prf.eval).not.toHaveProperty("second");
  });

  it("returns the second output from results.second", async () => {
    stubCredentials(
      vi.fn(),
      vi.fn(async () => credentialWith({ first: buffer(1, 1), second: buffer(2, 2) })),
    );

    const result = await browserAuthenticatorPort.get({ ...getOptions(), secondSalt: bytes(7) });

    expect(result.prfResult).toEqual(bytes(1, 1));
    expect(result.secondPrfOutput).toEqual(bytes(2, 2));
  });

  it("gives a null second output when the authenticator leaves it out", async () => {
    stubCredentials(vi.fn(async () => credentialWith({ first: buffer(1, 1) })));

    const result = await browserAuthenticatorPort.create({
      ...createOptions(),
      secondSalt: bytes(7),
    });

    expect(result.prfResult).toEqual(bytes(1, 1));
    expect(result.secondPrfOutput).toBeNull();
  });

  it("gives a null second output when there is no PRF result at all", async () => {
    stubCredentials(vi.fn(async () => credential()));

    const result = await browserAuthenticatorPort.create(createOptions());

    expect(result.secondPrfOutput).toBeNull();
  });

  it("adds allowCredentials when a credential ID is given", async () => {
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), get);

    await browserAuthenticatorPort.get(getOptions());

    const allow = sentPublicKey(get).allowCredentials as Array<{ id: ArrayBuffer }>;
    expect(allow).toHaveLength(1);
    expect(new Uint8Array(allow[0]!.id)).toEqual(bytes(8, 8, 8));
  });

  it("leaves allowCredentials out when no credential ID is given", async () => {
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), get);
    const { allowCredentialIds: _unused, ...withoutIds } = getOptions();
    void _unused;

    await browserAuthenticatorPort.get(withoutIds);

    expect(sentPublicKey(get)).not.toHaveProperty("allowCredentials");
  });

  it("leaves allowCredentials out for an empty list, never an empty array", async () => {
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), get);

    await browserAuthenticatorPort.get({ ...getOptions(), allowCredentialIds: [] });

    expect(sentPublicKey(get)).not.toHaveProperty("allowCredentials");
  });

  it("calls the browser before any other await", async () => {
    const get = vi.fn<(arg: unknown) => Promise<unknown>>(async () => credential(buffer(1)));
    stubCredentials(vi.fn(), get);

    const pending = browserAuthenticatorPort.get({ ...getOptions(), secondSalt: bytes(7) });

    expect(get).toHaveBeenCalledTimes(1);
    await pending;
  });

  it("raises an error that carries no PRF bytes", async () => {
    const secret = Uint8Array.from({ length: 32 }, (_, i) => 200 + (i % 50));
    stubCredentials(
      vi.fn(),
      vi.fn(async () => ({
        // No rawId: the port fails after the browser returned PRF bytes.
        getClientExtensionResults: () => ({
          prf: { results: { first: secret.slice().buffer, second: secret.slice().buffer } },
        }),
      })),
    );

    const err = (await browserAuthenticatorPort
      .get({ ...getOptions(), secondSalt: bytes(7) })
      .catch((e) => e)) as PortError;

    expect(err).toBeInstanceOf(PortError);
    expect(err.kind).toBe("failed");
    expect(Object.keys(err).sort()).toEqual(["kind", "name"]);
    const text = `${err.message} ${err.stack ?? ""} ${JSON.stringify(err)}`;
    expect(text).not.toContain(Array.from(secret).join(","));
    expect(text).not.toContain(Buffer.from(secret).toString("hex"));
    expect(text).not.toContain(Buffer.from(secret).toString("base64"));
  });
});
