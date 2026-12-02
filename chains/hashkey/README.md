# chains/hashkey — On-chain (HashKey Chain)

| 폴더 | 내용 |
|---|---|
| `contracts/` | `AgentVault.sol`: 회사 자금 금고. 관리자(MetaMask)가 구매 Agent 키에 권한(허용 거래처·건당/일/총 한도·만료)을 주고, 금고가 결제마다 직접 확인한다. 범위 밖 요청은 0원 이동 + 같은 tx에서 자동 동결 + `Blocked` 이벤트. `EvidenceRegistry.sol`: 결제 판단 증거 해시를 한 번만 기록하는 저장소. `TestUSDC.sol`: 테스트넷용 6자리 토큰 |
| `vault/` | viem 클라이언트(`ViemVault`, `ViemEvidence`), 테스트 체인(ganache), 배포·키 스크립트 |
| `hsp-adapter/` | HSP Agentic Payment MCP 클라이언트 |
| `deployments/` | 배포·결제 기록 (주소·tx, 비밀 아님) |

## 테스트넷 배포 (현재)

HashKey Chain Testnet (체인 ID 133). 세 컨트랙트 모두 탐색기에서 소스 검증을 마쳤다. 탐색기의 Write Contract 탭에서 MetaMask로 바로 호출할 수 있다.

| | 주소 |
|---|---|
| AgentVault (회사: 커피의 신, 10,000 tUSDC) | [`0x9970a2d1320e5758135ef6904a59ac8017e25d9f`](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) · 배포 블록 36521648 |
| TestUSDC (금고 토큰) | [`0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d`](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) |
| EvidenceRegistry | [`0x1168791188fa45e70e8228455e400784ee67dea1`](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) · 배포 블록 36521612 |
| 관리자 (MetaMask, 두 컨트랙트의 owner) | `0x20F07Bef0126045643Ee1FF9a4b810450C17B971` |
| 검증 서비스 키 (Evidence 등록 키, 금고 가디언) | `0x350ebE1BD651cb00aB32766d0D7Df0f9D6172907` |

## 실행

```bash
pnpm install
pnpm test                                        # 금고·증거 저장소 테스트 (ganache, 1~2분)
pnpm --filter @offchase/hashkey-vault build:abi  # 컨트랙트를 고쳤을 때 ABI 다시 생성
```

키는 맥 키체인에 `HASHKEY_` 이름으로만 둔다 (`keys:new`). 저장소·채팅·`.env`에 쓰지 않는다.

## 금고 함수

| 누가 | 함수 | 하는 일 |
|---|---|---|
| 관리자 | `setPayee(payee, allowed, label)` | 허용 수취 주소 등록 (데모의 Wallet A) |
| 관리자 | `setGuardian(g)` | 가디언 지정. 가디언은 동결만 할 수 있다 |
| 관리자 | `grant(agent, maxPerPayment, dailyCap, totalCap, expiresAt)` | Agent 키에 권한. 이전 권한은 같은 tx에서 폐기 (교체) |
| 관리자·가디언 | `freeze(reason)` / 관리자 `unfreeze()` | 동결 / 해제 (Agent를 바꾸지 않는 복구) |
| 관리자 | `revoke()` | 영구 폐기 |
| Agent | `check(payee, amount, ref)` (읽기) | 보내기 전 확인. 사유 비트를 돌려준다 |
| Agent | `pay(payee, amount, ref)` | 금고에서 거래처로 바로 지급 |
| Agent | `authorizeExternal(payee, amount, ref, chainId)` | 다른 체인 결제(HSP) 한 건 승인·기록. 토큰은 안 움직임 |
| Agent | `confirmHsp(ref, hspPaymentId, txHash)` | HSP 확정 뒤 결제 ID와 tx 기록 |

`ref`는 `keccak256(utf8(결제 ID))`. 클라이언트의 `paymentRef("PAY-001")`가 같은 값을 만든다.

사유 비트: 1 비활성(동결·폐기) · 2 만료 · 4 허용 안 된 수취 주소 · 8 건당 한도 초과 · 16 일 한도 초과 · 32 총 한도 초과 · 64 이미 처리된 결제 ID · 128 이전 결제가 아직 열려 있음 · 256 잔액 부족.
4·8·16·32·128이 Agent 키에서 들어오면 금고는 0원 처리하고 같은 tx에서 동결한다. 프롬프트 인젝션으로 Agent가 Wallet B에 결제를 요청하는 경우가 4에 걸린다.

## EvidenceRegistry

원본(PDF, 계약, 결제 요청, 정책, 판단 결과)은 오프체인에 두고, 해시와 식별 정보만 기록한다.

| 누가 | 함수 | 하는 일 |
|---|---|---|
| 등록 키 | `register(evidenceId, hash, paymentRef, kind)` | 증거 하나 기록. 같은 ID는 다시 못 씀 (`AlreadyRegistered`) |
| 누구나 | `verify(evidenceId, hash)` | 기록된 해시와 같으면 true |
| 누구나 | `get(evidenceId)` | hash, paymentRef, registrar, registeredAt, kind |
| 누구나 | `evidenceOf(paymentRef)` | 그 결제에 연결된 증거 ID 목록 (등록 순) |
| owner | `setRegistrar(addr, allowed)` | 등록 키 추가·삭제 |

- `evidenceId`·`paymentRef`는 bytes32. 클라이언트에서 `evidenceId("EV-PAY-001-decision")`, `paymentRef("PAY-001")`로 문자열을 바꾼다. 결제와 무관한 증거는 `paymentRef` 0.
- `hash`는 32바이트면 된다 (keccak256, sha256). `hashEvidence(문자열)`은 keccak256.
- `kind`는 64바이트 이하 문자열 (예: `decision`, `incident`, `recovery`).
- 이벤트: `EvidenceRegistered(evidenceId, paymentRef, registrar, hash, kind)`.

```ts
import { ViemEvidence, evidenceId, hashEvidence } from "@offchase/hashkey-vault/evidence";

const ev = new ViemEvidence({ address: "0x1168791188fa45e70e8228455e400784ee67dea1", publicClient, wallet /* 등록 키 */ });
const h = hashEvidence(JSON.stringify(decision)); // 직렬화 규칙은 오프체인에서 고정
await ev.register({ id: "EV-PAY-001-decision", hash: h, paymentId: "PAY-001", kind: "decision" });
await ev.verify("EV-PAY-001-decision", h); // true
```

ABI: `vault/src/evidence-artifact.ts`, `vault/src/vault-artifact.ts` (탐색기에서도 받을 수 있음).

## HSP

- QA 서버 `https://mcp-qa.hashkeymerchant.com/`가 지금 이 IP에서 열린다. 지원 체인은 Sepolia(11155111), HashKey Chain Testnet(133) 등이고, eip3009 USDC는 Sepolia `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, HashKey Testnet `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6`.
- 실결제 한 건: `apps/api/scripts/hsp-pay.ts` (`pnpm --filter @offchase/api run hsp:pay`). `VAULT_ADDRESS`를 주면 결제 전 금고 `authorizeExternal`, 결제 뒤 `confirmHsp`까지 한다. 결과는 `deployments/hsp-payment-*.json`.
- 금고 토큰(TestUSDC, HashKey)과 HSP 결제 토큰(USDC, Sepolia)은 서로 다른 자산이다. 금고는 HSP 결제를 같은 규칙으로 승인하고 기록하지만, Sepolia USDC를 직접 붙잡지는 않는다. Agent 키의 Sepolia 잔액은 결제 한 건 금액만 둔다.
