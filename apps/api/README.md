# apps/api

구매·공급 Agent, 데모 엔진, 결제 판단과 증거, HTTP API가 있는 서버. 프레임워크 없이 `node:http`로 돈다.

| 파일 | 내용 |
|---|---|
| `src/main.ts` | 진입점. 루트 `.env`를 읽고 `HOST`·`PORT`로 연다 (기본 `127.0.0.1:8790`) |
| `src/config.ts` | 환경변수 → 앱 조립. `MODE=mock`이면 프로세스 안 체인, `live`면 HashKey Chain |
| `src/trade/agents.ts` | 공급 Agent(계약·청구서 서명, HSP 주문, 정산 확인), 구매 Agent(청구서 확인 → 금고 check → 승인 → HSP 서명·제출 → 금고 기록), 탈취 키를 쥔 공격자 |
| `src/trade/engine.ts` | 데모 시나리오와 화면 데이터(`SecurityView`) |
| `src/trade/server.ts` | HTTP API (아래) |
| `src/trade/walletSession.ts` | MetaMask 서명 로그인 세션 |
| `src/offchain/` | 문서 파싱, 결제 판단, 증거 저장·등록, 검증기 ([OFFCHAIN.md](../../OFFCHAIN.md)) |
| `scripts/demo.ts` | API로 데모 한 바퀴 |
| `scripts/hsp-pay.ts` | HSP 실결제 한 건 (금고 승인·기록 포함) |
| `scripts/verify.ts` | 독립 검증 CLI |

## 실행

```bash
pnpm install --frozen-lockfile
pnpm --filter @offchase/api start        # MODE=mock: 프로세스 안 체인에 금고 배포, HSP 목 → http://localhost:8790
pnpm --filter @offchase/api demo         # 다른 터미널: 마지막 줄 "All steps as expected"
pnpm --filter @offchase/api run hsp:pay  # HSP 실결제 한 건 (live 키 필요)
```

## 데모 시나리오

```mermaid
stateDiagram-v2
    [*] --> start: POST /api/demo/start
    start --> detect: 탈취 키로 금고 직접 호출
    detect --> revoke: 관리자 G1 폐기 (MetaMask)
    revoke --> attempt: 탈취 키로 재시도
    attempt --> review: 지급 0 확인
    review --> replace: G2 발급, PAY-002
    replace --> settle: 금고 승인 → HSP → 금고 기록
    settle --> retry: 같은 결제 재요청
    retry --> [*]: "이미 처리된 결제"
```

| 단계 | 호출 | 일어나는 일 |
|---|---|---|
| start | `POST /api/demo/start` | 관리자가 공급사 허용·G1 권한 → 외부 계약 v1(양쪽 서명) → 공급 Agent가 HSP 주문과 서명된 청구서 PAY-001 |
| detect | `POST /api/demo/detect` | 탈취한 G1 키로 금고 직접 호출 → 0원, 같은 tx에서 자동 동결, 사고 생성 |
| (신고) | `POST /api/agents/AGT-BEANLAB-01/report` | detect 대신 보안 담당자 수동 신고 |
| 폐기 | `POST /api/agents/AGT-BEANLAB-01/revoke` `{txHash?}` | live는 MetaMask로 보낸 뒤 txHash와 함께 |
| attempt | `POST /api/demo/attempt` | 탈취 키로 PAY-001 재실행 → 금고 거부, HSP 미호출, 지급 0 |
| 지급 확인 | `POST /api/incidents/INC-2026-001/review` | 사고 검토, 문서 격리 |
| replace | `POST /api/demo/replace` | 새 키에 G2 → 공급 Agent가 PAY-002 |
| settle | `POST /api/demo/settle` | 금고 확인·승인 → HSP 서명·제출 → 확정 확인 → 금고에 HSP 결제 ID 기록 |
| retry | `POST /api/demo/retry` | 같은 PAY-002 재요청 → 금고가 "이미 처리된 결제"로 거절 |

## API

live 모드에서는 `/api/auth/*`, `/health`를 빼고 모두 MetaMask 로그인 세션이 필요하다. 로그인은 금고 owner 지갑만 된다.

| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/health` | `{ ok: true }` |
| GET | `/api/auth/session` | `{ session, mode, chainId, chainName }` |
| POST | `/api/auth/challenge` · `/verify` · `/logout` | 지갑 서명 로그인 (`{address, chainId}` → `{nonce, signature}`) |
| GET | `/api/view?scope=workspace\|operator` | 화면 전체 (`SecurityView` + 체인 증거) |
| GET | `/api/events` | SSE `change`. 받으면 `/api/view`를 다시 읽는다 |
| GET | `/api/config` | MetaMask용 체인 ID·RPC·탐색기·금고 주소·owner·ABI |
| GET | `/api/evidence` | 금고 이벤트 전부 (체인에서 읽음) |
| GET · POST | `/api/onboarding` · `/deposit` · `/agent` · `/policy` | 구매사 온보딩: 입금, Agent 연결, 한도·기간 |
| POST | `/api/documents` (PDF) · `/documents/sample/normal\|mismatch` | 청구서 등록 |
| POST | `/api/documents/propose` · `/documents/decide` | Agent 제안 생성 · 계약 대조 판단 |
| GET | `/api/documents/:id` · `/api/bundles/:id` | 원본 PDF · 증거 묶음 |
| POST | `/api/verify` | `{bundle, pdf?(base64)}` 재검증 |
| POST | `/api/demo/:scenario` | `reset` `start` `detect` `attempt` `replace` `settle` `retry` |
| POST | `/api/agents` · `/agents/:id/report` · `/revoke` · `/rotate` | 외부 Agent 등록 · 신고 · 폐기 · 교체 |
| POST | `/api/incidents/:id/review` | 사고 검토 |
| POST | `/api/workspace` · `/api/settings/revocation-failure` · `/api/sync` | 화면 전환 · 폐기 실패 재현 · 재조회 |

오류는 `{ error: { code, message, details? } }`. `WALLET_REQUIRED`면 `details`에 MetaMask로 보낼 금고 함수와 인자가 있다.

설정 값과 배포는 [BACKEND.md](../../BACKEND.md).
