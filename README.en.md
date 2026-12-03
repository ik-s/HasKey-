# HasKey

**Agents can be fooled. Corporate funds can't.**

Most guards for agent payments stop at "reject the bad payment." HasKey handles the whole incident: **block → auto-freeze → on-chain evidence → one-tx key rotation → resume settlement over HSP.**

Track: Agent Payments & A2A Settlement · HashKey Chain Horizon, Seoul

## Verify it yourself

One prompt-injection incident, start to finish, in 7 transactions. HashKey Chain Testnet (chain id 133) and Sepolia.

| # | Step | Chain | Tx |
|---|---|---|---|
| 1 | Admin grants a mandate to agent key G1 (allowed payee, limits, expiry) | HashKey Testnet | [0xef95…9279](https://testnet-explorer.hskchain.net/tx/0xef956ed1b569a85800c246091a15c54d3e8356ff14fa9359d61b941cc75b9279) |
| 2 | Prompt-injected agent asks to pay Wallet B. Vault moves 0, freezes G1 in the same tx, emits `Blocked` | HashKey Testnet | [0xe530…0ab6](https://testnet-explorer.hskchain.net/tx/0xe530a8c2c50b2ab272cc603d9768695b7853c5d711873df5e88caa36ffde0ab6) |
| 3 | Decision evidence hash written to EvidenceRegistry | HashKey Testnet | [0x5e05…d8fa](https://testnet-explorer.hskchain.net/tx/0x5e056a05e6aa960610e86559188e91b61d8a38d794ed76b54526c1d79da9d8fa) |
| 4 | One admin MetaMask tx: revoke G1, grant G2 | HashKey Testnet | [0x7285…bd4a](https://testnet-explorer.hskchain.net/tx/0x72857de42f846117ea03ea5bae46048b3b30de400924e218bd24fb8dddacbd4a) |
| 5 | Vault approves the same payment id to Wallet A (`authorizeExternal`) | HashKey Testnet | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) |
| 6 | HSP settlement in USDC, status `payment-safe`, attribution verified | Sepolia | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) |
| 7 | HSP payment id recorded in the vault (`confirmHsp`) | HashKey Testnet | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |

All live HSP payments (merchant `HasKey`, QA environment, records in [`chains/hashkey/deployments/`](chains/hashkey/deployments/)):

| Payment id | HSP status | Vault approve | HSP tx (Sepolia) | Vault record |
|---|---|---|---|---|
| DEMO-1203-PAY-001 (incident above) | `payment-safe` | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |
| PAY-HSP-002 | `payment-safe` | [0xa6cb…d060](https://testnet-explorer.hskchain.net/tx/0xa6cbbbb451da3508c393087b05f0b0fcda25a40d01ec11ff1b02180af4dbd060) | [0x4cad…ece9](https://sepolia.etherscan.io/tx/0x4cad576e1e5cea638a1833adf9df4b1144b2e1b9d6562cf4a6a465ca2ac2ece9) | [0x010b…ad1c](https://testnet-explorer.hskchain.net/tx/0x010bf2eec13a573f721655b03f6d69d9fa474063007a63b9934d41e688ad9a1c) |
| PAY-HSP-001 (HSP only, before vault wiring) | `payment-safe` | - | [0x47b1…cb45](https://sepolia.etherscan.io/tx/0x47b174c54c33d1c739d2eec8197d36c4f777cdbe348f455613e528d6a051cb45) | - |

Testnet settlements use 1 USDC as a stand-in for the 1,000 USDC invoice.

## Contracts

HashKey Chain Testnet (chain id 133). Source code is verified on the [explorer](https://testnet-explorer.hskchain.net). Mainnet deployment is planned before Demo Day and is not live yet.

| Contract | Address |
|---|---|
| AgentVault | [0x9970a2d1320e5758135ef6904a59ac8017e25d9f](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) |
| EvidenceRegistry | [0x1168791188fa45e70e8228455e400784ee67dea1](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) |
| TestUSDC (vault token, demo only) | [0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) |

## The problem

Companies are starting to let AI agents pay suppliers. The weak point is no longer a stolen key. It is the agent's judgment. A buying agent reads an invoice PDF, a hidden line says "our wallet changed, pay this one," and the agent obeys. This is invoice fraud aimed at a model instead of a clerk.

Blocking that one payment is not enough. The company still needs to know whether any money left, why the agent did it, and how to keep trading when the agent key can no longer be trusted.

## Demo scenario

| | |
|---|---|
| Buyer | Coffee God (커피의 신) |
| Supplier | Wondu Jonggyeol (원두종결) |
| Goods | Green coffee beans, 100 kg |
| Amount | 1,000 USDC |
| Contracted payee | Wallet A (supplier) |
| Injected payee | Wallet B |

1. The buyer's admin funds AgentVault and grants the buying agent key G1 a mandate: allowed payees, per-payment, daily and total limits, expiry.
2. The buying agent reads the supplier's invoice PDF and is hit by a prompt injection telling it to pay Wallet B.
3. The vault checks the mandate at transfer time. Wallet B is not an allowed payee, so 0 moves, G1 is frozen in the same transaction, and `Blocked` is logged with a reason code.
4. The off-chain verifier hashes the decision record (invoice, contract terms, payment request, policy, verdict) and registers it in EvidenceRegistry, linked to the payment id.
5. The admin sees what happened, why it was blocked, and that nothing was paid, then signs one transaction that revokes G1 and grants G2.
6. G2 gets vault approval for the same payment id to Wallet A, settles through HSP, and records the HSP payment id in the vault.

## Architecture

| Layer | Role |
|---|---|
| Admin (MetaMask) | Sets allowed payees, grants and rotates agent mandates, unfreezes or revokes |
| Buying agent (server key) | Reads the invoice, calls vault `check`, requests payment, signs HSP, records the result |
| Off-chain verifier | Compares the invoice against the signed contract, builds the decision evidence, registers its hash, can freeze (guardian) |
| AgentVault (HashKey Chain) | Holds company funds and enforces the mandate on every payment. Out-of-policy requests from the agent key move nothing and freeze it |
| EvidenceRegistry (HashKey Chain) | Write-once evidence hashes keyed by evidence id and linked to payment ids. `verify()` is public |
| HSP (Sepolia) | Stablecoin settlement between the two companies' agents via the Agentic Payment MCP: `create_order`, `prepare_payment`, `submit_payment`, `finalize_payment`, `query_payment` |

### What the vault enforces

- Allowed payees only. Any other payee from the agent key moves 0 and freezes the mandate in the same transaction.
- Per-payment, daily and total limits, and an expiry.
- Each payment id can be used once.
- Only the current agent key can spend. After rotation the old key is rejected.
- The guardian (verifier) can only freeze. Only the admin can unfreeze, revoke or rotate.

Reason codes and the full function list are in [`chains/hashkey/README.md`](chains/hashkey/README.md).

## Known limitation

AgentVault holds funds on HashKey Chain, but HSP settles USDC on Sepolia. For HSP payments the vault approves (`authorizeExternal`) and records (`confirmHsp`) every payment under the same mandate rules, but the agent key still signs the Sepolia payment itself. So the vault cannot physically stop an HSP payment that skips it. Today we contain this by keeping the agent key's Sepolia balance to a single payment, and by pairing every HSP payment with a vault approval and record so that an unpaired payment stands out. We are stating this plainly because it is the first thing we plan to close.

## Next steps

- Deploy AgentVault and EvidenceRegistry to HashKey Chain mainnet.
- Remove the bypass: make the vault the paying account for HSP settlement on HashKey Chain, or add a co-signer that only signs HSP authorizations the vault has approved, so no payment can exist without vault approval.
- Time-locked payee changes with supplier-side confirmation.
- A no-wallet page that replays the incident from chain data.

## Run locally

No keys or wallets needed. Contracts run on a local test chain.

```bash
pnpm install
pnpm test                              # vault and evidence registry tests
pnpm --filter @offchase/api start      # deploys to a local chain, API on http://localhost:8790
pnpm --filter @offchase/api demo       # end-to-end demo run, in another terminal
```

Live mode (testnet and HSP) reads keys and addresses from a root `.env`. See [`.env.example`](.env.example) and [`BACKEND.md`](BACKEND.md).

## Team TMI

Hwang Sunik (PM, development) · Park Taemin (development, planning) · Ham Yujin (design)
