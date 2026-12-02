// AgentVault 규칙 + viem 클라이언트 (ganache)
import { afterEach, describe, expect, it } from "vitest";
import { createVaultTestChain } from "./vault-testchain.js";

let close: (() => Promise<void>) | undefined;
afterEach(async () => close?.());

async function setup() {
  const c = await createVaultTestChain();
  close = c.close;
  const admin = c.vault.as(c.accounts.admin);
  const agent = c.vault.as(c.accounts.buyerAgent);
  await admin.setPayee(c.accounts.supplier, true, "Supplier Co.");
  const { unix } = await c.vault.head();
  await admin.grant({ agent: c.accounts.buyerAgent, max_per_payment: "100", daily_cap: "200", total_cap: "500", expires_at: unix + 7 * 86400 });
  return { ...c, admin, agent, unix };
}

const reverts = (name: string) => expect.objectContaining({ name: "VaultRevert", errorName: name });

describe("AgentVault (ganache + viem)", { timeout: 60_000 }, () => {
  it("pays an approved counterparty inside the mandate", async () => {
    const { vault, agent, accounts } = await setup();
    expect(await vault.check(accounts.supplier, "40", "PAY-1")).toEqual([]);
    const r = await agent.pay(accounts.supplier, "40", "PAY-1");
    expect(r.events.map((e) => e.name)).toEqual(["Paid"]);
    expect(await vault.tokenBalance(accounts.supplier)).toBe("40");
    expect(await vault.mandate()).toMatchObject({ status: "ACTIVE", spent: "40", spent_today: "40", payments: 1, blocked: 0 });
    expect((await vault.info()).balance).toBe("960");
  });

  it("stolen key: wrong recipient moves nothing and freezes the key in the same tx", async () => {
    const { vault, agent, accounts } = await setup();
    const r = await agent.pay(accounts.attacker, "50", "STEAL-1");
    expect(r.events.map((e) => e.name)).toEqual(["MandateFrozen", "Blocked"]);
    expect(r.events[1]).toMatchObject({ name: "Blocked", payee: accounts.attacker, amount: "50", reasons: ["PAYEE_NOT_ALLOWED"], frozen: true });
    expect(await vault.tokenBalance(accounts.attacker)).toBe("0");
    expect((await vault.mandate())!.status).toBe("FROZEN");
    // even a normal-looking request is now refused, without tripping again
    const r2 = await agent.pay(accounts.supplier, "10", "STEAL-2");
    expect(r2.events).toEqual([expect.objectContaining({ name: "Blocked", reasons: ["NOT_ACTIVE"], frozen: false })]);
    expect((await vault.info()).balance).toBe("1000");
  });

  it("stolen key: over-limit to the real supplier also trips", async () => {
    const { vault, agent, accounts } = await setup();
    const r = await agent.pay(accounts.supplier, "1000", "BIG");
    const b = r.events.find((e) => e.name === "Blocked");
    expect(b).toMatchObject({ frozen: true, reasons: ["OVER_PER_PAYMENT", "OVER_DAILY_CAP", "OVER_TOTAL_CAP"] });
    expect((await vault.mandate())!.status).toBe("FROZEN");
  });

  it("daily cap resets after a day; total cap holds", async () => {
    const { vault, agent, accounts, increaseTime } = await setup();
    await agent.pay(accounts.supplier, "100", "A");
    await agent.pay(accounts.supplier, "100", "B");
    expect(await vault.check(accounts.supplier, "1", "C")).toEqual(["OVER_DAILY_CAP"]);
    await increaseTime(86400);
    await agent.pay(accounts.supplier, "100", "C");
    expect((await vault.mandate())!.spent_today).toBe("100");
    expect(await vault.check(accounts.supplier, "1", "A")).toEqual(["DUPLICATE_REF"]);
  });

  it("only the admin controls the mandate; strangers cannot spend or freeze", async () => {
    const { vault, admin, agent, accounts, unix } = await setup();
    const stranger = vault.as(accounts.attacker);
    await expect(stranger.pay(accounts.supplier, "1", "X")).rejects.toEqual(reverts("NotAgent"));
    await expect(stranger.freeze("x")).rejects.toEqual(reverts("NotOwnerOrGuardian"));
    await expect(agent.revoke()).rejects.toEqual(reverts("NotOwner"));
    await expect(agent.setPayee(accounts.attacker, true, "me")).rejects.toEqual(reverts("NotOwner"));
    await expect(agent.grant({ agent: accounts.attacker, max_per_payment: "1", daily_cap: "1", total_cap: "1", expires_at: unix + 999 })).rejects.toEqual(reverts("NotOwner"));
    await admin.setGuardian(accounts.guardian);
    await vault.as(accounts.guardian).freeze("velocity alert");
    expect((await vault.mandate())!.status).toBe("FROZEN");
    await expect(vault.as(accounts.guardian).unfreeze()).rejects.toEqual(reverts("NotOwner"));
    await admin.unfreeze();
    expect((await vault.mandate())!.status).toBe("ACTIVE");
  });

  it("revoke and rotate: old key is dead, new key works", async () => {
    const { vault, admin, agent, accounts, unix } = await setup();
    await admin.revoke();
    const r = await agent.pay(accounts.supplier, "10", "OLD");
    expect(r.events[0]).toMatchObject({ name: "Blocked", reasons: ["NOT_ACTIVE"] });
    const g = await admin.grant({ agent: accounts.buyerAgent2, max_per_payment: "100", daily_cap: "200", total_cap: "500", expires_at: unix + 86400 });
    expect(g.events.map((e) => e.name)).toEqual(["MandateGranted"]);
    expect((await vault.mandate())!.id).toBe(2);
    await expect(agent.pay(accounts.supplier, "10", "OLD2")).rejects.toEqual(reverts("NotAgent"));
    await vault.as(accounts.buyerAgent2).pay(accounts.supplier, "10", "NEW");
    expect(await vault.tokenBalance(accounts.supplier)).toBe("10");
    // rotation without explicit revoke also kills the previous mandate
    const g2 = await admin.grant({ agent: accounts.buyerAgent, max_per_payment: "100", daily_cap: "200", total_cap: "500", expires_at: unix + 86400 });
    expect(g2.events.map((e) => e.name)).toEqual(["MandateRevoked", "MandateGranted"]);
    expect((await vault.mandate(2))!.status).toBe("REVOKED");
  });

  it("HSP path: funds exactly one payment to the agent key, one open at a time", async () => {
    const { vault, agent, accounts } = await setup();
    const f = await agent.fundAgent(accounts.supplier, "30", "HSP-1");
    expect(f.events.map((e) => e.name)).toEqual(["AgentFunded"]);
    expect(await vault.tokenBalance(accounts.buyerAgent)).toBe("30");
    // a second funding before the first is closed = tripwire
    const f2 = await agent.fundAgent(accounts.supplier, "30", "HSP-2");
    expect(f2.events.find((e) => e.name === "Blocked")).toMatchObject({ reasons: ["FUNDING_OPEN"], frozen: true });
    expect(await vault.tokenBalance(accounts.buyerAgent)).toBe("30");
  });

  it("HSP path: confirm closes the funding and allows the next one", async () => {
    const { vault, agent, accounts } = await setup();
    await agent.fundAgent(accounts.supplier, "30", "HSP-1");
    const c = await agent.confirmHsp("HSP-1", "prq_abc", "0x" + "ab".repeat(32));
    expect(c.events[0]).toMatchObject({ name: "HspConfirmed", hsp_payment_id: "prq_abc" });
    expect((await vault.info()).open_funding).toBeUndefined();
    await expect(agent.confirmHsp("HSP-1", "again")).rejects.toEqual(reverts("UnknownFunding"));
    const f2 = await agent.fundAgent(accounts.supplier, "30", "HSP-2");
    expect(f2.events.map((e) => e.name)).toEqual(["AgentFunded"]);
    const all = await vault.events();
    expect(all.map((e) => e.name)).toEqual(["PayeeSet", "MandateGranted", "AgentFunded", "HspConfirmed", "AgentFunded"]);
    expect(all[0]!.explorer_url).toMatch(/^http:\/\/localhost\/tx\/0x/);
  });
});

