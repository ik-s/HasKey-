// EvidenceRegistry 규칙 + viem 클라이언트 (ganache)
import { afterEach, describe, expect, it } from "vitest";
import { evidenceId, hashEvidence } from "./evidence.js";
import { createVaultTestChain } from "./vault-testchain.js";
import { paymentRef } from "./vault.js";

let close: (() => Promise<void>) | undefined;
afterEach(async () => close?.());

async function setup() {
  const c = await createVaultTestChain();
  close = c.close;
  const ev = await c.deployEvidence();
  return { ...c, ev };
}

const reverts = (name: string) => expect.objectContaining({ name: "VaultRevert", errorName: name });
const decision = JSON.stringify({ payment: "PAY-001", payee: "Wallet B", verdict: "block", reason: "payee differs from contract v1" });

describe("EvidenceRegistry (ganache + viem)", { timeout: 60_000 }, () => {
  it("registers a hash once, links it to the payment, and verifies it", async () => {
    const { ev } = await setup();
    const h = hashEvidence(decision);
    const tx = await ev.registrar.register({ id: "EV-PAY-001-decision", hash: h, paymentId: "PAY-001", kind: "decision" });
    expect(tx.evidence_id).toBe(evidenceId("EV-PAY-001-decision"));

    const rec = await ev.registrar.get("EV-PAY-001-decision");
    expect(rec).toMatchObject({ hash: h, payment_ref: paymentRef("PAY-001"), kind: "decision" });
    expect(rec!.registered_at).toBeGreaterThan(0);
    expect(await ev.registrar.verify("EV-PAY-001-decision", h)).toBe(true);
    // a changed document no longer matches
    expect(await ev.registrar.verify("EV-PAY-001-decision", hashEvidence(decision.replace("block", "allow")))).toBe(false);
    expect(await ev.registrar.verify("EV-unknown", h)).toBe(false);
    expect(await ev.registrar.get("EV-unknown")).toBeUndefined();
  });

  it("cannot overwrite an existing record", async () => {
    const { ev } = await setup();
    await ev.registrar.register({ id: "EV-1", hash: hashEvidence("a"), paymentId: "PAY-001", kind: "decision" });
    await expect(ev.registrar.register({ id: "EV-1", hash: hashEvidence("b"), paymentId: "PAY-001", kind: "decision" })).rejects.toEqual(reverts("AlreadyRegistered"));
    expect(await ev.registrar.verify("EV-1", hashEvidence("a"))).toBe(true);
  });

  it("only registrars can write; the owner manages registrars", async () => {
    const { ev, accounts, keys } = await setup();
    const stranger = ev.client(keys.buyerAgent);
    await expect(stranger.register({ id: "EV-x", hash: hashEvidence("x"), kind: "decision" })).rejects.toEqual(reverts("NotRegistrar"));
    // the admin is owner, not a registrar
    await expect(ev.client(keys.admin).register({ id: "EV-x", hash: hashEvidence("x"), kind: "decision" })).rejects.toEqual(reverts("NotRegistrar"));
    expect(await ev.registrar.isRegistrar(accounts.guardian)).toBe(true);
    expect((await ev.registrar.info()).owner).toBe(accounts.admin);
  });

  it("rejects empty id or hash", async () => {
    const { ev } = await setup();
    await expect(ev.registrar.register({ id: "0x" + "0".repeat(64), hash: hashEvidence("x"), kind: "decision" })).rejects.toEqual(reverts("BadParams"));
    await expect(ev.registrar.register({ id: "EV-z", hash: "0x" + "0".repeat(64), kind: "decision" })).rejects.toEqual(reverts("BadParams"));
  });

  it("several records per payment, in order, with events", async () => {
    const { ev } = await setup();
    await ev.registrar.register({ id: "EV-PAY-001-decision", hash: hashEvidence("d"), paymentId: "PAY-001", kind: "decision" });
    await ev.registrar.register({ id: "EV-PAY-001-incident", hash: hashEvidence("i"), paymentId: "PAY-001", kind: "incident" });
    await ev.registrar.register({ id: "EV-PAY-002-decision", hash: hashEvidence("d2"), paymentId: "PAY-002", kind: "decision" });
    await ev.registrar.register({ id: "EV-general", hash: hashEvidence("g"), kind: "policy" });
    expect(await ev.registrar.evidenceOf("PAY-001")).toEqual([evidenceId("EV-PAY-001-decision"), evidenceId("EV-PAY-001-incident")]);
    expect(await ev.registrar.evidenceOf(paymentRef("PAY-002"))).toEqual([evidenceId("EV-PAY-002-decision")]);
    expect((await ev.registrar.info()).count).toBe(4);
    const evs = await ev.registrar.events();
    expect(evs.filter((e) => e.name === "EvidenceRegistered").map((e) => (e as { kind: string }).kind)).toEqual(["decision", "incident", "decision", "policy"]);
    expect(evs.find((e) => e.name === "EvidenceRegistered" && e.kind === "policy")).toMatchObject({ payment_ref: undefined });
  });
});
