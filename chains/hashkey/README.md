# chains/hashkey: 온체인 (HashKey Chain)

| 폴더 | 내용 |
|---|---|
| `contracts/` | `AgentVault.sol` 회사 자금 금고, `EvidenceRegistry.sol` 증거 해시 저장소, `TestUSDC.sol` 테스트넷용 6자리 토큰 |
| `vault/` | viem 클라이언트(`ViemVault`, `ViemEvidence`), 테스트 체인(ganache), 배포·키 스크립트 |
| `hsp-adapter/` | HSP Agentic Payment MCP 클라이언트 |
| `deployments/` | 배포·결제 기록 (주소·tx만, 비밀 아님) |

## 배포 주소

### 메인넷 (HashKey Chain, 체인 ID 177)

| 컨트랙트 | 주소 | 배포 tx | 블록 |
|---|---|---|---|
| AgentVault (금고 토큰 USDC.e `0x054e…8D0a`) | [`0x85906cacf1d073fde8d3067d1deb53ada69cc23e`](https://hsk.blockscout.com/address/0x85906cacf1d073fde8d3067d1deb53ada69cc23e) | [0xd811…daca](https://hsk.blockscout.com/tx/0xd8116e248469dd274d25e48e68b0ee62fc6f074e5f38d5fa6424e5320a03daca) | 30958931 |
| EvidenceRegistry | [`0xc17bacff53de4668700757761b40d77f78cbe7e3`](https://hsk.blockscout.com/address/0xc17bacff53de4668700757761b40d77f78cbe7e3) | [0x7e78…2e79](https://hsk.blockscout.com/tx/0x7e78f338be66b3bf5b21705cffa461ce3b8a0877af502aa566d73ad8a6e62e79) | 30958946 |

### 테스트넷 (HashKey Chain Testnet, 체인 ID 133)

세 컨트랙트 모두 탐색기에서 소스 검증을 마쳤다. 탐색기의 Write Contract 탭에서 MetaMask로 바로 호출할 수 있다.

| 컨트랙트 | 주소 | 블록 |
|---|---|---|
| AgentVault (회사: 커피의 신) | [`0x9970a2d1320e5758135ef6904a59ac8017e25d9f`](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) | 36521648 |
| TestUSDC (금고 토큰) | [`0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d`](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) | |
| EvidenceRegistry | [`0x1168791188fa45e70e8228455e400784ee67dea1`](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) | 36521612 |

### 주체

| 주체 | 주소 | 권한 |
|---|---|---|
| 관리자 (MetaMask) | `0x20F07Bef0126045643Ee1FF9a4b810450C17B971` | 금고·증거 저장소 owner |
| 검증 서비스 키 | `0x350ebE1BD651cb00aB32766d0D7Df0f9D6172907` | 금고 guardian (테스트넷), 증거 registrar |
| 구매 Agent G1 (탈취 시연용) | `0x95cd1Fea1fCc834c5C0a01F8418F1EF5eAfE423c` | 권한 범위 안 결제 |
| 구매 Agent G2 (교체용) | `0x88Ff2202742Fd214B65E71fcFeca77104EbDfda4` | 권한 범위 안 결제, HSP 서명 |
| 공급 Agent (Wallet A) | `0x1410e3FF2C328baFE3c7fb5aCAd5c92E0B9bb578` | 허용 수취 주소 |

## 실행

```bash
pnpm install --frozen-lockfile
pnpm test                                        # 금고·증거 저장소 테스트 (ganache, 1~2분)
pnpm --filter @offchase/hashkey-vault build:abi  # 컨트랙트를 고쳤을 때 ABI 다시 생성
```

키는 맥 키체인에 `HASHKEY_` 이름으로 둔다 (`keys:new`). 저장소·채팅에 쓰지 않는다.

## AgentVault

```mermaid
stateDiagram-v2
    [*] --> Active: grant (관리자)
    Active --> Active: pay · authorizeExternal (권한 안)
    Active --> Frozen: 범위 밖 요청 (자동) · freeze (관리자·가디언)
    Frozen --> Active: unfreeze (관리자)
    Active --> Revoked: revoke · 새 grant (교체)
    Frozen --> Revoked: revoke · 새 grant (교체)
    Revoked --> [*]
```

| 누가 | 함수 | 하는 일 |
|---|---|---|
| 관리자 | `setPayee(payee, allowed, label)` | 허용 수취 주소 등록 (데모의 Wallet A) |
| 관리자 | `setGuardian(g)` | 가디언 지정. 가디언은 동결만 할 수 있다 |
| 관리자 | `grant(agent, maxPerPayment, dailyCap, totalCap, expiresAt)` | Agent 키에 권한. 이전 권한은 같은 tx에서 폐기 (교체) |
| 관리자·가디언 | `freeze(reason)` / 관리자 `unfreeze()` | 동결 / 해제 |
| 관리자 | `revoke()` | 영구 폐기 |
| Agent | `check(payee, amount, ref)` (읽기) | 보내기 전 확인. 사유 비트를 돌려준다 |
| Agent | `pay(payee, amount, ref)` | 금고에서 거래처로 바로 지급 |
| Agent | `authorizeExternal(payee, amount, ref, chainId)` | 다른 체인 결제(HSP) 한 건 승인·기록. 토큰은 안 움직임 |
| Agent | `confirmHsp(ref, hspPaymentId, txHash)` | HSP 확정 뒤 결제 ID와 tx 기록 |

`ref`는 `keccak256(utf8(결제 ID))`. 클라이언트의 `paymentRef("PAY-001")`가 같은 값을 만든다.

### 사유 비트

| 비트 | 뜻 | Agent 키에서 오면 자동 동결 |
|---|---|---|
| 1 | 비활성 (동결·폐기) | |
| 2 | 만료 | |
| 4 | 허용 안 된 수취 주소 (프롬프트 인젝션으로 Wallet B 요청) | ✓ |
| 8 | 건당 한도 초과 | ✓ |
| 16 | 일 한도 초과 | ✓ |
| 32 | 총 한도 초과 | ✓ |
| 64 | 이미 처리된 결제 ID | |
| 128 | 이전 결제가 아직 열려 있음 | ✓ |
| 256 | 잔액 부족 | |

자동 동결 대상이면 금고는 0원 처리하고 같은 tx에서 동결한 뒤 `Blocked`를 남긴다.

## EvidenceRegistry

원본(PDF, 계약, 결제 요청, 정책, 판단 결과)은 오프체인에 두고 해시와 식별 정보만 기록한다.

| 누가 | 함수 | 하는 일 |
|---|---|---|
| 등록 키 | `register(evidenceId, hash, paymentRef, kind)` | 증거 하나 기록. 같은 ID는 다시 못 씀 (`AlreadyRegistered`) |
| 누구나 | `verify(evidenceId, hash)` | 기록된 해시와 같으면 true |
| 누구나 | `get(evidenceId)` | hash, paymentRef, registrar, registeredAt, kind |
| 누구나 | `evidenceOf(paymentRef)` | 그 결제에 연결된 증거 ID 목록 (등록 순) |
| owner | `setRegistrar(addr, allowed)` | 등록 키 추가·삭제 |

| 필드 | 형식 |
|---|---|
| `evidenceId` · `paymentRef` | bytes32. 클라이언트에서 `evidenceId("EV-PAY-001-decision")`, `paymentRef("PAY-001")`. 결제와 무관한 증거는 `paymentRef` 0 |
| `hash` | 32바이트 (keccak256, sha256). `hashEvidence(문자열)`은 keccak256 |
| `kind` | 64바이트 이하 문자열 (예: `decision`, `incident`, `recovery`) |
| 이벤트 | `EvidenceRegistered(evidenceId, paymentRef, registrar, hash, kind)` |

```ts
import { ViemEvidence, evidenceId, hashEvidence } from "@offchase/hashkey-vault/evidence";

const ev = new ViemEvidence({ address: "0x1168791188fa45e70e8228455e400784ee67dea1", publicClient, wallet /* 등록 키 */ });
const h = hashEvidence(JSON.stringify(decision)); // 직렬화 규칙은 오프체인에서 고정
await ev.register({ id: "EV-PAY-001-decision", hash: h, paymentId: "PAY-001", kind: "decision" });
await ev.verify("EV-PAY-001-decision", h); // true
```

ABI: `vault/src/evidence-artifact.ts`, `vault/src/vault-artifact.ts` (탐색기에서도 받을 수 있다).

## HSP

| 항목 | 값 |
|---|---|
| QA 서버 | `https://mcp-qa.hashkeymerchant.com/` (일부 클라우드 IP는 Cloudflare에서 막힘) |
| 지원 체인 | Sepolia(11155111), HashKey Chain Testnet(133) 등 |
| eip3009 USDC | Sepolia `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, HashKey Testnet `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` |
| 실결제 한 건 | `pnpm --filter @offchase/api run hsp:pay`. `VAULT_ADDRESS`를 주면 결제 전 `authorizeExternal`, 결제 뒤 `confirmHsp`까지 한다. 결과는 `deployments/hsp-payment-*.json` |

금고 토큰(HashKey Chain)과 HSP 결제 토큰(Sepolia USDC)은 서로 다른 자산이다. 금고는 HSP 결제를 같은 규칙으로 승인하고 기록하지만 Sepolia USDC를 직접 붙잡지는 않는다. 그래서 Agent 키의 Sepolia 잔액은 결제 한 건 금액만 둔다.
