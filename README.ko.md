# HasKey?

**막고 끝나지 않습니다. 속은 Agent를 동결하고, 무슨 일이 있었는지 체인에 증거로 남기고, 키를 바꿔 거래를 이어갑니다.**

[데모 영상]([DEMO_VIDEO_URL]) · [데모 사이트](https://haskey-xi.vercel.app) · [직접 확인하기](#직접-확인하기) · [English](README.md)

Track 2 · Agent Payments & A2A Settlement · HashKey Chain Horizon, Seoul

| | |
|---|---|
| 메인넷 | AgentVault·EvidenceRegistry HashKey Chain(체인 ID 177) 배포 |
| 테스트넷 | 컨트랙트 소스 검증, 사고 처리 7개 트랜잭션 기록 |
| HSP | 실결제 3건, 모두 `payment-safe`, 가맹점 `HasKey` |
| 데모 사이트 | https://haskey-xi.vercel.app (API는 HashKey Chain 테스트넷) |
| 데모데이 | 12월 5일 서울 현장 발표 |

---

## 왜 만들었나

AI Agent에게 거래처 대금을 맡기면, 사고는 키를 도둑맞을 때가 아니라 Agent가 속을 때 납니다. 청구서 PDF에 "수취 계좌가 바뀌었다"는 문구 하나만 숨어 있어도 Agent는 엉뚱한 지갑으로 돈을 보내려 합니다.

그 결제를 막아도 일은 남습니다. 회사는 돈이 나갔는지, Agent가 왜 그랬는지 확인해야 하고, 믿을 수 없게 된 Agent를 멈춘 채로 거래를 이어가야 합니다. HasKey?는 이 과정을 체인 위에서 한 흐름으로 끝냅니다.

| 단계 | 일어나는 일 | 어디서 |
|---|---|---|
| 1. 동결 | 금고가 0원을 보내고 같은 트랜잭션에서 Agent를 동결 | AgentVault |
| 2. 증거 | 청구서 해시, 서명된 계약, 정책, Agent 요청, 판단 결과를 묶은 해시를 등록. 누구든 나중에 원본과 대조 가능 | EvidenceRegistry |
| 3. 키 교체 | 관리자가 MetaMask 서명 한 번으로 이전 키 폐기, 새 키 발급 | AgentVault |
| 4. 재개 | 같은 결제 ID로 계약된 공급사에 HSP 결제, HSP 결제 ID를 금고에 기록 | HSP + AgentVault |

## 데모 시나리오

구매기업 **커피의 신**이 공급기업 **원두종결**에서 콜롬비아 생두 100kg을 1,000 USDC에 삽니다. 계약서의 수취 주소는 Wallet A인데, 공급사 청구서 PDF에는 Wallet B로 보내라는 문구가 숨어 있습니다.

데모 Agent는 PDF의 정해진 필드를 읽는 시뮬레이션입니다. LLM이 실제로 속는 장면이 아니라, 잘못된 요청이 나온 뒤의 방어와 복구를 보여 줍니다.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as 구매사 관리자 (MetaMask)
    participant Agent as 구매 Agent (G1 → G2)
    participant Verifier as 결제 판단
    participant Vault as AgentVault (HashKey Chain)
    participant Registry as EvidenceRegistry (HashKey Chain)
    participant HSP as HSP (Sepolia USDC)

    Admin->>Vault: G1에 권한 부여 (거래처·한도·만료)
    Agent->>Verifier: 청구서 PDF "Wallet B로 보내라"
    Verifier-->>Agent: 거부 (계약에 없는 수취인)
    Agent->>Vault: Wallet B로 결제 (키로 직접 호출)
    Vault-->>Vault: 0원, G1 동결, Blocked 이벤트
    Verifier->>Registry: 판단 증거 해시 등록
    Admin->>Vault: tx 한 번: G1 폐기, G2 발급
    Agent->>Vault: authorizeExternal (같은 결제 ID → Wallet A)
    Agent->>HSP: 주문, 준비, 제출, 확정
    HSP-->>Agent: payment-safe
    Agent->>Vault: confirmHsp (결제 ID, HSP tx)
```

## 직접 확인하기

### 메인넷 (HashKey Chain, 체인 ID 177)

| 컨트랙트 | 주소 | 배포 tx |
|---|---|---|
| AgentVault (금고 토큰: USDC.e) | [0x85906cacf1d073fde8d3067d1deb53ada69cc23e](https://hsk.blockscout.com/address/0x85906cacf1d073fde8d3067d1deb53ada69cc23e) | [0xd811…daca](https://hsk.blockscout.com/tx/0xd8116e248469dd274d25e48e68b0ee62fc6f074e5f38d5fa6424e5320a03daca) |
| EvidenceRegistry | [0xc17bacff53de4668700757761b40d77f78cbe7e3](https://hsk.blockscout.com/address/0xc17bacff53de4668700757761b40d77f78cbe7e3) | [0x7e78…2e79](https://hsk.blockscout.com/tx/0x7e78f338be66b3bf5b21705cffa461ce3b8a0877af502aa566d73ad8a6e62e79) |

### 사고 처리 7개 트랜잭션 (테스트넷, DEMO-1203-PAY-001)

| # | 단계 | 체인 | Tx |
|---|---|---|---|
| 1 | 관리자가 Agent 키 G1에 권한 부여 | HashKey Testnet | [0xef95…9279](https://testnet-explorer.hskchain.net/tx/0xef956ed1b569a85800c246091a15c54d3e8356ff14fa9359d61b941cc75b9279) |
| 2 | Wallet B 결제 거부, 0원 이동, G1 동결 | HashKey Testnet | [0xe530…0ab6](https://testnet-explorer.hskchain.net/tx/0xe530a8c2c50b2ab272cc603d9768695b7853c5d711873df5e88caa36ffde0ab6) |
| 3 | 판단 증거 해시 등록 | HashKey Testnet | [0x5e05…d8fa](https://testnet-explorer.hskchain.net/tx/0x5e056a05e6aa960610e86559188e91b61d8a38d794ed76b54526c1d79da9d8fa) |
| 4 | 관리자 서명 한 번: G1 폐기, G2 발급 | HashKey Testnet | [0x7285…bd4a](https://testnet-explorer.hskchain.net/tx/0x72857de42f846117ea03ea5bae46048b3b30de400924e218bd24fb8dddacbd4a) |
| 5 | 금고가 같은 결제 ID를 Wallet A로 승인 | HashKey Testnet | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) |
| 6 | HSP 정산, `payment-safe` | Sepolia | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) |
| 7 | HSP 결제 ID 금고 기록 | HashKey Testnet | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |

### HSP 실결제 (가맹점 `HasKey`, 귀속 확인)

| 결제 ID | 금고 승인 | HSP tx (Sepolia) | 금고 기록 |
|---|---|---|---|
| DEMO-1203-PAY-001 | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |
| PAY-HSP-002 | [0xa6cb…d060](https://testnet-explorer.hskchain.net/tx/0xa6cbbbb451da3508c393087b05f0b0fcda25a40d01ec11ff1b02180af4dbd060) | [0x4cad…ece9](https://sepolia.etherscan.io/tx/0x4cad576e1e5cea638a1833adf9df4b1144b2e1b9d6562cf4a6a465ca2ac2ece9) | [0x010b…ad1c](https://testnet-explorer.hskchain.net/tx/0x010bf2eec13a573f721655b03f6d69d9fa474063007a63b9934d41e688ad9a1c) |
| PAY-HSP-001 (금고 연결 전, HSP만) | - | [0x47b1…cb45](https://sepolia.etherscan.io/tx/0x47b174c54c33d1c739d2eec8197d36c4f777cdbe348f455613e528d6a051cb45) | - |

테스트넷 결제는 1,000 USDC 대신 1 USDC로 했습니다. 기록: [`chains/hashkey/deployments/`](chains/hashkey/deployments/)

### 테스트넷 컨트랙트 (체인 ID 133, 소스 검증)

| 컨트랙트 | 주소 |
|---|---|
| AgentVault | [0x9970a2d1320e5758135ef6904a59ac8017e25d9f](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) |
| EvidenceRegistry | [0x1168791188fa45e70e8228455e400784ee67dea1](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) |
| TestUSDC (데모 금고 토큰) | [0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) |

## 구조

```mermaid
flowchart LR
    subgraph Browser["브라우저"]
        Admin["구매사 관리자<br/>MetaMask"]
        Web["웹 앱<br/>Vercel"]
    end
    subgraph Server["API 서버"]
        Buyer["구매 Agent<br/>G1 / G2 키"]
        Supplier["공급 Agent"]
        Check["결제 판단<br/>계약 · 정책 · 청구서"]
        Store[("증거 원본<br/>오프체인")]
    end
    subgraph HashKey["HashKey Chain"]
        Vault["AgentVault<br/>권한 · 한도 · 동결"]
        Registry["EvidenceRegistry<br/>한 번만 쓰는 해시"]
    end
    subgraph Sepolia["Sepolia"]
        HSP["HSP<br/>Agentic Payment MCP"]
    end

    Web -- "/api (프록시)" --> Buyer
    Admin -- "부여 · 폐기 · 해제" --> Vault
    Supplier -- "서명된 계약 · 청구서 · HSP 주문" --> Buyer
    Buyer --> Check
    Check -- "판단 해시" --> Registry
    Check --> Store
    Buyer -- "check · pay · authorizeExternal · confirmHsp" --> Vault
    Check -- "가디언 동결" --> Vault
    Buyer -- "USDC 결제 서명" --> HSP
```

| 구성 | 하는 일 |
|---|---|
| 결제 판단 (오프체인) | PDF 해시, 계약 양측 서명, 정책, Agent의 서명된 요청을 확인하고 수취인·금액·토큰·체인·한도·중복을 비교합니다. 자료가 없거나 권한 조회에 실패하면 승인하지 않습니다. HSP 서명 직전에 결제 내용을 한 번 더 확인합니다. |
| AgentVault | 회사 자금을 보관하고 결제마다 권한을 확인합니다: 허용 거래처, 건당·일·총 한도, 만료. Agent 키의 범위 밖 요청은 0원 처리하고 같은 tx에서 동결합니다. 결제 ID는 한 번만 쓰이고, 교체 뒤 이전 키는 거부됩니다. |
| EvidenceRegistry | 결제 ID와 연결된 증거 해시를 한 번만 기록합니다. 원본은 오프체인에 둡니다. |
| 독립 검증기 | 증거 묶음, 따로 신뢰한 키·체인 설정, 원본 PDF를 받아 `VERIFIED`, `TAMPERED`, `INVALID`, `UNANCHORED`, `UNVERIFIABLE` 중 하나를 돌려줍니다. |
| HSP | Agentic Payment MCP: `create_order`, `prepare_payment`, `submit_payment`, `finalize_payment`, `query_payment` |

### 키별 역할

| 역할 | 키 | 할 수 있는 일 |
|---|---|---|
| 구매사 관리자 | MetaMask (서버에 두지 않음) | 거래처 허용, 권한 부여·교체, 동결 해제, 폐기 |
| 구매 Agent G1 / G2 | 서버 키 | 권한 범위 안 결제만 |
| 공급 Agent | 서버 키 | 계약·청구서 서명, HSP 주문 |
| 검증 서비스 | 서버 키 | 금고 가디언(동결만), 증거 등록, 판단 서명 |

### 저장소

| 경로 | 내용 | 문서 |
|---|---|---|
| `chains/hashkey/contracts` | `AgentVault.sol`, `EvidenceRegistry.sol`, `TestUSDC.sol` | [chains/hashkey](chains/hashkey/README.md) |
| `chains/hashkey/vault` | viem 클라이언트, 로컬 테스트 체인, 배포·키 스크립트 | [chains/hashkey](chains/hashkey/README.md) |
| `chains/hashkey/hsp-adapter` | HSP Agentic Payment MCP 클라이언트 | [BACKEND.md](BACKEND.md) |
| `apps/api` | Agent, 데모 엔진, HTTP API, 증거 검증기 | [apps/api](apps/api/README.md) · [OFFCHAIN.md](OFFCHAIN.md) |
| `apps/web` | 회사 워크스페이스, 운영자 화면 | [apps/web](apps/web/INTEGRATION.md) |
| `packages/core` | 공통 타입 | |

## 실행

```bash
git clone https://github.com/ik-s/HasKey-.git
cd HasKey-
pnpm install --frozen-lockfile
pnpm --filter @offchase/api start        # API :8790
cd apps/web && npm ci && npm run dev     # 다른 터미널, http://localhost:5173
```

`.env`가 없으면 로컬 체인과 Mock HSP로 돌아서 키도 자금도 필요 없습니다. `/`는 회사 워크스페이스, `/operator`는 데모 진행 화면이고, `pnpm --filter @offchase/api demo`로 사고 전체를 다시 돌릴 수 있습니다. 테스트는 `pnpm test`, `pnpm typecheck`.

실제 체인과 HSP에 붙이려면 [`.env.example`](.env.example)로 루트 `.env`를 만듭니다.

| 변수 | 값 |
|---|---|
| `MODE` | `live` (실제 컨트랙트) |
| `HSP_MODE` | `mcp` (실제 HSP 서버) |
| `TRADE_UNIT_PRICE` | kg당 USDC 단가, 테스트 결제는 낮게 |

여기에 RPC, 컨트랙트 주소, 키를 넣습니다. 자세한 건 [BACKEND.md](BACKEND.md). 키는 커밋하지 않습니다.

## 현재 한계

금고는 HashKey Chain에 자금을 두고, HSP는 주최 측 안내에 따라 Sepolia USDC로 정산합니다. 금고는 HSP 결제도 같은 규칙으로 승인하고 기록하지만 Sepolia의 Agent 지갑을 직접 막지는 못합니다. 그래서 Agent의 Sepolia 잔액은 결제 한 건만큼만 두고, 모든 HSP 결제를 금고 승인·기록과 짝지어 짝 없는 결제가 바로 드러나게 했습니다.

## 다음 단계

- 금고를 결제 주체로 두거나, 금고 승인이 있어야만 HSP 결제에 서명하는 공동 서명자를 붙여 금고를 거치지 않는 결제를 없앱니다.
- 공급사 확인과 시간 잠금을 거쳐야 바뀌는 수취 주소.
- 외부 Agent용 인증 API, 회사별 권한, 외부 감사.

## 팀 TMI

[@ik-s](https://github.com/ik-s) (PM, 오프체인·프론트 개발) · [@0xyuanyx](https://github.com/0xyuanyx) (아이디어, 온체인·백엔드 개발)
