# 오프체인: 결제 판단과 증거

커피의 신 구매 Agent가 원두종결의 콜롬비아 수프리모 생두 100kg을 산다. 시나리오 금액은 1,000 USDC이고, live 환경의 실제 결제 금액은 서버 설정(`TRADE_UNIT_PRICE`)으로 정한다. 금액은 6자리 USDC 최소 단위의 정수 문자열로 다룬다.

## 판단 흐름

```mermaid
flowchart LR
    PDF["청구서 PDF"] --> Parse["파싱<br/>PAYEE · AMOUNT_UNITS"]
    Parse --> Propose["Agent 제안<br/>(서명된 요청)"]
    Contract["양측 서명 계약"] --> Decide
    Policy["승인 정책<br/>(별도 키 서명)"] --> Decide
    Propose --> Decide{"계약 대조"}
    Decide -- "APPROVE" --> Recheck["실행 직전 재확인<br/>권한 · 계약 · HSP payload"]
    Recheck --> HSP["HSP 서명 · 제출"]
    Decide -- "REJECT" --> Freeze["Guardian 동결<br/>(명시적 위반일 때만)"]
    Decide --> Evidence["증거 묶음 → 해시 등록"]
    Freeze --> Evidence
    HSP --> Evidence
```

| 단계 | 하는 일 |
|---|---|
| 문서 등록 | 데모 PDF는 서버가 만든 텍스트 PDF. 업로드도 같은 경로로 최대 2 MiB, 20쪽, 64,000자까지 파싱한다. `PAYEE=<EVM 주소> AMOUNT_UNITS=<정수>`가 각각 한 번 있어야 한다 |
| Agent 제안 | 문서의 수취인과 금액을 쓰는 결정론적 시뮬레이션. 실제 모델 호출이나 인젝션 성공을 증명하지 않는다. 기업·결제 키는 분석기에 넘기지 않는다 |
| 정책 | PDF 등록 전에 정한 수취인과 금고 권한으로 만들고 별도 승인 키로 서명한다 |
| 계약 대조 | 양쪽 Agent가 서명한 계약, 구매 Agent의 제안, 공급 Agent가 HSP 주문과 함께 서명한 청구서를 따로 확인한다 |
| 실행 직전 | APPROVE 뒤에도 권한과 계약을 다시 보고, HSP 서명 대상의 수취인·송신자·금액·토큰·체인·주문을 확인한다. 수취인을 서명 데이터에 묶을 수 없는 형식은 막는다 |
| 거부 | HSP prepare·서명·제출을 부르지 않는다. 명시적 조건 위반일 때만 Guardian 동결을 부른다. 실패·미확정 상태도 증거에 남는다 |
| 복구 | 관리자가 사고를 검토해 문서와 실행 맥락을 격리하고, 다른 원본 PDF를 준비해 G2를 발급한다. 새 결제 ID로 검증을 다시 통과해야 지급된다 |

HashKey 금고 권한을 동결해도 외부 Sepolia 지갑 잔액에는 영향이 없다.

## 증거 형식

| 항목 | 방식 |
|---|---|
| 해시 | JSON 키를 정렬한 canonical JSON의 UTF-8 바이트를 Keccak-256. 원본 PDF만 SHA-256 |
| 서명 | EIP-191 raw hash 서명. 서명된 payload와 anchor를 분리 |
| 연결 | 동결·제출·정산 후속 기록은 새 ID와 `previousHash`로 이어진다 |
| 봉인 | 판단과 실행의 복사본을 독립된 seal 서명으로 보호 |
| 저장 | mock은 시스템 임시 디렉터리, live는 `EVIDENCE_DIR`(기본 `.haskey-evidence`). 데모 진행 상태는 프로세스 메모리 |
| 온체인 | 최초 판단과 후속 기록의 해시를 EvidenceRegistry에 등록. live는 `EVIDENCE_REGISTRY_ADDRESS`, `EVIDENCE_REGISTRY_FROM_BLOCK`, `EVIDENCE_REGISTRAR_KEY` |

