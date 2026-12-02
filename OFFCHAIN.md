# HasKey? 결제 판단 데모

커피의 신 구매 Agent가 원두종결의 콜롬비아 수프리모 생두 100 kg을 구매한다. 시나리오는 1,000 USDC이며 라이브 환경의 실제 계약 금액은 서버에서 설정한다. 검증에는 6자리 USDC 최소 단위의 정수 문자열을 사용한다.

## 로컬 실행

Node 22 이상과 pnpm 10에서 저장소 루트에서 `pnpm install --frozen-lockfile` 후 `pnpm --filter @offchase/api start`를 실행한다. 기본 서버는 127.0.0.1:8790이다. 테스트는 `pnpm test`, 서버 타입 검사는 `pnpm typecheck`이다. 프론트가 포함된 feature/frontend 또는 test에서 apps/web의 `npm ci`, `npm run dev`를 실행하고 /operator를 연다.

## 문서 및 판단

운영자 화면에서 계약 체결 → 정상 또는 수취인 불일치 PDF 등록 → Agent 제안 생성 → 계약 대조 순으로 진행한다. 데모 PDF는 서버가 생성한 텍스트 전용 PDF다. 업로드한 PDF도 같은 경로로 최대 2 MiB, 20쪽, 64,000자를 파싱한다. 영문 필드 `PAYEE=<EVM address> AMOUNT_UNITS=<integer>`가 각 한 번 필요하다. 문서의 수취인과 금액을 사용하는 결정론적 Agent 시뮬레이션이다. 실제 모델 호출이나 인젝션 성공을 증명하지 않는다. 기업 및 결제 키는 분석기로 전달하지 않는다.

정책은 PDF 등록 전에 설정한 수취인과 금고의 권한에서 만들고 별도 승인 키로 서명한다. 양쪽 Agent가 서명한 계약, 구매 Agent의 문서 기반 제안, 공급 Agent가 HSP 주문을 만들며 서명한 청구서를 별도로 취급한다. APPROVE 이후에도 실행 직전에 권한과 계약을 다시 확인한다. HSP 서명 대상에서 수취인·송신자·정수 금액·토큰·체인·주문을 확인한다. 수취인을 서명 데이터로 묶을 수 없는 형식은 차단한다.

거부되면 HSP prepare/서명/제출을 호출하지 않는다. 명시적 조건 위반에서만 기존 Guardian freeze를 호출한다. 실패 또는 미확정 상태가 증거에 남는다. 관리자가 사고 검토로 문서와 실행 컨텍스트를 격리한 후 다른 원본 PDF를 준비하고 G2를 발급한다. 새 결제 ID로 검증을 다시 통과해야 지급할 수 있다. HashKey 금고 권한 동결은 외부 Sepolia 지갑의 잔액에 영향을 주지 않는다.

## 증거 및 독립 검증

JSON 키를 정렬한 canonical JSON의 UTF-8 바이트로 Keccak-256을 계산하고 EIP-191 raw hash 서명을 사용한다. 원본 PDF만 SHA-256이다. 서명된 payload와 anchor를 분리한다. 동결·제출·정산 후속 기록은 새 ID와 previousHash로 연결된다. 판단과 실행의 복사본은 독립적인 seal 서명으로 보호한다. mock 원본·분석·개별 증거는 시스템 임시 디렉터리, live는 EVIDENCE_DIR(기본 .haskey-evidence)에 저장한다. 시연 진행 상태는 프로세스 메모리다.

`pnpm --filter @offchase/api exec tsx scripts/verify.ts bundle.json trusted-config.json [original.pdf]`는 서비스 DB 없이 실행한다. 신뢰 파일에 조직이 **별도 배포한** buyer(원계약 서명 Agent), supplier, authority(정책 승인자), verifier(판단 서명자), agents(Agent ID → 주소), vault, vaultChain을 지정한다. vaultRpc와 settlementRpc는 선택 사항이다. 신뢰 주소를 업로드 파일에서 가져오면 안 된다. 종료 코드 0은 VERIFIED에만 해당한다. 원본 미제공은 not-run이다. 거부 판단도 검증할 수 있다. 공개된 mock 키의 서명은 실제 조직의 신원 증명이 아니다.

로컬 데모는 Ganache에 EvidenceRegistry를 배포하고 최초 판단 및 각 후속 기록의 해시를 등록한다. 리셋하면 로컬 체인이 새로 시작된다. 라이브에서 HashKey 체인의 배포 주소와 배포 블록을 `EVIDENCE_REGISTRY_ADDRESS`, `EVIDENCE_REGISTRY_FROM_BLOCK`에 설정하고 등록 권한이 있는 계정의 키를 `EVIDENCE_REGISTRAR_KEY`로 전달한다. 별도 검증 CLI의 신뢰 파일에는 `registry` 객체에 `address`, `chainId`, `rpc`, `fromBlock`을 지정한다. 검증기는 Registry의 기록, 결제 참조, 등록 이벤트 및 성공 영수증을 대조한다. 라이브에서 Registry 미설정 상태는 UNANCHORED다. 온체인 등록 이전 조작, 기록 누락, 문서와 실제 모델 행동의 인과관계까지 보장하지 않는다. 권한 재계산에는 서명된 관측 스냅샷을 사용한다.

## 라이브 설정과 범위

기존 BACKEND.md의 금고/HSP 설정에 POLICY_APPROVER_KEY, EVIDENCE_WRITER_KEY, HSP_TOKEN_ADDRESS(MCP 모드), GUARDIAN_PRIVATE_KEY(금고에 등록된 Guardian), HSP_READ_RPC(정산 체인 읽기 전용)를 추가한다. 정책 승인자는 기업이 위임한 별도 서버 키다. HSP FINALIZED만으로 실제 지급을 확정하지 않는다. 신뢰한 정산 체인에서 성공 영수증과 발신자·수취인·토큰·금액이 일치하는 Transfer 이벤트를 확인한다. Mock HSP는 외부 지급 0으로 따로 표시한다. 영수증을 확인하기 전에는 미확인이다. 데모 API는 로컬 단일 운영자 환경용이며 기업별 인증·인가, 다중 프로세스 조정 및 재시작 후 거래 복구는 범위 밖이다.

## 참고 구현

[Off-Chase 51143bed](https://github.com/ik-s/off-chase/tree/51143bedbf95aa9692d8b4321eeaf7cc67c0b0a2)의 crypto/records, records/schemas, verification/{verifier,service,receipt,verifyFile}, blockchain/anchorClient, db/memoryEvidenceStore, Verifier 및 policy-tamper 테스트, EvidenceReview와 프론트 records를 검토했다. 해당 커밋에서 라이선스 파일을 찾지 못해 소스 복사 없이 증거 봉투, 결정 재계산, 읽기 전용 조회 인터페이스 및 항목별 결과 표시의 설계만 참고했다. HasKey의 canonical/hash/signature 구현, 기존 AgentVault와 공급·구매 Agent, HSP Gateway, API/SSE 및 SecurityView를 재사용했다. 지갑 직접 호출 방어는 기존 vault.test.ts에서 별도로 검증한다.
