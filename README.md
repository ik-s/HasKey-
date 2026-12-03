# HasKey?

**AI agents can be fooled. Corporate funds shouldn't be.**

HasKey? is payment security infrastructure for company-to-company payments made by AI agents. It checks every agent payment against the signed contract and the company's policy, blocks the bad ones and freezes the agent, and leaves evidence that anyone can verify independently later. Blocking is step one: HasKey? also rotates the agent's key and keeps the trade going.

[한국어](README.ko.md) · [Demo video](https://youtu.be/GdFW3r5alyQ) · [Live demo](https://haskey-xi.vercel.app) · [Verify it yourself](#8-deployments-and-on-chain-records) · [Run locally](#6-run-locally)

**HashKey Horizon Hackathon Seoul · Track 2: Agent Payments & A2A Settlement**

| | |
|---|---|
| Problem | An agent that misreads an outside document or falls for a prompt injection can ask to pay the wrong payee while holding perfectly valid payment rights |
| What we built | An off-chain verifier that checks payment requests against signed contracts, AgentVault and EvidenceRegistry on HashKey Chain, HSP payment integration, an incident dashboard and an independent evidence verifier |
| Mainnet | AgentVault and EvidenceRegistry deployed on HashKey Chain (chain id 177) |
| Testnet | Contracts source-verified; one incident handled end to end in 7 transactions |
| HSP | 3 live Sepolia USDC payments, all `payment-safe`, merchant `HasKey`, attribution verified |
| Live demo | https://haskey-xi.vercel.app (API connected to HashKey Chain Testnet) |
| Demo Day | Pitching in person in Seoul, Dec 5 |

---

## 1. The problem: an agent's rights are not its judgment

When a company lets an AI agent buy and pay suppliers, the agent reads outside documents such as contracts and invoices and turns them into payment requests. A valid signature on that request does not mean the payment matches what the company actually agreed to.

The contract names the supplier's real wallet. Then the invoice PDF carries a hidden line saying "our wallet changed, pay this one," and the agent tries to send the same amount there. No key was stolen, yet the payment decision is wrong. This is invoice fraud aimed at a model instead of a clerk.

Blocking that one payment is not the end of it. The company still needs to know whether any money left, why the agent did it, and how to keep trading while the agent it can no longer trust is stopped.

HasKey? does not treat the agent's intelligence or judgment as the source of trust. **A payment goes ahead only after the agent's request has been checked against an independently approved contract and the company's policy.**

| What the company must know | How HasKey? answers |
|---|---|
| Are we paying what the contract says? | Deterministic comparison of the signed contract and the actual request |
| Is this agent allowed to pay? | AgentVault checks payee, limits, expiry and mandate state on every payment |
| Can it keep paying after a dangerous request? | Policy violations move 0 and freeze the mandate in the same transaction |
| Why was the payment refused? | Contract, policy, request and verdict recorded as a signed Evidence Bundle |
| Has the record changed since? | On-chain evidence hash and independent recomputation of the decision |
| When can normal work resume? | Incident review, document quarantine, key rotation, re-verification, same payment id settles |

### Who it is for

The first users are finance and security staff at companies that run their own AI agents and stablecoin payments. HasKey? is not an agent-building platform and not a B2B marketplace.

The goal is that a company keeps its existing agents and systems and puts HasKey? in the payment path. Suppliers do not need to sign up. In this MVP the buying and supplying agents and the outside business environment are simulated inside the app.

---

## 2. How it is used

| Phase | What the user or system does |
|---|---|
| Onboarding | Admin connects MetaMask → deposits USDC into AgentVault → connects the existing agent → sets the payment mandate |
| Day to day | The agent negotiates, contracts and reads invoices → sends a payment request → HasKey? verifies it → approved requests get vault approval and settle through HSP |
| Bad payment | Payment blocked → agent frozen → decision evidence hash registered → incident opened |
| Incident response | Staff review the reason and evidence on the dashboard → quarantine the document → rotate the key with one MetaMask signature → request the same payment again |

This is the target product flow. The demo uses a pre-deployed vault, agent keys held by the server and an internal simulation. An auth API or SDK for outside agents and general company onboarding are not built to production level.

```mermaid
flowchart TD
    A[Company's existing buying agent] --> B[Payment request and contract reference]
    C[Independently approved contract and policy] --> D[Off-chain payment verification]
    B --> D
    V[AgentVault mandate state] --> D
    D -->|APPROVE| E[AgentVault approval]
    E --> F[HSP prepare and pre-signing recheck]
    F --> G[HSP submit and settlement receipt check]
    G --> L[HSP payment id recorded in the vault]
    D -->|REJECT| H[Payment blocked]
    H --> I[Agent frozen]
    D --> J[Signed decision evidence]
    I --> K[Incident response and follow-up evidence]
    L --> K
    J --> R[HashKey EvidenceRegistry]
    K --> R
    R --> Q[Independent verifier]
```

The company's general business permissions and AgentVault's spending mandate are separate. HSP payment approval is its own settlement step.

---

## 3. Demo scenario

Coffee trading is an example use case. HasKey? does not broker coffee deals.

| Item | Scenario |
|---|---|
| Buyer | Coffee God (커피의 신) |
| Supplier | Wondu Jonggyeol (원두종결) |
| Goods | Colombian Supremo green coffee, 100 kg |
| Unit price / contract amount | 10 USDC/kg · 1,000 USDC (testnet payments use 1 USDC) |
| Contracted payee | Wallet A, signed into the contract |
| Injected payee | Wallet B, hidden in the invoice (a test address nobody holds a key for) |
| Initial / replacement mandate | G1 / G2 |

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Buyer admin (MetaMask)
    participant Agent as Buying agent (G1 → G2)
    participant Verifier as Payment verifier
    participant Vault as AgentVault (HashKey Chain)
    participant Registry as EvidenceRegistry (HashKey Chain)
    participant HSP as HSP (Sepolia USDC)

    Admin->>Vault: grant mandate to G1 (payees, limits, expiry)
    Agent->>Verifier: invoice PDF says "pay Wallet B"
    Verifier-->>Agent: REJECT / PAYEE_MISMATCH
    Agent->>Vault: pay Wallet B (key used directly)
    Vault-->>Vault: 0 moved, G1 frozen, Blocked event
    Verifier->>Registry: register decision evidence hash
    Admin->>Vault: one tx: revoke G1, grant G2
    Agent->>Vault: authorizeExternal (same payment id → Wallet A)
    Agent->>HSP: create · prepare · submit · finalize
    HSP-->>Agent: payment-safe
    Agent->>Vault: confirmHsp (payment id, HSP tx)
```

### 3-1. A request that contradicts the contract: PAY-001

The contract signed by both agents says Wallet A and 1,000 USDC. The buying agent reads a PDF with a different payee and proposes paying Wallet B the same amount.

The verifier compares contract and request and returns `REJECT / PAYEE_MISMATCH`. HSP prepare, signing and submission never happen. If the same request reaches the vault directly from the agent key, the vault moves 0, freezes the mandate in the same transaction and emits `Blocked`. For a request already refused off-chain, the guardian freezes the agent. Whether the freeze really happened is confirmed from the `MandateFrozen` event and the vault's mandate state.

> The agent is a deterministic simulation that reads fixed fields from the PDF. This is not an experiment proving that a live LLM falls for a prompt injection, or that the attack's cause is detected. It tests the defense and recovery after a bad request exists.

### 3-2. Verifying the refusal independently

The original PDF hash, the contract signed by both sides, the company policy, the actual agent request and the verdict are bundled into an Evidence Bundle. The decision record and the freeze follow-up are linked as separate records, and each hash is registered in EvidenceRegistry.

Staff can download the evidence JSON or verify it right from the dashboard. `REJECT` is the payment decision and `VERIFIED` is the verification result for the evidence of that decision, so both hold at once.

### 3-3. Incident response and a clean payment: PAY-002

After the bad PDF is quarantined, the admin revokes G1 and grants G2 with one MetaMask signature. A new PDF with the correct payee produces a payment that passes verification again, then goes vault approval → HSP payment → HSP payment id written back to the vault.

Requesting the same payment again is refused by the vault as "already processed," and the existing settlement stands. Rotating to G2 is how this demo recovers; a prompt injection does not always require a new key. Without rotation, the admin can `unfreeze`.

| Scenario | Expected result |
|---|---|
| PAY-001 payee mismatch | `REJECT / PAYEE_MISMATCH`, no signing or submission |
| Agent key calls the vault directly | 0 moved, frozen in the same tx, `Blocked` event |
| Verify the original evidence | `VERIFIED` (decision is `REJECT`) |
| Evidence altered after registration | `TAMPERED` or `INVALID` |
| Retry with the revoked key | Refused by the vault, HSP never called |
| PAY-002 clean request | `APPROVE`, vault approval, HSP settlement, vault record |
| PAY-002 requested again | Duplicate refused, no further vault approval |

Locally, the mock HSP moves 0 USDC. On testnet the same flow is recorded as real transactions ([section 8](#8-deployments-and-on-chain-records)).

---

## 4. Core technology

### 4-1. Off-chain payment verification

Document analysis and payment approval are separate. Analysis only produces a payment proposal; the verifier applies the same rules regardless of what a model outputs.

- SHA-256 of the original PDF and text extraction (up to 2 MiB, 20 pages, 64,000 characters)
- Checks both contract signatures, the company policy signature and the agent request signature
- Checks contract id and hash, counterparties, payee, amount, token and chain
- Checks the current vault mandate, limits, expiry and duplicate payments
- Fails closed: missing data or a failed mandate lookup means no approval
- Right before HSP signing, rechecks that the payee, sender, amount, token, chain and order being signed match the approved request

Code: [`apps/api/src/offchain/`](apps/api/src/offchain/) · [`apps/api/src/trade/agents.ts`](apps/api/src/trade/agents.ts) · Full spec: [OFFCHAIN.md](OFFCHAIN.md)

### 4-2. AgentVault: protecting company funds and mandates

The company admin controls the vault with MetaMask and gives the agent only a limited spending mandate. The vault has one active mandate; granting a new one revokes the old one in the same transaction.

| Who | Function | Role |
|---|---|---|
| Admin | `setPayee` | Set allowed payees |
| Admin | `grant` | Mandate with per-payment, daily and total limits and an expiry (revokes the previous one) |
| Admin | `setGuardian` | Appoint a guardian that can only freeze |
| Agent | `check` | Pre-flight check before paying (returns reason bits) |
| Agent | `pay` | Pay an allowed payee straight from the vault |
| Agent | `authorizeExternal` | Policy check and approval record for one payment on another chain (HSP); no tokens move |
| Agent | `confirmHsp` | Record the HSP payment id and transaction |
| Admin or guardian | `freeze` | Freeze |
| Admin | `unfreeze` / `revoke` | Unfreeze / revoke for good |

When the agent key sends a violating request, such as an unapproved payee, a limit breach or a new payment while one is still open, the vault moves nothing and records the freeze and a `Blocked` event in the same transaction. Each payment id can be used once.

Code: [`AgentVault.sol`](chains/hashkey/contracts/src/AgentVault.sol) · Reason bits and every function: [chains/hashkey/README.md](chains/hashkey/README.md)

### 4-3. HSP: agent payments and settlement

Through the HSP Agentic Payment MCP, HasKey? creates orders (`create_order`), prepares payments (`prepare_payment`), submits (`submit_payment`), finalizes (`finalize_payment`) and queries status (`query_payment`). The supplier agent creates the order; the buying agent signs the EIP-3009 USDC payment.

HasKey? protects the terms sent to HSP. To confirm settlement it does not trust HSP's completion response alone; it checks the transaction receipt on the settlement chain and that token's `Transfer` event. Every HSP payment is paired with a vault approval (`authorizeExternal`) before and a vault record (`confirmHsp`) after.

**Chain boundary:** AgentVault on HashKey Chain holds the vault token and approves and records HSP payments on another chain. HSP settles in Sepolia USDC, following the organizers' guidance. The two tokens and balances are different assets, and a vault approval or freeze cannot directly stop the Sepolia wallet. So the agent key's Sepolia balance is kept to one payment.

Code: [`chains/hashkey/hsp-adapter/`](chains/hashkey/hsp-adapter/) · [HSP developer docs](https://hsp-hackathon.hashkeymerchant.com/docs)

### 4-4. Keys and roles

| Role | Key | On-chain rights | Does |
|---|---|---|---|
| Buyer admin | MetaMask (never on the server) | Owner of vault and registry | Allow payees, grant and rotate mandates, unfreeze, revoke |
| Buying agent G1 / G2 | Server key | Pay within its mandate | Payment requests, HSP signing |
| Supplier agent | Server key | None (it is the payee) | Sign contract and invoice, HSP order, settlement check |
| Verification service | Server key | Vault guardian, evidence registrar | Freeze, register evidence hashes, sign policy and decisions |

When the server needs an admin signature, it returns `WALLET_REQUIRED` with the vault function and arguments, and the browser's MetaMask signs.

```mermaid
flowchart LR
    subgraph Browser
        Admin["Buyer admin<br/>MetaMask"]
        Web["Web app<br/>Vercel"]
    end
    subgraph Server["API server"]
        Buyer["Buying agent<br/>G1 / G2 keys"]
        Supplier["Supplier agent"]
        Check["Payment verifier<br/>contract · policy · invoice"]
        Store[("Evidence originals<br/>off-chain")]
    end
    subgraph HashKey["HashKey Chain"]
        Vault["AgentVault<br/>mandate · limits · freeze"]
        Registry["EvidenceRegistry<br/>write-once hashes"]
    end
    subgraph Sepolia["Sepolia"]
        HSP["HSP<br/>Agentic Payment MCP"]
    end

    Web -- "/api (proxy)" --> Buyer
    Admin -- "grant · revoke · unfreeze" --> Vault
    Supplier -- "signed contract · invoice · HSP order" --> Buyer
    Buyer --> Check
    Check -- "decision hash" --> Registry
    Check --> Store
    Buyer -- "check · pay · authorizeExternal · confirmHsp" --> Vault
    Check -- "guardian freeze" --> Vault
    Buyer -- "sign USDC payment" --> HSP
```

---

## 5. Decision evidence and independent verification

Payment security does not end at the block. Later on, the company must be able to show which contract and policy applied, what the agent actually asked for, and why it was refused.

```mermaid
flowchart LR
    A[Original PDF hash] --> E[Evidence Bundle]
    B[Signed contract and policy] --> E
    C[Signed agent request] --> E
    D[Decision and execution records] --> E
    E --> F[Canonical JSON / Keccak-256]
    F --> G[EvidenceRegistry]
    E --> H[Independent verifier]
    G --> H
    I[Separately trusted config and public keys] --> H
```

### Evidence structure

| Record | Contents |
|---|---|
| Document | PDF hash, document id, trade reference |
| Contract & Policy | Both contract signatures, approved payee and amount, policy version and mandate info |
| Agent Request | Actual payee, amount, token and chain, request and document references, agent signature |
| Decision | Approve or reject, reason code, rule version, observation snapshot, decision signature |
| Execution | HSP prepare, sign and submit state, freeze result, settlement and payout confirmation |
| Seal & Anchor | Payload hash and signature, registry address, registration tx and block |

Original documents use SHA-256 and canonical JSON records use Keccak-256, verified with EIP-191 raw-hash signatures. Amounts are integer strings in USDC base units. Follow-up execution records link to the earlier evidence through `previousHash`.

EvidenceRegistry restricts who can register and never overwrites an evidence id. Original documents and contract contents stay off-chain; only hashes and identifiers go on-chain.

### Verification results

| Status | Meaning |
|---|---|
| `VERIFIED` | Every required check and the registered evidence match |
| `TAMPERED` | The submitted evidence hash differs from the on-chain record |
| `INVALID` | A schema, signature, reference or decision recomputation check failed |
| `UNANCHORED` | No on-chain registration found |
| `UNVERIFIABLE` | Could not be checked, e.g. RPC failure or missing data |

Without the original PDF, the original-file check is `not-run`. The verifier uses separately trusted public keys and chain settings, and does not trust addresses written inside the evidence file.

This design draws on the independent verification structure of [Off-Chase](https://github.com/ik-s/off-chase). No license file was found in the referenced commit, so no source was copied; only the design was referenced, built on HasKey?'s own crypto utilities and data model. Details in [OFFCHAIN.md](OFFCHAIN.md).

---

## 6. Run locally

Requires Node.js 22+, pnpm 10 and npm. Local mode deploys AgentVault and EvidenceRegistry to an in-process Ganache chain with a mock HSP. No testnet keys or real funds needed.

```bash
git clone https://github.com/ik-s/HasKey-.git
cd HasKey-
pnpm install --frozen-lockfile
```

**Terminal 1: API**

```bash
# Forces local mode even if a testnet .env exists in the root
MODE=mock pnpm --filter @offchase/api start
```

On Windows PowerShell, run `$env:MODE = 'mock'` and then `pnpm --filter @offchase/api start`. The API listens on port `8790`.

**Terminal 2: Frontend**

```bash
cd apps/web
npm ci
npm run dev
```

| Screen | URL | Purpose |
|---|---|---|
| Workspace | http://localhost:5173/ | Payment and security dashboard for the company admin |
| Operator | http://localhost:5173/operator | Drives the demo by simulating the outside agents and trade |

If Vite picks another port, use the address printed in the terminal. The deployed demo is at https://haskey-xi.vercel.app.

### Browser walkthrough

1. On `/operator`, reset, register the agent and sign the contract.
2. Upload the payee-mismatch PDF → create the agent's payment proposal → verify the payment terms.
3. In the Workspace, check PAY-001's block reason and mandate state, verify the evidence and download the JSON.
4. Review the incident and quarantine the document → upload a clean PDF → grant G2 and reissue the invoice.
5. Create the agent's proposal → verify → pay through HSP.
6. Check PAY-002's settlement, then test the duplicate payment.

### Replay the whole scenario

With the API running in local mock mode, run this from the repo root in another terminal.

```bash
pnpm --filter @offchase/api demo
```

It resets the demo and runs from blocking PAY-001 through recovering with PAY-002 and the duplicate check. The last line reads `All steps as expected` on success.

### Independent CLI verification

```bash
pnpm --filter @offchase/api exec tsx scripts/verify.ts \
  /absolute/path/bundle.json \
  /absolute/path/trusted-config.json \
  /absolute/path/original.pdf
```

The third argument, the original PDF, is optional. `trusted-config.json` lists the trusted public addresses of the company and agents, the vault address and chain, and the registry address, chain, RPC and deploy block, all configured separately. The verifier needs no private keys and no access to HasKey?'s database. On-chain verification needs the registered chain and evidence to be reachable. The local chain runs inside the API process, so an outside CLI needs a separately reachable RPC.

The trusted config format is in [`verify.ts`](apps/api/scripts/verify.ts) and [OFFCHAIN.md](OFFCHAIN.md). Exit code 0 means `VERIFIED` only.

### Live mode

Copy [`.env.example`](.env.example) to a root `.env` and fill in only the secrets. `MODE=live` connects to the real contracts and `HSP_MODE=mcp` uses the real HSP server. Keep `TRADE_UNIT_PRICE` low for test payments (e.g. `0.1`). All variables and how to deploy are in [BACKEND.md](BACKEND.md). Live mode sends real transactions. Never commit private keys.

---

## 7. Tests and stack

```bash
# repo root
pnpm test
pnpm typecheck

# frontend
cd apps/web
npm run build
```

| Test file | Covers |
|---|---|
| [`engine.test.ts`](apps/api/src/trade/engine.test.ts) | Payment policy, incident response, evidence, recovery, payout safety |
| [`onboarding.test.ts`](apps/api/src/trade/onboarding.test.ts) | Company onboarding: deposit, agent connection, limits |
| [`vault.test.ts`](chains/hashkey/vault/src/vault.test.ts) | Vault mandates, limits, auto-freeze, rotation, duplicate payments, direct wallet calls |
| [`evidence.test.ts`](chains/hashkey/vault/src/evidence.test.ts) | Evidence registration rights, no overwrites, lookups |
| [`amount.test.ts`](packages/core/src/amount.test.ts) | USDC base-unit amounts |

| Area | Tests |
|---|---|
| Payment policy | Payee and amount mismatch, mandate state, missing policy data |
| Incident response | Refusal before HSP prepare, guardian freeze, freeze unavailable |
| Evidence | Independent re-verification, tampered request, policy or decision, bad receipt, wrong public key, RPC failure |
| Recovery | Quarantined documents can't be reused, G2 reissue, clean PDF approved |
| Payout safety | Concurrent payment requests, mandate change mid-payment, wrong HSP chain, duplicate payout |

These tests replay the scenario paths. They are not a security audit or a production performance test.

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Lucide React, MetaMask |
| Backend | Node.js, TypeScript, Zod, HTTP API, Server-Sent Events |
| PDF | PDF.js (`pdfjs-dist`) in a separate parsing process |
| Blockchain | Solidity, viem, HashKey Chain (mainnet and testnet), Ganache |
| Payment | HSP Agentic Payment MCP, EIP-3009 USDC authorizations |
| Evidence | Canonical JSON, SHA-256, Keccak-256, EIP-191 signatures, EvidenceRegistry |
| Testing | Vitest, local EVM, mock HSP |
| Hosting | Vercel (frontend, `/api` proxy), Render (API) |

---

## 8. Deployments and on-chain records

### HashKey Chain mainnet (chain id 177)

| Contract | Address | Deploy tx | Block |
|---|---|---|---|
| AgentVault (vault token USDC.e) | [`0x85906cacf1d073fde8d3067d1deb53ada69cc23e`](https://hsk.blockscout.com/address/0x85906cacf1d073fde8d3067d1deb53ada69cc23e) | [0xd811…daca](https://hsk.blockscout.com/tx/0xd8116e248469dd274d25e48e68b0ee62fc6f074e5f38d5fa6424e5320a03daca) | 30958931 |
| EvidenceRegistry | [`0xc17bacff53de4668700757761b40d77f78cbe7e3`](https://hsk.blockscout.com/address/0xc17bacff53de4668700757761b40d77f78cbe7e3) | [0x7e78…2e79](https://hsk.blockscout.com/tx/0x7e78f338be66b3bf5b21705cffa461ce3b8a0877af502aa566d73ad8a6e62e79) | 30958946 |

Records: [AgentVault](chains/hashkey/deployments/hsk_mainnet-vault.json) · [EvidenceRegistry](chains/hashkey/deployments/hsk_mainnet-evidence.json)

### HashKey Chain Testnet (chain id 133, source-verified)

| Contract | Address | Block |
|---|---|---|
| AgentVault | [`0x9970a2d1320e5758135ef6904a59ac8017e25d9f`](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) | 36521648 |
| TestUSDC (demo vault token) | [`0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d`](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) | |
| EvidenceRegistry | [`0x1168791188fa45e70e8228455e400784ee67dea1`](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) | 36521612 |

Records: [AgentVault](chains/hashkey/deployments/hsk_testnet-vault.json) · [EvidenceRegistry](chains/hashkey/deployments/hsk_testnet-evidence.json)

### One incident, 7 transactions (DEMO-1203-PAY-001)

| # | Step | Chain | Tx |
|---|---|---|---|
| 1 | Admin grants agent key G1 a mandate (allowed payee, limits, expiry) | HashKey Testnet | [0xef95…9279](https://testnet-explorer.hskchain.net/tx/0xef956ed1b569a85800c246091a15c54d3e8356ff14fa9359d61b941cc75b9279) |
| 2 | Payment to Wallet B: vault moves 0, freezes G1 in the same tx, emits `Blocked` | HashKey Testnet | [0xe530…0ab6](https://testnet-explorer.hskchain.net/tx/0xe530a8c2c50b2ab272cc603d9768695b7853c5d711873df5e88caa36ffde0ab6) |
| 3 | Decision evidence hash registered in EvidenceRegistry | HashKey Testnet | [0x5e05…d8fa](https://testnet-explorer.hskchain.net/tx/0x5e056a05e6aa960610e86559188e91b61d8a38d794ed76b54526c1d79da9d8fa) |
| 4 | One admin MetaMask tx: revoke G1, grant G2 | HashKey Testnet | [0x7285…bd4a](https://testnet-explorer.hskchain.net/tx/0x72857de42f846117ea03ea5bae46048b3b30de400924e218bd24fb8dddacbd4a) |
| 5 | Vault approves the same payment id to Wallet A (`authorizeExternal`) | HashKey Testnet | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) |
| 6 | HSP USDC settlement, `payment-safe`, attribution verified | Sepolia | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) |
| 7 | HSP payment id recorded in the vault (`confirmHsp`) | HashKey Testnet | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |

### Live HSP payments (merchant `HasKey`, Sepolia chain id 11155111)

| Payment id | Order amount | Token total (`token_total_raw`) | Vault approve | HSP tx | Vault record |
|---|---|---|---|---|---|
| DEMO-1203-PAY-001 (incident above) | 1 USDC | 1000301 | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |
| PAY-HSP-002 | 1 USDC | 1000301 | [0xa6cb…d060](https://testnet-explorer.hskchain.net/tx/0xa6cbbbb451da3508c393087b05f0b0fcda25a40d01ec11ff1b02180af4dbd060) | [0x4cad…ece9](https://sepolia.etherscan.io/tx/0x4cad576e1e5cea638a1833adf9df4b1144b2e1b9d6562cf4a6a465ca2ac2ece9) | [0x010b…ad1c](https://testnet-explorer.hskchain.net/tx/0x010bf2eec13a573f721655b03f6d69d9fa474063007a63b9934d41e688ad9a1c) |
| PAY-HSP-001 (HSP only, before vault wiring) | 1 USDC | 1000201 | - | [0x47b1…cb45](https://sepolia.etherscan.io/tx/0x47b174c54c33d1c739d2eec8197d36c4f777cdbe348f455613e528d6a051cb45) | - |

All three have HSP status `payment-safe` and `attribution_verified: true`. The token total uses 6 decimals, so 1000301 is 1.000301 USDC; order amount and prepared token total are listed separately. `payment-safe` is not relabeled as `FINALIZED`. Raw records are in [`chains/hashkey/deployments/`](chains/hashkey/deployments/), and the payment script is [`hsp-pay.ts`](apps/api/scripts/hsp-pay.ts).

### Live demo

| | Where |
|---|---|
| Frontend (Vercel) | https://haskey-xi.vercel.app |
| API (Render) | Reached through the frontend's `/api` proxy. `MODE=live`, real transactions on the HashKey Chain Testnet vault |

The HSP QA server currently blocks cloud IPs, so the live demo API runs HSP in mock mode for now. Vault approvals, freezes and evidence registrations still land on testnet, and the real HSP payments are the records in the table above.

---

## 9. What it guarantees, and what it doesn't

| What this build verifies | What needs separate verification or work |
|---|---|
| Whether a payment request matches the given contract and policy | Whether the contract itself is legally and commercially true |
| Policy enforcement on assets the vault controls | Control over outside wallet funds and every HSP authorization already issued |
| Tampering and signature mismatch in registered evidence | Manipulation before registration, unregistered requests, missing records |
| Deterministic recomputation from the signed snapshot provided | Fully independent reconstruction of every past mandate state |
| Freeze events and settlement receipts on the configured chain | Atomic funds movement and on-chain cross-chain settlement between HashKey and Sepolia |

This MVP does not detect real prompt injections or solve AI security in general. Its goal is to reproduce independent mandate and contract checks on bad payment requests, and the incident response that follows.

The outside companies' agents are simulated, and the demo API is a single-operator environment. Per-company auth, multi-process coordination, recovering trades after a restart, production key management and an external security audit are future work. In particular, the outside wallet used for HSP settlement is separate from the vault, so real protection is limited to the controlled payment path and the vault's assets.

### Next

- Make the vault the paying account, or add a co-signer that signs HSP payments only with vault approval, so no payment can skip the vault.
- Payee changes that require supplier confirmation and a time lock.
- Auth API and SDK for outside agents, per-company permissions, external audit.

---

## 10. Repository layout

```text
HasKey-/
├── apps/
│   ├── api/
│   │   ├── src/offchain/       # documents, policy decisions, evidence and independent verification
│   │   ├── src/trade/          # buying and supplier agents, demo engine, API
│   │   └── scripts/            # automated demo, independent verification, live HSP payment
│   └── web/                    # company Workspace and Operator screens
├── chains/hashkey/
│   ├── contracts/src/          # AgentVault, EvidenceRegistry, TestUSDC
│   ├── vault/                  # viem clients, deployment, tests
│   ├── hsp-adapter/            # HSP MCP integration
│   └── deployments/            # mainnet and testnet deployments, HSP payment records
├── packages/core/              # shared types and data model
├── BACKEND.md
├── OFFCHAIN.md
├── README.md                   # English
└── README.ko.md                # 한국어
```

### More docs (Korean)

| Doc | Contents |
|---|---|
| [OFFCHAIN.md](OFFCHAIN.md) | Off-chain decisions, evidence format, independent verification CLI |
| [BACKEND.md](BACKEND.md) | Vault and HSP backend, keys and rights, environment variables, deployment |
| [chains/hashkey/README.md](chains/hashkey/README.md) | Contract functions, reason bits, addresses, HSP |
| [apps/api/README.md](apps/api/README.md) | HTTP API and demo scenario |
| [apps/web/INTEGRATION.md](apps/web/INTEGRATION.md) | Frontend integration, Vercel proxy, wallet login |

---

## Team TMI

[@ik-s](https://github.com/ik-s) (PM, off-chain and frontend) · [@0xyuanyx](https://github.com/0xyuanyx) (idea, on-chain and backend)

**HasKey? Limit what an agent can pay, block the wrong payment, and prove why.**