## 독립 검증

서비스 DB 없이 증거 묶음과 원본만으로 다시 확인한다.

```bash
pnpm --filter @offchase/api exec tsx scripts/verify.ts bundle.json trusted-config.json [original.pdf]
```

신뢰 파일(`trusted-config.json`)은 조직이 **따로 배포한** 값으로 만든다. 업로드된 파일에서 신뢰 주소를 가져오면 안 된다.

| 키 | 내용 |
|---|---|
| `buyer` · `supplier` | 원계약에 서명한 Agent 주소 |
| `authority` | 정책 승인자 (`POLICY_APPROVER_KEY` 주소) |
| `verifier` | 판단 서명자 (`EVIDENCE_WRITER_KEY` 주소) |
| `agents` | Agent ID → 주소 |
| `vault` · `vaultChain` | 금고 주소와 체인 ID |
| `vaultRpc` · `settlementRpc` | 선택. 금고·정산 체인 조회 |
| `registry` | 선택. `address`, `chainId`, `rpc`, `fromBlock` |

| 결과 | 뜻 |
|---|---|
| `VERIFIED` | 서명, 규칙, 원본, 온체인 기록이 모두 맞음 (종료 코드 0은 이것뿐) |
| `TAMPERED` | 묶음의 해시가 온체인에 등록된 해시와 다름 |
| `INVALID` | 형식 오류이거나 서명·규칙·원본 확인 중 실패한 항목이 있음 |
| `UNANCHORED` | 온체인 등록을 찾지 못함 (live에서 Registry 미설정 포함) |
| `UNVERIFIABLE` | 체인 조회 실패, 미확정 등으로 확인할 수 없음. 원본 PDF를 안 주면 그 항목은 not-run |

거부된 판단도 검증할 수 있다. 공개된 mock 키의 서명은 실제 조직의 신원 증명이 아니다. 검증기는 온체인 등록 이전의 조작, 기록 누락, 문서와 실제 모델 행동의 인과관계까지는 보장하지 않는다. 권한 재계산에는 서명된 관측 스냅샷을 쓴다.

웹 화면에서도 내려받은 JSON과 원본 PDF를 `POST /api/verify`로 보내 같은 검증을 할 수 있다.

## 정산 확인

HSP `FINALIZED`만으로 지급을 확정하지 않는다. 신뢰한 정산 체인(`HSP_READ_RPC`)에서 성공 영수증과, 발신자·수취인·토큰·금액이 맞는 Transfer 이벤트를 확인한다. 영수증을 보기 전에는 미확인으로 표시하고, Mock HSP는 외부 지급 0으로 따로 표시한다.

## 범위

데모 API는 단일 운영자 환경용이다. 기업별 인증·인가, 여러 프로세스 조정, 재시작 뒤 거래 복구는 범위 밖이다. 설정 값은 [BACKEND.md](BACKEND.md)의 환경변수 표를 본다.

## 참고 구현

[Off-Chase 51143bed](https://github.com/ik-s/off-chase/tree/51143bedbf95aa9692d8b4321eeaf7cc67c0b0a2)의 crypto/records, records/schemas, verification/{verifier,service,receipt,verifyFile}, blockchain/anchorClient, db/memoryEvidenceStore, Verifier 및 policy-tamper 테스트, EvidenceReview와 프론트 records를 검토했다. 해당 커밋에서 라이선스 파일을 찾지 못해 소스는 복사하지 않고 증거 봉투, 결정 재계산, 읽기 전용 조회 인터페이스, 항목별 결과 표시의 설계만 참고했다. HasKey의 canonical·hash·signature 구현, AgentVault와 공급·구매 Agent, HSP Gateway, API·SSE, SecurityView를 재사용했다. 지갑 직접 호출 방어는 `vault.test.ts`에서 따로 검증한다.
