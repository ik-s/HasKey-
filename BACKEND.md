# 백엔드

구매사 자금은 HashKey Chain의 AgentVault 컨트랙트에 둔다. 구매 Agent 키에는 허용 거래처, 건당·일·총 한도, 만료가 붙은 권한만 주고, 금고가 결제할 때마다 이 권한을 확인한다. 범위를 벗어난 요청은 0원으로 처리되고, 같은 트랜잭션에서 권한이 동결되며 `Blocked` 이벤트가 남는다. 대금 정산은 HSP(Sepolia)로 한다.

정상 Agent는 보내기 전에 금고 `check`를 먼저 호출한다. 그래서 범위 밖 요청이 금고에 바로 들어오면 키가 탈취된 것으로 보고 동결한다.

## 역할

| 주체 | 키 | 하는 일 |
|---|---|---|
| 구매사 관리자 | MetaMask | 허용 거래처 등록, Agent 권한 부여(G1, G2), 동결 해제, 폐기 |
| 구매 Agent | 서버 키 | 청구서 확인 → 금고 `check` → 금고 승인 → HSP 서명·제출 → 금고에 HSP 결제 ID 기록 |
| 공급 Agent | 서버 키 | 외부 계약 서명, HSP 가맹점 주문, 청구서 서명, 정산 확인 |
| AgentVault | 컨트랙트 | 결제마다 권한 확인, 범위 밖이면 0원·동결·`Blocked` 기록 |
| EvidenceRegistry | 컨트랙트 | 결제 판단 증거의 해시를 한 번만 기록, 나중에 원본과 대조 |
| HSP | Sepolia | 스테이블코인 정산. QA 서버 연결 확인, 실결제는 `hsp:pay` 스크립트 |

## 폴더

| 경로 | 내용 |
|---|---|
| `packages/core` | 공통 타입. 화면 데이터 모양은 `src/security.ts` (프론트 `securityApi.ts`와 필드가 같고 체인 정보가 더 있음) |
| `chains/hashkey/contracts` | `AgentVault.sol`, `EvidenceRegistry.sol`, `TestUSDC.sol` |
| `chains/hashkey/vault` | viem 클라이언트, 로컬 테스트 체인, 배포·키 스크립트 ([README](chains/hashkey/README.md)) |
| `chains/hashkey/hsp-adapter` | HSP Agentic Payment MCP 클라이언트 |
| `apps/api` | 구매·공급 Agent, 데모 엔진, HTTP API ([README](apps/api/README.md)) |

## 실행

키나 지갑 없이 로컬 체인에서 돈다.

```bash
pnpm install
pnpm test
pnpm --filter @offchase/api start   # 로컬 체인에 금고를 배포하고 API 시작, http://localhost:8790
pnpm --filter @offchase/api demo    # 다른 터미널에서 처음부터 끝까지 실행
```

## 데모 흐름

단계 번호(0~9)는 프론트 목과 같다.

1. 외부 Agent 연동, 권한 G1 부여, 외부 계약 v1, 결제 요청 PAY-001
2. 키 탈취 정황 발생: 탈취한 G1 키로 금고를 직접 호출한다. 금고가 0원 처리하고 동결해서 사고가 생긴다.
3. 관리자가 MetaMask로 G1 폐기 (폐기 반영 실패도 재현할 수 있다)
4. 탈취 키로 PAY-001을 다시 실행하면 금고가 거부한다. HSP는 호출되지 않고 지급액은 0이다.
5. 지급 여부 확인 후 새 Agent에 G2를 주고 PAY-002를 HSP로 정산한다. 같은 결제를 다시 요청하면 금고가 거절한다.

## 테스트넷 배포

HashKey Chain Testnet (체인 ID 133)

| | 주소 |
|---|---|
| AgentVault (커피의 신) | [`0x9970a2d1320e5758135ef6904a59ac8017e25d9f`](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) |
| TestUSDC | `0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d` |
| EvidenceRegistry | [`0x1168791188fa45e70e8228455e400784ee67dea1`](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) |
| 검증 서비스 키 (증거 등록, 금고 가디언) | `0x350ebE1BD651cb00aB32766d0D7Df0f9D6172907` |
| 관리자 (MetaMask) | `0x20F07Bef0126045643Ee1FF9a4b810450C17B971` |
| 구매 Agent G1 (탈취 시연용) | `0x95cd1Fea1fCc834c5C0a01F8418F1EF5eAfE423c` |
| 구매 Agent G2 (교체용) | `0x88Ff2202742Fd214B65E71fcFeca77104EbDfda4` |
| 공급 Agent | `0x1410e3FF2C328baFE3c7fb5aCAd5c92E0B9bb578` |

RPC `https://testnet.hsk.xyz`, 탐색기 `https://testnet-explorer.hskchain.net`, 배포 기록은 `chains/hashkey/deployments/`에 있다. 컨트랙트 소스는 탐색기에서 검증돼 있다. 함수·증거 저장소 사용법은 [chains/hashkey/README.md](chains/hashkey/README.md).

## live 모드

- 키는 맥 키체인에 `HASHKEY_*` 이름으로 저장한다 (`pnpm --filter @offchase/hashkey-vault run keys:new`). 키체인을 못 쓰는 PC는 루트 `.env`에 넣는다 (커밋 안 됨). 저장소와 채팅에는 넣지 않는다.
- 관리자 서명은 브라우저 MetaMask로 한다. 서버에 관리자 서명이 필요하면 `WALLET_REQUIRED` 오류와 함께 보낼 금고 함수와 인자를 돌려준다.
- 설정은 루트의 [`.env.example`](.env.example)을 `.env`로 복사해 비밀 값만 채운다. 서버가 켜질 때 자동으로 읽고, 셸 환경변수(키체인에서 꺼낸 값)가 있으면 그쪽이 우선한다.

## 막는 범위

- 금고는 송금 시점에 권한을 확인한다. 탈취 키로 Agent 프로그램을 거치지 않고 금고를 직접 호출해도 권한 밖으로는 못 보낸다.
- HSP(Sepolia) 결제는 Agent 키가 직접 서명한다. 그래서 Agent 키의 Sepolia 잔액은 결제 한 건 금액만 둔다. 키가 털려도 잃는 건 그 한 건이다. 금고는 HSP 결제도 같은 규칙으로 승인하고 기록한다.
- HSP QA 서버의 체인·토큰 조회는 실제로 확인했다. 데모 엔진은 기본이 HSP 목이고, `HSP_MODE=mcp`로 바꾸면 실제 서버를 쓴다.
