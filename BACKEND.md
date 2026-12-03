# 백엔드

구매사 자금은 HashKey Chain의 AgentVault에 둔다. 구매 Agent 키에는 허용 거래처, 건당·일·총 한도, 만료가 붙은 권한만 주고, 금고가 결제할 때마다 이 권한을 확인한다. 범위 밖 요청은 0원으로 처리되고, 같은 트랜잭션에서 권한이 동결되며 `Blocked` 이벤트가 남는다. 대금 정산은 HSP(Sepolia USDC)로 한다.

정상 Agent는 보내기 전에 금고 `check`를 먼저 호출한다. 그래서 범위 밖 요청이 금고에 바로 들어오면 키가 탈취됐거나 Agent가 속은 것으로 보고 동결한다.

## 구성

```mermaid
flowchart TB
    Web["apps/web (Vercel)"] -- "/api 프록시" --> API
    subgraph API["apps/api (Render)"]
        Engine["TradeEngine"]
        BuyerA["구매 Agent G1·G2"]
        SupplierA["공급 Agent"]
        Guard["결제 판단·증거"]
    end
    Engine --> BuyerA & SupplierA & Guard
    BuyerA -- "check · authorizeExternal · confirmHsp" --> Vault["AgentVault<br/>HashKey Chain"]
    Guard -- "freeze (guardian)" --> Vault
    Guard -- "register" --> Reg["EvidenceRegistry<br/>HashKey Chain"]
    BuyerA -- "EIP-3009 USDC 서명" --> HSP["HSP MCP<br/>Sepolia"]
    SupplierA -- "create_order · query_payment" --> HSP
    Admin["관리자 MetaMask"] -- "grant · revoke · unfreeze" --> Vault
```

## 역할과 키

| 주체 | 키 | 온체인 권한 | 하는 일 |
|---|---|---|---|
| 구매사 관리자 | MetaMask (`0x20F0…B971`) | 금고·증거 저장소 owner | 허용 거래처 등록, Agent 권한 부여(G1, G2), 동결 해제, 폐기 |
| 구매 Agent G1 | 서버 키 (`0x95cd…423c`) | 권한 범위 안 결제 | 탈취 시연용 |
| 구매 Agent G2 | 서버 키 (`0x88Ff…Dfda4`) | 권한 범위 안 결제 | 교체 뒤 결제, HSP 서명 |
| 공급 Agent | 서버 키 (`0x1410…b578`) | 없음 (수취 주소) | 계약 서명, HSP 주문, 청구서 서명, 정산 확인 |
| 검증 서비스 | 서버 키 (`0x350e…2907`) | 금고 guardian, 증거 등록 키 | 동결, 증거 해시 등록, 정책·판단 서명 |

서버에는 관리자 키를 두지 않는다. 관리자 서명이 필요한 요청은 `WALLET_REQUIRED` 오류와 함께 보낼 금고 함수와 인자를 돌려주고, 브라우저 MetaMask가 서명한다.

## 폴더

| 경로 | 내용 |
|---|---|
| `packages/core` | 공통 타입. 화면 데이터 모양은 `src/security.ts` |
| `chains/hashkey/contracts` | `AgentVault.sol`, `EvidenceRegistry.sol`, `TestUSDC.sol` |
| `chains/hashkey/vault` | viem 클라이언트, 로컬 테스트 체인, 배포·키 스크립트 ([README](chains/hashkey/README.md)) |
| `chains/hashkey/hsp-adapter` | HSP Agentic Payment MCP 클라이언트 |
| `apps/api` | 구매·공급 Agent, 데모 엔진, HTTP API ([README](apps/api/README.md)) |

