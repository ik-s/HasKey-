# HasKey? 백엔드

Agent 키가 털려도 돈이 빠져나가지 않게 막는 백엔드입니다. 회사 돈은 HashKey Chain의 **금고 컨트랙트(AgentVault)** 에 있고, 금고가 결제마다 Agent 권한(허용 거래처·건당/일/총 한도·만료)을 직접 확인합니다. 범위 밖 요청은 **0원 처리 + 같은 트랜잭션에서 권한 자동 동결 + 증거 이벤트**로 끝납니다. 실제 대금 정산은 HSP(Sepolia)로 합니다.

## 누가 무엇을 하나

| 주체 | 키 | 하는 일 |
|---|---|---|
| 구매사 관리자 | MetaMask | 허용 거래처 등록, Agent 권한 부여(G1·G2), 동결 해제, 영구 폐기 |
| 구매 Agent | 서버 키 | 청구서 확인 → 금고 `check` → 금고 승인 → HSP 서명·제출 → 금고에 HSP 결제 ID 기록 |
| 공급 Agent | 서버 키 | 외부 계약 서명, HSP 가맹점 주문, 서명된 청구서 발행, 정산 확인 |
| 금고 (AgentVault) | 컨트랙트 | 결제마다 권한 확인, 범위 밖이면 0원 + 자동 동결 + `Blocked` 이벤트, 모든 결정을 체인에 기록 |
| HSP | Sepolia | 실제 스테이블코인 정산 (현재 목, 운영진 IP 허용 뒤 실호출) |

정상 Agent는 보내기 전에 항상 금고 `check`를 먼저 부르므로, 범위 밖 요청이 금고에 직접 들어오면 그 자체를 키 탈취 신호로 봅니다.

## 폴더

| 경로 | 내용 |
|---|---|
| `packages/core` | 공통 타입. 화면이 받는 데이터 모양은 `src/security.ts` (프론트 `securityApi.ts`와 같은 필드 + 체인 정보) |
| `chains/hashkey/contracts` | `AgentVault.sol`, `TestUSDC.sol` |
| `chains/hashkey/vault` | 금고 클라이언트(viem), 로컬 테스트 체인, 배포·키 스크립트 → [README](chains/hashkey/README.md) |
| `chains/hashkey/hsp-adapter` | HSP 공식 Agentic Payment MCP 클라이언트 |
| `apps/api` | 구매·공급 Agent, 데모 엔진, HTTP API → [README](apps/api/README.md) |

## 바로 실행 (키·지갑 없이)

```bash
pnpm install
pnpm test                                  # 금고 규칙 + 데모 흐름 테스트
pnpm --filter @offchase/api start          # 로컬 체인에 실제 금고를 배포하고 API 시작 → http://localhost:8790
pnpm --filter @offchase/api demo           # 다른 터미널: 처음부터 끝까지 한 바퀴
```

## 데모 흐름 (프론트 목과 같은 단계 0~9)

1. 외부 Agent 연동 · 권한 G1 부여 → 외부 계약 v1 → 결제 요청 PAY-001
2. **키 탈취 정황 발생**: 탈취된 G1 키로 금고를 직접 호출 → 0원, 자동 동결, 사고 자동 생성
3. 관리자가 MetaMask로 G1 폐기 (폐기 반영 실패도 재현 가능)
4. 탈취 키로 PAY-001 재실행 → 금고 거부, HSP 미호출, 실제 지급 0
5. 지급 여부 확인 → 새 Agent에 G2 → PAY-002 정상 정산(HSP) → 중복 요청은 금고가 거절

## 테스트넷 배포 (HashKey Chain Testnet, 체인 ID 133)

| | 주소 |
|---|---|
| 금고 AgentVault | [`0x53d90bb68d40e8eb3af797cbc99ada708fc2e60a`](https://testnet-explorer.hskchain.net/address/0x53d90bb68d40e8eb3af797cbc99ada708fc2e60a) |
| TestUSDC | `0x85906cacf1d073fde8d3067d1deb53ada69cc23e` |
| 관리자 (MetaMask) | `0x20F07Bef0126045643Ee1FF9a4b810450C17B971` |
| 구매 Agent G1 (탈취되는 키) | `0x95cd1Fea1fCc834c5C0a01F8418F1EF5eAfE423c` |
| 구매 Agent G2 (교체용) | `0x88Ff2202742Fd214B65E71fcFeca77104EbDfda4` |
| 공급 Agent | `0x1410e3FF2C328baFE3c7fb5aCAd5c92E0B9bb578` |

RPC `https://testnet.hsk.xyz` · 탐색기 `https://testnet-explorer.hskchain.net` · 배포 기록 `chains/hashkey/deployments/`

## live 모드

- 키는 맥 키체인에 `HASHKEY_*` 이름으로만 둡니다 (`pnpm --filter @offchase/hashkey-vault run keys:new`). 저장소·채팅·`.env`에 쓰지 않습니다.
- 관리자 서명은 브라우저 MetaMask로 합니다. 서버가 관리자 서명이 필요하면 `WALLET_REQUIRED` 오류와 함께 보낼 금고 함수·인자를 돌려줍니다.
- 환경변수는 [`apps/api/.env.example`](apps/api/.env.example).

## 보장 범위와 한계

- 금고는 **송금 시점에** 권한을 강제합니다. 탈취 키로 Agent 프로그램을 건너뛰고 금고를 직접 불러도 범위를 못 벗어납니다.
- HSP(Sepolia) 결제는 Agent 키가 직접 서명합니다. 그래서 Agent 키의 Sepolia 잔액은 결제 한 건 금액만 두어, 키를 털려도 잃는 범위를 그 한 건으로 묶습니다. 금고는 HSP 결제마다 같은 규칙으로 승인·기록합니다.
- HSP는 아직 실호출 전입니다 (목으로 같은 흐름 확인).
