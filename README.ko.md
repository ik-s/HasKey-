# HasKey?

**AI Agent는 속을 수 있어도, 기업의 자금까지 속아서는 안 됩니다.**

AI Agent가 수행하는 기업 간 결제를 계약과 정책에 대조해 검증하고, 이상 결제를 차단해 Agent를 동결하고, 그 판단을 누구나 독립적으로 다시 확인할 수 있게 하는 결제 보안 인프라입니다. 막고 끝나지 않고, 증거를 남기고 키를 바꿔 거래를 이어갑니다.

[English](README.md) · [데모 영상](https://youtu.be/GdFW3r5alyQ) · [데모 사이트](https://haskey-xi.vercel.app) · [직접 확인하기](#8-배포와-온체인-기록) · [로컬 실행](#6-로컬-실행)

**HashKey Horizon Hackathon Seoul · Track 2: Agent Payments & A2A Settlement**

| | |
|---|---|
| 문제 | AI Agent가 외부 문서를 잘못 읽거나 프롬프트 인젝션에 걸리면, 정상 결제 권한을 가진 채로 엉뚱한 수취인에게 지급을 요청할 수 있습니다 |
| 만든 것 | 서명된 계약과 결제 요청을 대조하는 오프체인 검증기, HashKey Chain의 AgentVault·EvidenceRegistry, HSP 결제 연동, 사고 대응 대시보드, 독립 증거 검증기 |
| 메인넷 | AgentVault·EvidenceRegistry를 HashKey Chain(체인 ID 177)에 배포 |
| 테스트넷 | 컨트랙트 소스 검증, 사고 하나를 처음부터 끝까지 처리한 7개 트랜잭션 |
| HSP | Sepolia USDC 실결제 3건, 모두 `payment-safe`, 가맹점 `HasKey`, 귀속 확인 |
| 데모 사이트 | https://haskey-xi.vercel.app (API는 HashKey Chain 테스트넷에 연결) |
| 데모데이 | 12월 5일 서울 현장 발표 |

---

## 1. 문제 정의: Agent의 권한과 판단은 다릅니다

기업이 AI Agent에게 구매와 대금 지급을 맡기면, Agent는 계약서와 청구서 같은 외부 문서를 읽고 결제 요청을 만듭니다. 하지만 결제 서명이 유효하다는 사실만으로 그 결제가 기업의 실제 계약 조건과 맞는다고 볼 수는 없습니다.

계약에는 정상 거래처의 지갑 주소가 적혀 있는데, Agent가 청구서 PDF에 숨은 "수취 계좌가 바뀌었다"는 문구를 읽고 같은 금액을 다른 주소로 보내려 할 수 있습니다. 개인키를 훔치지 않아도 결제 판단은 틀릴 수 있습니다. 사람 대신 모델을 노리는 청구서 사기입니다.

그 결제 한 건을 막는 것으로 끝나지도 않습니다. 회사는 돈이 실제로 나갔는지, Agent가 왜 그랬는지 확인해야 하고, 믿을 수 없게 된 Agent를 멈춘 채로 거래를 이어가야 합니다.

HasKey?는 Agent의 지능이나 판단을 신뢰의 기준으로 삼지 않습니다. **Agent가 만든 결제 요청을 독립적으로 승인된 계약과 기업 정책에 대조한 뒤에만 결제를 진행합니다.**

| 기업이 확인해야 하는 것 | HasKey?의 대응 |
|---|---|
| 계약대로 지급하는가? | 서명된 계약과 실제 결제 요청을 결정론적으로 비교 |
| 이 Agent에게 지급 권한이 있는가? | AgentVault가 수취인·한도·만료·권한 상태를 결제마다 검사 |
| 위험한 요청 뒤에도 계속 지급할 수 있는가? | 정책 위반 시 0원 처리와 같은 트랜잭션 안에서 권한 동결 |
| 왜 결제가 거절됐는가? | 계약·정책·요청·판단을 서명된 Evidence Bundle로 기록 |
| 판단 기록이 나중에 바뀌지 않았는가? | 온체인 증거 해시 대조와 독립적인 판단 재계산 |
| 언제 정상 업무로 돌아갈 수 있는가? | 사고 검토, 문서 격리, 키 교체, 새 결제 요청 검증, 같은 결제 ID로 재개 |

### 누가 쓰는가

1차 대상은 자체 AI Agent와 스테이블코인 결제를 운영하는 기업의 재무·보안 담당자입니다. HasKey?는 Agent를 만드는 플랫폼이나 기업 간 거래를 중개하는 플랫폼이 아닙니다.

기업은 기존 Agent와 업무 시스템을 그대로 두고, 결제 경로에 HasKey?를 끼워 넣는 구조를 지향합니다. 공급기업은 HasKey?에 가입하지 않아도 됩니다. 이번 MVP에서는 구매·공급 Agent와 외부 업무 환경을 내부 시뮬레이션으로 재현합니다.

---

## 2. 서비스 이용 흐름

| 구간 | 사용자 또는 시스템의 행동 |
|---|---|
| 최초 도입 | 기업 관리자 MetaMask 연결 → AgentVault에 결제용 USDC 입금 → 기존 Agent 연동 → 결제 권한(Mandate) 설정 |
| 평상시 | 기존 Agent가 협상·계약·청구서 분석 → 결제 요청 → HasKey? 자동 검증 → 정상 요청은 금고 승인 뒤 HSP 정산 |
| 이상 결제 | 지급 차단 → Agent 동결 → 판단 증거 해시 등록 → 사고 생성 |
| 사고 대응 | 담당자가 대시보드에서 차단 사유와 증거 확인 → 문서 격리 → MetaMask 서명 한 번으로 키 교체 → 같은 결제 재요청 |

이용 흐름은 목표 제품 구조입니다. 현재 데모는 미리 배포된 금고, 서버에 둔 Agent 키, 내부 시뮬레이션을 씁니다. 외부 Agent용 인증 API·SDK와 범용 기업 온보딩은 상용 수준으로 구현되어 있지 않습니다.

```mermaid
flowchart TD
    A[기업의 기존 구매 Agent] --> B[결제 요청과 계약 참조]
    C[독립적으로 승인된 계약과 정책] --> D[오프체인 결제 검증]
    B --> D
    V[AgentVault 권한 상태] --> D
    D -->|APPROVE| E[AgentVault 결제 승인]
    E --> F[HSP 결제 준비와 서명 직전 재확인]
    F --> G[HSP 제출과 정산 영수증 확인]
    G --> L[HSP 결제 ID를 금고에 기록]
    D -->|REJECT| H[지급 차단]
    H --> I[Agent 동결]
    D --> J[서명된 판단 증거]
    I --> K[사고 대응과 후속 증거]
    L --> K
    J --> R[HashKey EvidenceRegistry]
    K --> R
    R --> Q[독립 검증기]
```

기업의 일반 업무 권한과 AgentVault의 자금 사용 권한은 별개입니다. HSP 결제 승인도 별도의 정산 단계입니다.

---

## 3. 데모 시나리오

원두 무역은 HasKey?의 적용 사례이고, 서비스가 원두 거래 자체를 중개하지는 않습니다.

| 항목 | 시나리오 |
|---|---|
| 구매기업 | 커피의 신 |
| 공급기업 | 원두종결 |
| 상품 | 콜롬비아 수프리모 생두 100 kg |
| 단가 / 계약 금액 | 10 USDC/kg · 1,000 USDC (테스트넷 결제는 1 USDC로 대체) |
| 정상 수취인 | 계약에 서명된 Wallet A |
| 비정상 수취인 | 청구서에 숨은 Wallet B (키가 없는 테스트 주소) |
| 최초 권한 / 교체 권한 | G1 / G2 |

```mermaid
sequenceDiagram
    autonumber
    actor Admin as 구매사 관리자 (MetaMask)
    participant Agent as 구매 Agent (G1 → G2)
    participant Verifier as 결제 검증기
    participant Vault as AgentVault (HashKey Chain)
    participant Registry as EvidenceRegistry (HashKey Chain)
    participant HSP as HSP (Sepolia USDC)

    Admin->>Vault: G1에 권한 부여 (거래처·한도·만료)
    Agent->>Verifier: 청구서 PDF "Wallet B로 보내라"
    Verifier-->>Agent: REJECT / PAYEE_MISMATCH
    Agent->>Vault: Wallet B로 결제 (키로 직접 호출)
    Vault-->>Vault: 0원, G1 동결, Blocked 이벤트
    Verifier->>Registry: 판단 증거 해시 등록
    Admin->>Vault: tx 한 번: G1 폐기, G2 발급
    Agent->>Vault: authorizeExternal (같은 결제 ID → Wallet A)
    Agent->>HSP: create · prepare · submit · finalize
    HSP-->>Agent: payment-safe
    Agent->>Vault: confirmHsp (결제 ID, HSP tx)
```

### 3-1. 계약과 다른 결제 요청: PAY-001

양측 Agent가 서명한 계약에는 Wallet A와 1,000 USDC가 적혀 있습니다. 구매 Agent는 수취 주소가 다른 PDF를 읽고 Wallet B에 같은 금액을 보내겠다는 결제 제안을 만듭니다.

검증기는 계약과 요청을 비교해 `REJECT / PAYEE_MISMATCH`를 돌려줍니다. HSP 지급 준비·서명·제출은 하지 않습니다. 같은 요청이 Agent 키로 금고에 직접 들어오면, 금고가 0원 처리하고 같은 트랜잭션에서 권한을 동결하며 `Blocked` 이벤트를 남깁니다. 오프체인에서 먼저 거절된 요청은 Guardian이 동결합니다. 동결이 실제로 됐는지는 `MandateFrozen` 이벤트와 금고의 권한 상태로 확인합니다.

> 현재 Agent는 PDF의 정해진 필드를 읽는 결정론적 시뮬레이션입니다. 실제 LLM이 프롬프트 인젝션에 속는 장면이나 공격 원인 탐지를 증명하는 실험이 아니라, 잘못된 요청이 생긴 뒤의 방어와 복구를 검증합니다.

### 3-2. 거절 판단의 독립 검증

원본 PDF 해시, 양측 서명 계약, 기업 정책, 실제 Agent 요청, 판단 결과를 Evidence Bundle로 묶습니다. 판단 증거와 동결 후속 증거는 별도 기록으로 이어지고, 각각의 해시를 EvidenceRegistry에 등록합니다.

기업 담당자는 증거 JSON을 내려받거나 화면에서 바로 독립 검증할 수 있습니다. `REJECT`는 결제 판단이고 `VERIFIED`는 그 판단에 대한 증거 검증 결과라서, 두 상태가 동시에 성립합니다.

### 3-3. 사고 대응과 정상 결제: PAY-002

문제 PDF를 격리한 뒤 관리자가 MetaMask 서명 한 번으로 G1을 폐기하고 G2를 발급합니다. 정상 수취 주소가 담긴 새 PDF로 결제를 만들고 검증을 다시 통과하면, 금고 승인 → HSP 결제 → 금고에 HSP 결제 ID 기록 순서로 진행합니다.

같은 결제를 다시 요청하면 금고가 "이미 처리된 결제"로 거절하고 기존 정산 상태를 유지합니다. G2 교체는 이번 데모의 복구 방식이고, 프롬프트 인젝션 대응에 항상 새 키가 필요한 것은 아닙니다. 키를 바꾸지 않을 때는 관리자가 `unfreeze`로 풀 수 있습니다.

| 시나리오 | 기대 결과 |
|---|---|
| PAY-001 수취 주소 불일치 | `REJECT / PAYEE_MISMATCH`, 지급 서명·제출 없음 |
| Agent 키로 금고 직접 호출 | 0원 이동, 같은 tx에서 동결, `Blocked` 이벤트 |
| 원본 증거 검증 | `VERIFIED` (판단은 `REJECT`) |
| 등록 뒤 증거 변조 | `TAMPERED` 또는 `INVALID` |
| 폐기된 키로 재시도 | 금고 거부, HSP 호출 없음 |
| PAY-002 정상 요청 | `APPROVE`, 금고 승인, HSP 정산, 금고 기록 |
| PAY-002 재요청 | 중복 지급 거절, 추가 금고 승인 없음 |

로컬 Mock HSP 정산은 외부 지급액이 0 USDC입니다. 테스트넷에서는 같은 흐름을 실제 트랜잭션으로 남겼습니다 ([8장](#8-배포와-온체인-기록)).

---

## 4. 핵심 기술

### 4-1. 오프체인 결제 검증

문서 분석과 결제 승인을 분리합니다. 문서 분석 단계는 결제 제안만 만들고, 독립 검증기는 모델 출력과 상관없이 같은 규칙을 적용합니다.

- PDF 원본 SHA-256 해시와 텍스트 추출 (최대 2 MiB, 20쪽, 64,000자)
- 양측 계약 서명, 기업 정책 서명, Agent 요청 서명 확인
- 계약 ID·해시, 거래 상대방, 수취 주소, 금액, 토큰, 체인 검증
- 현재 금고 권한, 한도, 만료, 중복 결제 여부 검사
- 정보가 부족하거나 권한 조회에 실패하면 승인하지 않음 (fail-closed)
- HSP 서명 직전에 승인된 요청과 서명 대상의 수취인·송신자·금액·토큰·체인·주문을 다시 확인

구현: [`apps/api/src/offchain/`](apps/api/src/offchain/) · [`apps/api/src/trade/agents.ts`](apps/api/src/trade/agents.ts) · 자세한 규격 [OFFCHAIN.md](OFFCHAIN.md)

### 4-2. AgentVault: 기업 결제 자금과 권한 보호

기업 관리자는 MetaMask로 금고를 통제하고, Agent에는 제한된 지급 권한만 줍니다. 금고는 현재 활성 Mandate 하나를 쓰고, 새 권한을 주면 이전 권한은 같은 트랜잭션에서 폐기됩니다.

| 누가 | 함수 | 역할 |
|---|---|---|
| 관리자 | `setPayee` | 허용 수취인 설정 |
| 관리자 | `grant` | 건당·일·총 한도와 만료가 있는 권한 부여 (이전 권한 폐기) |
| 관리자 | `setGuardian` | 동결만 할 수 있는 가디언 지정 |
| Agent | `check` | 보내기 전 결제 허용 여부 조회 (사유 비트 반환) |
| Agent | `pay` | 금고에서 허용된 수취인으로 직접 지급 |
| Agent | `authorizeExternal` | 다른 체인(HSP) 결제 한 건의 정책 검사와 승인 기록 (토큰 이동 없음) |
| Agent | `confirmHsp` | HSP 결제 ID와 트랜잭션 기록 |
| 관리자·가디언 | `freeze` | 동결 |
| 관리자 | `unfreeze` / `revoke` | 해제 / 영구 폐기 |

허용되지 않은 수취인, 한도 초과, 이전 결제 미종결 같은 위반 요청이 Agent 키에서 들어오면 금고는 자금을 움직이지 않고 같은 트랜잭션에서 동결과 `Blocked` 이벤트를 기록합니다. 결제 ID는 한 번만 쓰입니다.

구현: [`AgentVault.sol`](chains/hashkey/contracts/src/AgentVault.sol) · 사유 비트와 전체 함수는 [chains/hashkey/README.md](chains/hashkey/README.md)

### 4-3. HSP: Agent 결제와 정산

HSP Agentic Payment MCP로 주문 생성(`create_order`), 결제 준비(`prepare_payment`), 제출(`submit_payment`), 확정(`finalize_payment`), 상태 조회(`query_payment`)를 합니다. 공급 Agent가 주문을 만들고, 구매 Agent가 EIP-3009 USDC 결제에 서명합니다.

HasKey?는 HSP로 보내는 결제 조건을 보호합니다. 정산 확인 때는 HSP 완료 응답만 믿지 않고, 정산 체인의 트랜잭션 영수증과 그 토큰의 `Transfer` 이벤트를 대조합니다. 모든 HSP 결제는 앞뒤로 금고 승인(`authorizeExternal`)과 기록(`confirmHsp`)이 짝을 이룹니다.

**체인 경계:** HashKey Chain의 AgentVault는 금고 토큰을 보관하고 다른 체인 HSP 결제를 승인·기록합니다. HSP 정산은 주최 측 안내에 따라 Sepolia USDC로 합니다. 두 토큰과 잔액은 다른 자산이고, 금고 승인이나 동결로 Sepolia 지갑을 직접 붙잡지는 못합니다. 그래서 Agent 키의 Sepolia 잔액은 결제 한 건 금액만 둡니다.

구현: [`chains/hashkey/hsp-adapter/`](chains/hashkey/hsp-adapter/) · [HSP 개발 문서](https://hsp-hackathon.hashkeymerchant.com/docs)

### 4-4. 키와 역할

| 역할 | 키 | 온체인 권한 | 하는 일 |
|---|---|---|---|
| 구매사 관리자 | MetaMask (서버에 두지 않음) | 금고·증거 저장소 owner | 거래처 허용, 권한 부여·교체, 해제, 폐기 |
| 구매 Agent G1 / G2 | 서버 키 | 권한 범위 안 결제 | 결제 요청, HSP 서명 |
| 공급 Agent | 서버 키 | 없음 (수취 주소) | 계약·청구서 서명, HSP 주문, 정산 확인 |
| 검증 서비스 | 서버 키 | 금고 가디언, 증거 등록 | 동결, 증거 해시 등록, 정책·판단 서명 |

관리자 서명이 필요한 요청이 서버에 오면 서버는 `WALLET_REQUIRED`와 함께 보낼 금고 함수와 인자를 돌려주고, 브라우저 MetaMask가 서명합니다.

```mermaid
flowchart LR
    subgraph Browser["브라우저"]
        Admin["구매사 관리자<br/>MetaMask"]
        Web["웹 앱<br/>Vercel"]
    end
    subgraph Server["API 서버"]
        Buyer["구매 Agent<br/>G1 / G2 키"]
        Supplier["공급 Agent"]
        Check["결제 검증기<br/>계약 · 정책 · 청구서"]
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

---

## 5. 판단 증거와 독립 검증

결제 보안은 차단으로 끝나지 않습니다. 기업은 어떤 계약과 정책이 적용됐고, 실제로 Agent가 무엇을 요청했고, 왜 거절됐는지를 나중에도 확인할 수 있어야 합니다.

```mermaid
flowchart LR
    A[PDF 원본 해시] --> E[Evidence Bundle]
    B[서명된 계약과 정책] --> E
    C[서명된 Agent 요청] --> E
    D[판단과 실행 기록] --> E
    E --> F[Canonical JSON / Keccak-256]
    F --> G[EvidenceRegistry]
    E --> H[독립 검증기]
    G --> H
    I[따로 신뢰한 설정과 공개키] --> H
```

### 증거 구조

| 기록 | 담는 정보 |
|---|---|
| Document | PDF 해시, 문서 ID, 거래 참조 |
| Contract & Policy | 양측 계약 서명, 승인된 수취인·금액, 정책 버전과 권한 정보 |
| Agent Request | 실제 수취인·금액·토큰·체인, 요청·문서 참조, Agent 서명 |
| Decision | 승인 또는 거절, 사유 코드, 규칙 버전, 관측 스냅샷, 판단 서명 |
| Execution | HSP 준비·서명·제출 상태, 동결 결과, 정산과 실제 지급 확인 상태 |
| Seal & Anchor | 증거 페이로드 해시와 서명, Registry 주소·등록 트랜잭션·블록 |

문서 원본은 SHA-256, 정규화된 JSON 기록은 Keccak-256을 쓰고, EIP-191 raw-hash 서명으로 기록을 검증합니다. 금액은 USDC 최소 단위의 정수 문자열로 다룹니다. 후속 실행 기록은 `previousHash`로 앞선 증거와 이어집니다.

EvidenceRegistry는 등록 권한을 제한하고 같은 증거 ID를 덮어쓰지 못하게 합니다. 원본 문서와 계약 내용은 오프체인에 두고, 온체인에는 해시와 식별 정보만 남깁니다.

### 검증 결과

| 상태 | 뜻 |
|---|---|
| `VERIFIED` | 필수 검증 항목과 등록된 증거가 모두 일치 |
| `TAMPERED` | 제출한 증거 해시가 온체인 기록과 다름 |
| `INVALID` | 스키마·서명·참조·판단 재계산 중 실패한 항목이 있음 |
| `UNANCHORED` | 온체인 등록 근거를 찾지 못함 |
| `UNVERIFIABLE` | RPC 장애나 자료 부족으로 확인할 수 없음 |

원본 PDF를 주지 않으면 원본 대조 항목은 `not-run`입니다. 검증기는 따로 신뢰한 공개키와 체인 설정을 쓰고, 증거 파일 안에 적힌 주소는 믿지 않습니다.

이 방식은 [Off-Chase](https://github.com/ik-s/off-chase)의 독립 검증 구조를 참고했습니다. 참고 커밋에서 라이선스 파일을 찾지 못해 소스는 복사하지 않고 설계만 참고했으며, HasKey?의 암호화 유틸리티와 데이터 모델을 썼습니다. 자세한 내용은 [OFFCHAIN.md](OFFCHAIN.md)에 있습니다.

---

## 6. 로컬 실행

Node.js 22 이상, pnpm 10, npm을 씁니다. 기본 로컬 모드는 프로세스 안의 Ganache에 AgentVault와 EvidenceRegistry를 배포하고 Mock HSP를 붙입니다. 테스트넷 키나 실제 자금이 필요 없습니다.

```bash
git clone https://github.com/ik-s/HasKey-.git
cd HasKey-
pnpm install --frozen-lockfile
```

**터미널 1: API**

```bash
# 루트에 테스트넷용 .env가 있어도 로컬 모드로 띄웁니다
MODE=mock pnpm --filter @offchase/api start
```

Windows PowerShell에서는 `$env:MODE = 'mock'` 실행 뒤 `pnpm --filter @offchase/api start`를 실행합니다. API 기본 포트는 `8790`입니다.

**터미널 2: 프론트엔드**

```bash
cd apps/web
npm ci
npm run dev
```

| 화면 | 주소 | 용도 |
|---|---|---|
| Workspace | http://localhost:5173/ | 기업 관리자용 결제·보안 대시보드 |
| Operator | http://localhost:5173/operator | 외부 Agent와 거래 환경을 재현하는 데모 조작 화면 |

Vite가 다른 포트를 잡으면 터미널에 나온 주소를 씁니다. 배포된 데모는 https://haskey-xi.vercel.app 에서 바로 볼 수 있습니다.

### 브라우저 데모

1. `/operator`에서 초기화 후 Agent 등록과 계약 체결.
2. 수취인 불일치 PDF 등록 → Agent 결제 제안 생성 → 결제 조건 검증.
3. Workspace에서 PAY-001의 차단 사유와 권한 상태 확인, 증거 독립 검증과 JSON 내려받기.
4. 사고 검토와 문서 격리 → 정상 PDF 등록 → G2 권한 부여와 청구서 재발행.
5. Agent 결제 제안 생성 → 결제 조건 검증 → 정상 HSP 결제.
6. PAY-002 정산 상태 확인 뒤 중복 지급 검사.

### 자동 시나리오 재현

API가 로컬 Mock 모드로 떠 있는 상태에서, 저장소 루트의 다른 터미널에서 실행합니다.

```bash
pnpm --filter @offchase/api demo
```

자동 데모는 데모 상태를 초기화하고 PAY-001 차단부터 PAY-002 복구와 중복 요청 검사까지 돕니다. 마지막 줄에 `All steps as expected`가 나오면 성공입니다.

### 독립 CLI 검증

```bash
pnpm --filter @offchase/api exec tsx scripts/verify.ts \
  /absolute/path/bundle.json \
  /absolute/path/trusted-config.json \
  /absolute/path/original.pdf
```

세 번째 인자인 원본 PDF는 선택입니다. `trusted-config.json`에는 기업과 Agent의 신뢰 공개 주소, 금고 주소·체인, Registry 주소·체인·RPC·배포 블록을 따로 적습니다. 검증기에는 개인키나 HasKey? 내부 DB 접근이 필요 없습니다. 등록된 체인과 증거를 조회할 수 있어야 온체인 검증이 끝납니다. 로컬 체인은 API 프로세스 안에서 돌기 때문에, 외부 CLI로 독립 조회하려면 따로 접근 가능한 RPC가 필요합니다.

신뢰 설정 형식은 [`verify.ts`](apps/api/scripts/verify.ts)와 [OFFCHAIN.md](OFFCHAIN.md)를 보세요. 종료 코드 0은 `VERIFIED`일 때만 나옵니다.

### 라이브 모드

[`.env.example`](.env.example)을 루트 `.env`로 복사하고 비밀 값만 채웁니다. `MODE=live`면 실제 컨트랙트에 붙고, `HSP_MODE=mcp`면 실제 HSP 서버를 씁니다. 테스트 결제는 `TRADE_UNIT_PRICE`를 낮게 둡니다 (예: `0.1`). 변수 전체와 배포 방법은 [BACKEND.md](BACKEND.md)에 있습니다. 라이브 모드는 실제 트랜잭션을 만들고, 개인키는 저장소에 커밋하지 않습니다.

---

## 7. 테스트와 기술 스택

```bash
# 저장소 루트
pnpm test
pnpm typecheck

# 프론트엔드
cd apps/web
npm run build
```

| 테스트 파일 | 검증 대상 |
|---|---|
| [`engine.test.ts`](apps/api/src/trade/engine.test.ts) | 결제 정책, 사고 대응, 증거, 복구, 지급 안전성 |
| [`onboarding.test.ts`](apps/api/src/trade/onboarding.test.ts) | 기업 온보딩: 입금, Agent 연결, 한도 설정 |
| [`vault.test.ts`](chains/hashkey/vault/src/vault.test.ts) | 금고 권한·한도·자동 동결·교체·중복 결제, 지갑 직접 호출 방어 |
| [`evidence.test.ts`](chains/hashkey/vault/src/evidence.test.ts) | 증거 등록 권한, 덮어쓰기 방지, 조회 |
| [`amount.test.ts`](packages/core/src/amount.test.ts) | USDC 최소 단위 금액 계산 |

| 검증 대상 | 테스트 내용 |
|---|---|
| 결제 정책 | 수취인·금액 불일치, 권한 상태, 정책 자료 부족 |
| 사고 대응 | HSP 지급 준비 전 거절, Guardian 동결, 동결 불가 상황 |
| 증거 | 독립 재검증, 요청·정책·판단 변조, 잘못된 영수증, 잘못된 공개키, RPC 장애 |
| 결제 복구 | 격리 문서 재사용 금지, G2 재발급, 정상 PDF 승인 |
| 지급 안전성 | 동시 지급 요청, 결제 준비 중 권한 변경, 잘못된 HSP 체인, 중복 지급 |

위 테스트는 시나리오 경로를 재현하는 것이고, 별도 보안 감사나 상용 환경 성능 검증을 뜻하지 않습니다.

| 영역 | 기술 |
|---|---|
| Frontend | React 19, TypeScript, Vite, Lucide React, MetaMask |
| Backend | Node.js, TypeScript, Zod, HTTP API, Server-Sent Events |
| PDF | PDF.js (`pdfjs-dist`), 별도 파싱 프로세스 |
| Blockchain | Solidity, viem, HashKey Chain (메인넷·테스트넷), Ganache |
| Payment | HSP Agentic Payment MCP, EIP-3009 USDC 결제 승인 |
| Evidence | Canonical JSON, SHA-256, Keccak-256, EIP-191 서명, EvidenceRegistry |
| Testing | Vitest, 로컬 EVM, Mock HSP |
| 배포 | Vercel (프론트, `/api` 프록시), Render (API) |

---

## 8. 배포와 온체인 기록

### HashKey Chain 메인넷 (체인 ID 177)

| 컨트랙트 | 주소 | 배포 tx | 블록 |
|---|---|---|---|
| AgentVault (금고 토큰 USDC.e) | [`0x85906cacf1d073fde8d3067d1deb53ada69cc23e`](https://hsk.blockscout.com/address/0x85906cacf1d073fde8d3067d1deb53ada69cc23e) | [0xd811…daca](https://hsk.blockscout.com/tx/0xd8116e248469dd274d25e48e68b0ee62fc6f074e5f38d5fa6424e5320a03daca) | 30958931 |
| EvidenceRegistry | [`0xc17bacff53de4668700757761b40d77f78cbe7e3`](https://hsk.blockscout.com/address/0xc17bacff53de4668700757761b40d77f78cbe7e3) | [0x7e78…2e79](https://hsk.blockscout.com/tx/0x7e78f338be66b3bf5b21705cffa461ce3b8a0877af502aa566d73ad8a6e62e79) | 30958946 |

배포 기록: [AgentVault](chains/hashkey/deployments/hsk_mainnet-vault.json) · [EvidenceRegistry](chains/hashkey/deployments/hsk_mainnet-evidence.json)

### HashKey Chain 테스트넷 (체인 ID 133, 소스 검증)

| 컨트랙트 | 주소 | 블록 |
|---|---|---|
| AgentVault | [`0x9970a2d1320e5758135ef6904a59ac8017e25d9f`](https://testnet-explorer.hskchain.net/address/0x9970a2d1320e5758135ef6904a59ac8017e25d9f) | 36521648 |
| TestUSDC (데모 금고 토큰) | [`0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d`](https://testnet-explorer.hskchain.net/address/0x0dc92faa4a5b5b17cf0ddd61e9b005375a7a2f3d) | |
| EvidenceRegistry | [`0x1168791188fa45e70e8228455e400784ee67dea1`](https://testnet-explorer.hskchain.net/address/0x1168791188fa45e70e8228455e400784ee67dea1) | 36521612 |

배포 기록: [AgentVault](chains/hashkey/deployments/hsk_testnet-vault.json) · [EvidenceRegistry](chains/hashkey/deployments/hsk_testnet-evidence.json)

### 사고 하나, 트랜잭션 7개 (DEMO-1203-PAY-001)

| # | 단계 | 체인 | Tx |
|---|---|---|---|
| 1 | 관리자가 Agent 키 G1에 권한 부여 (허용 거래처, 한도, 만료) | HashKey Testnet | [0xef95…9279](https://testnet-explorer.hskchain.net/tx/0xef956ed1b569a85800c246091a15c54d3e8356ff14fa9359d61b941cc75b9279) |
| 2 | Wallet B 결제 요청, 금고가 0원 처리하고 같은 tx에서 G1 동결, `Blocked` | HashKey Testnet | [0xe530…0ab6](https://testnet-explorer.hskchain.net/tx/0xe530a8c2c50b2ab272cc603d9768695b7853c5d711873df5e88caa36ffde0ab6) |
| 3 | 판단 증거 해시 EvidenceRegistry 등록 | HashKey Testnet | [0x5e05…d8fa](https://testnet-explorer.hskchain.net/tx/0x5e056a05e6aa960610e86559188e91b61d8a38d794ed76b54526c1d79da9d8fa) |
| 4 | 관리자 MetaMask tx 한 번: G1 폐기, G2 발급 | HashKey Testnet | [0x7285…bd4a](https://testnet-explorer.hskchain.net/tx/0x72857de42f846117ea03ea5bae46048b3b30de400924e218bd24fb8dddacbd4a) |
| 5 | 금고가 같은 결제 ID를 Wallet A로 승인 (`authorizeExternal`) | HashKey Testnet | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) |
| 6 | HSP USDC 정산, `payment-safe`, 귀속 확인 | Sepolia | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) |
| 7 | HSP 결제 ID 금고 기록 (`confirmHsp`) | HashKey Testnet | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |

### HSP 실결제 (가맹점 `HasKey`, Sepolia 체인 ID 11155111)

| 결제 ID | 주문 금액 | 토큰 총액 (`token_total_raw`) | 금고 승인 | HSP tx | 금고 기록 |
|---|---|---|---|---|---|
| DEMO-1203-PAY-001 (위 사고) | 1 USDC | 1000301 | [0x6d37…bf7b](https://testnet-explorer.hskchain.net/tx/0x6d379518496e38d58fc90ee12dd9d6c1260c0a63078c7bbef855938ba6d7bf7b) | [0x7a57…e160](https://sepolia.etherscan.io/tx/0x7a57dd4222ad3d288df92470c0eb7ded11723a7b4056a062e602fabd9f47e160) | [0xc1ef…645b](https://testnet-explorer.hskchain.net/tx/0xc1efe2d6499293a6353f56eaf2d9b16c471aaf15acce4f58fbdba67d990b645b) |
| PAY-HSP-002 | 1 USDC | 1000301 | [0xa6cb…d060](https://testnet-explorer.hskchain.net/tx/0xa6cbbbb451da3508c393087b05f0b0fcda25a40d01ec11ff1b02180af4dbd060) | [0x4cad…ece9](https://sepolia.etherscan.io/tx/0x4cad576e1e5cea638a1833adf9df4b1144b2e1b9d6562cf4a6a465ca2ac2ece9) | [0x010b…ad1c](https://testnet-explorer.hskchain.net/tx/0x010bf2eec13a573f721655b03f6d69d9fa474063007a63b9934d41e688ad9a1c) |
| PAY-HSP-001 (금고 연결 전, HSP만) | 1 USDC | 1000201 | - | [0x47b1…cb45](https://sepolia.etherscan.io/tx/0x47b174c54c33d1c739d2eec8197d36c4f777cdbe348f455613e528d6a051cb45) | - |

세 건 모두 HSP 상태 `payment-safe`, `attribution_verified: true`입니다. 토큰 총액은 6자리 기준이라 1000301은 1.000301 USDC이고, 주문 금액과 준비된 토큰 총액을 구분해 적었습니다. `payment-safe`를 `FINALIZED`로 바꿔 쓰지 않습니다. 원본 기록은 [`chains/hashkey/deployments/`](chains/hashkey/deployments/), 실결제 스크립트는 [`hsp-pay.ts`](apps/api/scripts/hsp-pay.ts)입니다.

### 데모 사이트

| | 주소 |
|---|---|
| 프론트 (Vercel) | https://haskey-xi.vercel.app |
| API (Render) | 프론트의 `/api`가 프록시로 연결. `MODE=live`, HashKey Chain 테스트넷 금고에 실제 tx |

데모 사이트 API는 HSP QA 서버가 클라우드 IP를 막아서 지금은 HSP만 Mock으로 둡니다. 금고 승인, 동결, 증거 등록은 테스트넷에 실제로 남고, 실제 HSP 결제는 위 표의 기록으로 확인할 수 있습니다.

---

## 9. 보장하는 것 / 보장하지 않는 것

| 현재 구현이 검증하는 범위 | 따로 검증하거나 구현해야 하는 범위 |
|---|---|
| 제공된 계약·정책과 결제 요청의 일치 여부 | 계약 자체의 법적·실물 거래 진실성 |
| 금고가 직접 통제하는 자산의 정책 강제 | 외부 지갑 자금과 이미 발급된 HSP 승인 전체의 통제 |
| 등록된 증거의 사후 변조와 서명 불일치 | 등록 전 조작, 미등록 요청, 기록 누락 탐지 |
| 제공된 서명 스냅샷으로 하는 결정론적 재계산 | 과거 모든 권한 상태의 완전한 독립 재구성 |
| 설정된 체인의 동결 이벤트·정산 영수증 대조 | HashKey와 Sepolia 사이의 원자적 자금 이동, 온체인 교차 체인 정산 검증 |

이번 MVP는 실제 프롬프트 인젝션을 탐지하거나 모든 AI 보안 문제를 푸는 제품이 아닙니다. 잘못된 결제 요청에 대한 독립적인 권한·계약 검증과 사고 대응을 재현하는 것이 목표입니다.

외부 기업의 Agent는 내부 시뮬레이션이고, 데모 API는 단일 운영자 환경입니다. 기업별 인증·인가, 다중 프로세스 조정, 재시작 뒤 거래 복구, 상용 키 관리, 외부 보안 감사는 후속 과제입니다. 특히 HSP 정산용 외부 지갑은 금고와 분리되어 있어서, 실제 보호 범위는 통제된 결제 경로와 금고 자산에 한정됩니다.

### 다음 단계

- 금고를 결제 주체로 두거나, 금고 승인이 있어야만 HSP 결제에 서명하는 공동 서명자를 붙여 금고를 거치지 않는 결제를 없앱니다.
- 공급사 확인과 시간 잠금을 거쳐야 바뀌는 수취 주소.
- 외부 Agent용 인증 API·SDK, 회사별 권한, 외부 감사.

---

## 10. 저장소 구조

```text
HasKey-/
├── apps/
│   ├── api/
│   │   ├── src/offchain/       # 문서, 정책 판단, 증거 생성과 독립 검증
│   │   ├── src/trade/          # 구매·공급 Agent, 데모 엔진, API
│   │   └── scripts/            # 자동 데모, 독립 검증, HSP 실결제
│   └── web/                    # 기업 Workspace와 Operator 화면
├── chains/hashkey/
│   ├── contracts/src/          # AgentVault, EvidenceRegistry, TestUSDC
│   ├── vault/                  # viem 클라이언트, 배포, 테스트
│   ├── hsp-adapter/            # HSP MCP 연동
│   └── deployments/            # 메인넷·테스트넷 배포와 HSP 결제 기록
├── packages/core/              # 공통 타입과 데이터 모델
├── BACKEND.md
├── OFFCHAIN.md
├── README.md                   # English
└── README.ko.md                # 한국어
```

### 상세 문서

| 문서 | 내용 |
|---|---|
| [OFFCHAIN.md](OFFCHAIN.md) | 오프체인 판단, 증거 규격, 독립 검증 CLI |
| [BACKEND.md](BACKEND.md) | 금고·HSP 백엔드, 키와 권한, 환경변수, 배포 |
| [chains/hashkey/README.md](chains/hashkey/README.md) | 컨트랙트 함수, 사유 비트, 배포 주소, HSP |
| [apps/api/README.md](apps/api/README.md) | HTTP API와 데모 시나리오 |
| [apps/web/INTEGRATION.md](apps/web/INTEGRATION.md) | 프론트 연동, Vercel 프록시, 지갑 로그인 |

---

## 팀 TMI

[@ik-s](https://github.com/ik-s) (PM, 오프체인·프론트 개발) · [@0xyuanyx](https://github.com/0xyuanyx) (아이디어, 온체인·백엔드 개발)

**HasKey? 결제 권한을 제한하고, 잘못된 판단을 차단하고, 그 판단의 근거를 검증합니다.**