## 실행

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm --filter @offchase/api start   # 로컬 체인에 금고를 배포하고 API 시작, http://localhost:8790
pnpm --filter @offchase/api demo    # 다른 터미널에서 처음부터 끝까지
```

`.env`가 없으면 mock으로 켜진다. 키도 지갑도 필요 없다.

## 환경변수

루트 [`.env.example`](.env.example)을 `.env`로 복사해 쓴다. 서버는 루트 `.env`만 읽고, 이미 설정된 환경변수(키체인에서 꺼낸 값, 호스팅 시크릿)가 우선한다. 키체인 이름은 `HASHKEY_` 접두어를 붙여도 된다 (`HASHKEY_BUYER_AGENT_KEY` → `BUYER_AGENT_KEY`).

| 구분 | 변수 | 값 |
|---|---|---|
| 실행 | `MODE` | `mock`(기본) · `live` |
| | `HSP_MODE` | `mock`(기본) · `mcp` |
| | `HOST` · `PORT` | 기본 `127.0.0.1` · `8790`. 호스팅에서는 `HOST=0.0.0.0` |
| | `CORS_ORIGIN` | 프론트 주소 (예: `https://haskey-xi.vercel.app`) |
| HashKey Chain | `HSK_RPC_URL` · `HSK_CHAIN_ID` | `https://testnet.hsk.xyz` · `133` |
| | `VAULT_ADDRESS` · `VAULT_FROM_BLOCK` | 금고 주소 · 배포 블록 |
| | `EVIDENCE_REGISTRY_ADDRESS` · `EVIDENCE_REGISTRY_FROM_BLOCK` | 증거 저장소 주소 · 배포 블록 |
| | `SUPPLIER_PAYEE` · `ATTACKER_ADDRESS` | Wallet A · Wallet B |
| | `EXPLORER_URL` · `NETWORK_LABEL` | 탐색기 · 화면 표시 이름 |
| 비밀 키 | `BUYER_AGENT_KEY` · `BUYER_AGENT_KEY_2` | 구매 Agent G1 · G2 |
| | `SUPPLIER_AGENT_KEY` | 공급 Agent |
| | `GUARDIAN_PRIVATE_KEY` | 금고 `guardian()`으로 등록된 키 (동결) |
| | `EVIDENCE_REGISTRAR_KEY` | 증거 저장소 `isRegistrar`가 true인 키 |
| | `POLICY_APPROVER_KEY` · `EVIDENCE_WRITER_KEY` | 정책·판단 서명 (오프체인, 온체인 권한 불필요) |
| HSP | `HSP_MCP_URL` · `HSP_MERCHANT_NAME` | `https://mcp-qa.hashkeymerchant.com/` · `HasKey` |
| | `HSP_CHAIN_ID` · `HSP_TOKEN_ADDRESS` | `11155111` · Sepolia USDC `0x1c7D…7238` |
| | `HSP_READ_RPC` | 정산 확인용 Sepolia 읽기 RPC |
| 거래 | `TRADE_UNIT_PRICE` · `TRADE_QTY` | kg당 USDC, 수량. 테스트 결제는 낮게 (예: `0.1`) |
| | `LIMIT_PER_PAYMENT` · `LIMIT_DAILY` · `LIMIT_TOTAL` | 권한 한도 |

현재 테스트넷에서는 검증 서비스 키(`0x350e…2907`) 하나가 guardian과 registrar 권한을 모두 갖고 있어서, 비밀 키 네 칸(`GUARDIAN_PRIVATE_KEY`, `EVIDENCE_REGISTRAR_KEY`, `POLICY_APPROVER_KEY`, `EVIDENCE_WRITER_KEY`)에 같은 키를 넣는다. 정책 승인을 분리하려면 새 키를 만들어 `POLICY_APPROVER_KEY`만 바꾸면 된다.

## 배포

| | 어디 | 설정 |
|---|---|---|
| 프론트 | Vercel (`apps/web`) | `vercel.json`이 `/api/*`를 백엔드로 프록시 |
| API | Render (Node, Singapore) | 빌드 `npx pnpm@10 install --frozen-lockfile`, 시작 `cd apps/api && npx tsx src/main.ts`, 헬스체크 `/health` |

- 로그인 쿠키가 `SameSite=Strict`라서 프론트는 다른 도메인의 API를 직접 부르지 않고, 같은 출처의 `/api`를 프록시로 넘긴다. 백엔드 `CORS_ORIGIN`에는 프론트 주소를 넣는다.
- 키는 호스팅의 환경변수(시크릿)에만 넣는다. 저장소와 채팅에는 넣지 않는다.
- 데모 진행 상태는 프로세스 메모리에 있다. 서버가 재시작되면 처음 상태로 돌아가고, 결제 참조는 재시작마다 새 접두어를 붙인다.
- HSP QA 서버는 일부 클라우드 IP를 Cloudflare에서 막는다. 막히면 `HSP_MODE=mcp` 기동이 실패하므로, 허용을 받기 전까지는 `HSP_MODE=mock`으로 띄운다. 금고·동결·증거 트랜잭션은 그대로 실제 체인에 남는다.

## 배포 주소

| 네트워크 | AgentVault | EvidenceRegistry |
|---|---|---|
| HashKey Chain 메인넷 (177) | [`0x8590…c23e`](https://hsk.blockscout.com/address/0x85906cacf1d073fde8d3067d1deb53ada69cc23e) | [`0xc17b…e7e3`](https://hsk.blockscout.com/address/0xc17bacff53de4668700757761b40d77f78cbe7e3) |
| HashKey Chain 테스트넷 (133) | [`0x9970…5d9f`](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) | [`0x1168…dea1`](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) |

전체 주소와 함수는 [chains/hashkey/README.md](chains/hashkey/README.md), 배포·결제 기록은 [`chains/hashkey/deployments/`](chains/hashkey/deployments/).

## 막는 범위

| 상황 | 결과 |
|---|---|
| 속은 Agent가 허용 안 된 주소로 결제 요청 | 금고가 0원 처리, 같은 tx에서 동결, `Blocked` 기록 |
| 탈취 키로 Agent 프로그램을 거치지 않고 금고 직접 호출 | 위와 같음. 금고가 송금 시점에 권한을 확인 |
| 폐기된 키로 재시도 | 금고 거부, HSP 호출 없음 |
| 같은 결제 ID 재요청 | 금고가 "이미 처리된 결제"로 거절 |
| HSP 결제 (Sepolia) | 금고가 같은 규칙으로 승인·기록. 다만 Sepolia 지갑을 직접 막지는 못해서, Agent 키의 Sepolia 잔액은 결제 한 건만 둔다 |
