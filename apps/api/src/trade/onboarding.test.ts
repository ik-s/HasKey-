import { once } from "node:events";
import { createServer } from "node:http";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, it, vi } from "vitest";
import { TEST_KEYS } from "@offchase/hashkey-vault/testchain";
import { createMockTradeEngine } from "./mock.js";
import { createTradeHandler } from "./server.js";

it("requires a wallet session and records the funded buyer's exact mandate before opening the workspace", async () => {
  const mock = await createMockTradeEngine({ initialFund: "0" });
  const origin = "http://localhost:5173";
  const server = createServer(createTradeHandler({ engine: mock.engine, wallet: { chainId: 31337, chainName: "Mock chain" } }));
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const listening = server.address();
    if (!listening || typeof listening === "string") throw new Error("Expected a local HTTP port");
    let cookie = "";
    const get = (path: string) => fetch(`http://127.0.0.1:${listening.port}/api/${path}`, { headers: { cookie } });
    const post = (path: string, body: object = {}) => fetch(`http://127.0.0.1:${listening.port}/api/${path}`, {
      method: "POST", headers: { "content-type": "application/json", origin, cookie }, body: JSON.stringify(body),
    });
    const account = privateKeyToAccount(generatePrivateKey());
    const challenge = async (address = account.address, chainId = 31337) =>
      (await (await post("auth/challenge", { address, chainId })).json()) as { nonce: string; message: string };
    const fake = await challenge();
    const other = privateKeyToAccount(generatePrivateKey());
    expect((await post("auth/verify", { nonce: fake.nonce, signature: await other.signMessage({ message: fake.message }) })).status).toBe(401);
    expect((await get("onboarding")).status).toBe(401);

    const { nonce, message } = await challenge(account.address, 1);
    expect(message).toContain("http://localhost:5173");
    expect(message).toContain("Chain ID: 1");
    const signature = await account.signMessage({ message });
    const login = await post("auth/verify", { nonce, signature });
    expect(login.status).toBe(200);
    const setCookie = login.headers.get("set-cookie");
    expect(setCookie).toContain("HttpOnly");
    cookie = setCookie!.split(";")[0]!;
    expect((await post("auth/verify", { nonce, signature })).status).toBe(401);
    expect((await post("onboarding/agent")).status).toBe(409);

    const deposit = await post("onboarding/deposit", { amount: "23.123456" });
    expect(deposit.status).toBe(200);
    expect(await deposit.json()).toMatchObject({ vault: { balance: "23.123456" }, agent: { connected: false }, complete: false });
    expect((await post("onboarding/agent")).status).toBe(200);
    const expiresAt = (await mock.chain().vault.head()).unix + 3600;
    const policy = { maxPerPayment: "10.012345", dailyCap: "20", totalCap: "40", expiresAt };
    expect((await post("onboarding/policy", { ...policy, dailyCap: "5" })).status).toBe(409);
    expect((await post("onboarding/policy", policy)).status).toBe(200);
    expect(await mock.chain().vault.mandate()).toMatchObject({
      status: "ACTIVE", max_per_payment: "10.012345", daily_cap: "20", total_cap: "40", expires_at: expiresAt,
    });
    expect(await (await get("onboarding")).json()).toMatchObject({ complete: true, policy });
    expect(await (await get("view")).json()).toMatchObject({ company: "buyer", payments: [], agents: [{ active: true }] });
    expect((await post("auth/logout")).status).toBe(200);
    expect((await get("onboarding")).status).toBe(401);

    const liveMode = vi.spyOn(mock.engine, "mode", "get").mockReturnValue("live");
    expect((await get("view")).status).toBe(401);
    expect((await post("auth/challenge", { address: account.address, chainId: 1 })).status).toBe(400);
    const denied = await challenge();
    expect((await post("auth/verify", { nonce: denied.nonce, signature: await account.signMessage({ message: denied.message }) })).status).toBe(403);
    const owner = privateKeyToAccount(TEST_KEYS.admin);
    const allowed = await challenge(owner.address);
    const ownerLogin = await post("auth/verify", { nonce: allowed.nonce, signature: await owner.signMessage({ message: allowed.message }) });
    expect(ownerLogin.status).toBe(200);
    cookie = ownerLogin.headers.get("set-cookie")!.split(";")[0]!;
    expect((await get("view")).status).toBe(200);
    liveMode.mockRestore();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await mock.close();
  }
}, 60_000);

it("opens a prepared demo workspace before any payment request and rebuilds it on reset", async () => {
  const mock = await createMockTradeEngine({ presetMockWorkspace: true });
  try {
    for (const stage of ["startup", "reset"]) {
      if (stage === "reset") await mock.engine.run("reset");
      expect(await mock.engine.onboarding()).toMatchObject({
        vault: { balance: "10000" }, agent: { connected: true }, complete: true,
      });
      expect(await mock.engine.view("operator")).toMatchObject({
        company: "buyer", agents: [{ active: true }], payments: [], demo: { step: 0 },
      });
    }
  } finally {
    await mock.close();
  }
}, 60_000);