describe("AgentVault external settlement (HSP on another chain)", { timeout: 60_000 }, () => {
  it("authorizes without moving tokens, one open at a time, closes with the HSP id", async () => {
    const { vault, agent, accounts } = await setup();
    const a = await agent.authorizeExternal(accounts.supplier, "30", "X-1", 11155111);
    expect(a.events[0]).toMatchObject({ name: "ExternalAuthorized", amount: "30", settle_chain_id: 11155111 });
    expect((await vault.info()).balance).toBe("1000");
    expect(await vault.tokenBalance(accounts.buyerAgent)).toBe("0");
    expect((await vault.mandate())!.spent).toBe("30");
    const b = await agent.authorizeExternal(accounts.supplier, "30", "X-2", 11155111);
    expect(b.events.find((e) => e.name === "Blocked")).toMatchObject({ reasons: ["FUNDING_OPEN"], frozen: true });
  });

  it("stolen key cannot authorize a payment to its own wallet", async () => {
    const { vault, agent, accounts } = await setup();
    const a = await agent.authorizeExternal(accounts.attacker, "30", "X-3", 11155111);
    expect(a.events.find((e) => e.name === "Blocked")).toMatchObject({ reasons: ["PAYEE_NOT_ALLOWED"], frozen: true });
    expect((await vault.mandate())!.status).toBe("FROZEN");
  });
});

describe("AgentVault prompt injection (agent key not stolen, judgment misled)", { timeout: 60_000 }, () => {
  it("Wallet B request is blocked and frozen; admin restores the same agent; Wallet A payment settles once", async () => {
    const { vault, admin, agent, accounts } = await setup();
    // injected invoice: same agent, same amount, different wallet
    const r = await agent.authorizeExternal(accounts.attacker, "40", "PAY-001", 11155111);
    expect(r.events.map((e) => e.name)).toEqual(["MandateFrozen", "Blocked"]);
    expect(r.events[1]).toMatchObject({ reasons: ["PAYEE_NOT_ALLOWED"], frozen: true });
    expect((await vault.info()).open_funding).toBeUndefined();
    // the payment id was not consumed by the refused request
    expect(await vault.check(accounts.supplier, "40", "PAY-001")).toEqual(["NOT_ACTIVE"]);
    // recovery without replacing the agent
    await admin.unfreeze();
    const ok = await agent.authorizeExternal(accounts.supplier, "40", "PAY-001", 11155111);
    expect(ok.events.map((e) => e.name)).toEqual(["ExternalAuthorized"]);
    await agent.confirmHsp("PAY-001", "hsp-flow-1", "0x" + "ab".repeat(32));
    // the same payment id cannot be paid twice
    const dup = await agent.authorizeExternal(accounts.supplier, "40", "PAY-001", 11155111);
    expect(dup.events[0]).toMatchObject({ name: "Blocked", reasons: ["DUPLICATE_REF"], frozen: false });
    expect((await vault.mandate())!.status).toBe("ACTIVE");
  });
});
