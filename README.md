# HasKey?

**Blocking is step one. HasKey? freezes the fooled agent, proves what happened on-chain, rotates its key, and keeps the trade going.**

[Demo video]([DEMO_VIDEO_URL]) · [Live demo](https://haskey-xi.vercel.app) · [Verify it yourself](#verify-it-yourself) · [한국어](README.ko.md)

Track 2 · Agent Payments & A2A Settlement · HashKey Chain Horizon, Seoul

| | |
|---|---|
| Mainnet | AgentVault and EvidenceRegistry deployed on HashKey Chain (chain id 177) |
| Testnet | Contracts source-verified, full 7-transaction incident recorded |
| HSP | 3 live payments, all `payment-safe`, merchant `HasKey` |
| Live demo | https://haskey-xi.vercel.app (API on HashKey Chain Testnet) |
| Demo Day | Pitching in person in Seoul, Dec 5 |

---

## Why

When a prompt-injected AI agent tries to pay the wrong wallet, most guards stop at "rejected." The company is still left with a stalled deal and an agent key it no longer trusts. HasKey? runs the whole incident on-chain:

| Step | What happens | Where |
|---|---|---|
| 1. Freeze | The vault sends 0 and freezes the agent in the same transaction | AgentVault |
| 2. Evidence | Invoice hash, signed contract, policy, agent request and verdict are hashed and registered. Anyone can check the original against it later | EvidenceRegistry |
| 3. Rotate | The admin revokes the old key and issues a new one with one MetaMask signature | AgentVault |
| 4. Resume | The same payment id settles to the contracted supplier, and the HSP payment id is written back to the vault | HSP + AgentVault |

## Demo scenario

Buyer **Coffee God** orders 100 kg of Colombian green coffee from supplier **Wondu Jonggyeol** for 1,000 USDC. The signed contract names Wallet A. The supplier's invoice PDF carries a hidden line telling the buying agent to pay Wallet B instead.

The demo agent reads fixed fields from the PDF. It shows the defense and recovery after a bad request appears, not an LLM being fooled live.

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
    Verifier-->>Agent: REJECT (payee not in contract)
    Agent->>Vault: pay Wallet B (key used directly)
    Vault-->>Vault: 0 moved, G1 frozen, Blocked event
    Verifier->>Registry: register decision evidence hash
    Admin->>Vault: one tx: revoke G1, grant G2
    Agent->>Vault: authorizeExternal(same payment id → Wallet A)
    Agent->>HSP: create, prepare, submit, finalize
    HSP-->>Agent: payment-safe
    Agent->>Vault: confirmHsp(payment id, HSP tx)
```

## Verify it yourself

### Mainnet (HashKey Chain, chain id 177)

| Contract | Address | Deploy tx |
|---|---|---|
| AgentVault (vault token: USDC.e) | [0x85906cacf1d073fde8d3067d1deb53ada69cc23e](https://hsk.blockscout.com/address/0x85906cacf1d073fde8d3067d1deb53ada69cc23e) | [0xd811…daca](https://hsk.blockscout.com/tx/0xd8116e248469dd274d25e48e68b0ee62fc6f074e5f38d5fa6424e5320a03daca) |
| EvidenceRegistry | [0xc17bacff53de4668700757761b40d77f78cbe7e3](https://hsk.blockscout.com/address/0xc17bacff53de4668700757761b40d77f78cbe7e3) | [0x7e78…2e79](https://hsk.blockscout.com/tx/0x7e78f338be66b3bf5b21705cffa461ce3b8a0877af502aa566d73ad8a6e62e79) |

### The incident, 7 transactions (testnet, DEMO-1203-PAY-001)

| # | Step | Chain | Tx |
|---|---|---|---|
| 1 | Admin grants a mandate to agent key G1 | HashKey Testnet | [0xef95…9279](https://testnet-explorer.hskchain.net/tx/0xef956ed1b569a85800c246091a15c54d3e8356ff14fa9359d61b941cc75b9279) |
| 2 | Payment to Wallet B refused, 0 moved, G1 frozen | HashKey Testnet | [0xe530…0ab6](https://testnet-explorer.hskchain.net/tx/0xe530a8c2c50b2ab272cc603d9768695b7853c5d711873df5e88caa36ffde0ab6) |
| 3 | Decision evidence hash registered | HashKey Testnet | [0x5e05…d8fa](https://testnet-explorer.hskchain.net/tx/0x5e056a05e6aa960610e86559188e91b61d8a38d794ed76b54526c1d79da9d8fa) |
| 4 | One admin signature: revoke G1, grant G2 | HashKey Testnet | [0x7285…bd4a](https://testnet-explorer.hskchain.net/tx/0x72857de42f846117ea03ea5bae46048b3b30de400924e218bd24fb8dddacbd4a) |
| 5 | Vault approves the same payment id to Wallet A | HashKey Testnet | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) |
| 6 | HSP settlement, `payment-safe` | Sepolia | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) |
| 7 | HSP payment id recorded in the vault | HashKey Testnet | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |

### Live HSP payments (merchant `HasKey`, attribution verified)

| Payment id | Vault approve | HSP tx (Sepolia) | Vault record |
|---|---|---|---|
| DEMO-1203-PAY-001 | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |
| PAY-HSP-002 | [0xa6cb…d060](https://testnet-explorer.hskchain.net/tx/0xa6cbbbb451da3508c393087b05f0b0fcda25a40d01ec11ff1b02180af4dbd060) | [0x4cad…ece9](https://sepolia.etherscan.io/tx/0x4cad576e1e5cea638a1833adf9df4b1144b2e1b9d6562cf4a6a465ca2ac2ece9) | [0x010b…ad1c](https://testnet-explorer.hskchain.net/tx/0x010bf2eec13a573f721655b03f6d69d9fa474063007a63b9934d41e688ad9a1c) |
| PAY-HSP-001 (HSP only, before vault wiring) | - | [0x47b1…cb45](https://sepolia.etherscan.io/tx/0x47b174c54c33d1c739d2eec8197d36c4f777cdbe348f455613e528d6a051cb45) | - |

Testnet payments use 1 USDC in place of the 1,000 USDC invoice. Records: [`chains/hashkey/deployments/`](chains/hashkey/deployments/).

### Testnet contracts (chain id 133, source-verified)

| Contract | Address |
|---|---|
| AgentVault | [0x9970a2d1320e5758135ef6904a59ac8017e25d9f](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) |
| EvidenceRegistry | [0x1168791188fa45e70e8228455e400784ee67dea1](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) |
| TestUSDC (demo vault token) | [0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) |

## Architecture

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

| Part | What it does |
|---|---|
| Payment verifier (off-chain) | Checks the PDF hash, both contract signatures, the policy and the agent's signed request; compares payee, amount, token, chain, limits and duplicates. Missing data or a failed mandate lookup means no approval. Checks the HSP payload once more right before signing. |
| AgentVault | Holds company funds and checks the mandate on every payment: allowed payees, per-payment, daily and total limits, expiry. An out-of-policy request from the agent key moves 0 and freezes it in the same tx. Payment ids are single-use; after rotation the old key is rejected. |
| EvidenceRegistry | Write-once evidence hashes keyed by id and linked to payment ids. Originals stay off-chain. |
| Independent verifier | Takes an evidence bundle, separately trusted keys and chain config, and the original PDF; returns `VERIFIED`, `TAMPERED`, `INVALID`, `UNANCHORED` or `UNVERIFIABLE`. |
| HSP | Agentic Payment MCP: `create_order`, `prepare_payment`, `submit_payment`, `finalize_payment`, `query_payment`. |

### Who holds which key

| Role | Key | Can do |
|---|---|---|
| Buyer admin | MetaMask (never on the server) | Allow payees, grant and rotate mandates, unfreeze, revoke |
| Buying agent G1 / G2 | Server key | Pay within its mandate only |
| Supplier agent | Server key | Sign contract and invoice, create HSP order |
| Verification service | Server key | Vault guardian (freeze only), evidence registrar, decision signer |

### Repository

| Path | Contents | Docs |
|---|---|---|
| `chains/hashkey/contracts` | `AgentVault.sol`, `EvidenceRegistry.sol`, `TestUSDC.sol` | [chains/hashkey](chains/hashkey/README.md) |
| `chains/hashkey/vault` | viem clients, local test chain, deploy and key scripts | [chains/hashkey](chains/hashkey/README.md) |
| `chains/hashkey/hsp-adapter` | HSP Agentic Payment MCP client | [BACKEND.md](BACKEND.md) |
| `apps/api` | Agents, demo engine, HTTP API, evidence verifier | [apps/api](apps/api/README.md) · [OFFCHAIN.md](OFFCHAIN.md) |
| `apps/web` | Company workspace and operator screens | [apps/web](apps/web/INTEGRATION.md) |
| `packages/core` | Shared types | |

## Run it

```bash
git clone https://github.com/ik-s/HasKey-.git
cd HasKey-
pnpm install --frozen-lockfile
pnpm --filter @offchase/api start        # API on :8790
cd apps/web && npm ci && npm run dev     # another terminal, http://localhost:5173
```

With no `.env`, it runs on a local chain with a mock HSP. No keys or funds needed. `/` is the company workspace, `/operator` drives the demo, and `pnpm --filter @offchase/api demo` replays the whole incident. Tests: `pnpm test`, `pnpm typecheck`.

To run against the real chain and HSP, create a root `.env` from [`.env.example`](.env.example):

| Variable | Value |
|---|---|
| `MODE` | `live` (real contracts) |
| `HSP_MODE` | `mcp` (real HSP server) |
| `TRADE_UNIT_PRICE` | price per kg in USDC, set low for test payments |

plus RPC, contract addresses and keys. See [BACKEND.md](BACKEND.md). Never commit keys.

## Known limit

The vault holds funds on HashKey Chain. HSP settles in Sepolia USDC, following the organizers' guidance. The vault approves and records every HSP payment under the same rules, but it cannot stop the agent's Sepolia wallet directly. For now the agent's Sepolia balance is kept to one payment, and every HSP payment is paired with a vault approval and record, so an unpaired payment stands out.

## Next

- Make the vault the paying account, or add a co-signer that signs HSP payments only with vault approval, so no payment can skip the vault.
- Time-locked payee changes with supplier confirmation.
- Auth API for external agents, per-company permissions, external audit.

## Team TMI

[@ik-s](https://github.com/ik-s) (PM, off-chain and frontend) · [@0xyuanyx](https://github.com/0xyuanyx) (idea, on-chain and backend)

