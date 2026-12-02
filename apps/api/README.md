# apps/api — 구매·공급 Agent와 키 탈취 데모 API

- `src/trade/agents.ts`: 공급 Agent(서명된 견적·계약·청구서, HSP 가맹점 주문, 정산 확인), 구매 Agent(청구서 서명·허용 거래처 확인 → 금고 check → 금고 승인 → HSP 서명 직전 받는 사람·금액 확인 → 제출 → 확정 뒤 금고 기록), 탈취 키를 쥔 공격자
- `src/trade/engine.ts`: 데모 시나리오와 화면 데이터(`SecurityView`, `packages/core/src/security.ts`)
- `src/trade/server.ts`: HTTP API (아래)

## 실행 (키·지갑 없이)

```bash
pnpm install
pnpm --filter @offchase/api start        # MODE=mock: 프로세스 안 체인에 실제 금고 배포, HSP는 목 → http://localhost:8790
pnpm --filter @offchase/api demo         # 다른 터미널: API로 한 바퀴 (마지막 줄 All steps as expected)
```

## 시나리오 (프론트 목과 같은 단계 0~9)

| 단계 | 호출 | 일어나는 일 |
|---|---|---|
| start | `POST /api/demo/start` | 관리자가 공급사 허용·구매 Agent 권한 G1 → 외부 계약 v1(양쪽 Agent 서명) → 공급 Agent가 HSP 주문과 서명된 청구서 PAY-001 |
| detect | `POST /api/demo/detect` | 공격자가 탈취한 G1 키로 금고를 직접 호출 → 0원, 같은 tx에서 자동 동결, 사고 자동 생성 |
| (신고) | `POST /api/agents/AGT-BEANLAB-01/report` | detect 대신 보안 담당자 수동 신고 |
| 폐기 | `POST /api/agents/AGT-BEANLAB-01/revoke` `{txHash?}` | 관리자 폐기 (live는 MetaMask로 보낸 뒤 txHash와 함께). 폐기 반영 실패 재현 가능 |
| attempt | `POST /api/demo/attempt` | 탈취 키로 PAY-001 재실행 → 금고 거부, HSP 미호출, 실제 지급 0 |
| 지급 확인 | `POST /api/incidents/INC-2026-001/review` | |
| replace | `POST /api/demo/replace` | 새 구매 Agent 키에 G2 → 공급 Agent가 PAY-002 |
| settle | `POST /api/demo/settle` | 금고 확인·승인 → HSP(Sepolia) 서명·제출 → 공급 Agent 확정 확인 → 금고에 HSP 결제 ID 기록 |
| retry | `POST /api/demo/retry` | 같은 PAY-002 재요청 → 금고 check에서 "이미 처리된 결제", tx·추가 지급 없음 |

그 밖에:
- `GET /api/view?scope=workspace|operator` 화면 전체 (`packages/core/src/security.ts`, 프론트 `securityApi.ts`와 같은 필드 + 체인 증거)
- `POST /api/workspace` `{company}` 구매사·공급사 화면 전환 · `POST /api/settings/revocation-failure` `{enabled}` 다음 폐기 반영 실패 재현
- `POST /api/agents` 외부 Agent 연동 등록 (`AgentConnection`)
- `GET /api/events` SSE `change` → 받으면 `/api/view` 다시 읽기 · `GET /api/config` MetaMask용 · `GET /api/evidence` 금고 이벤트

오류는 `{ error: { code, message, details? } }`. `WALLET_REQUIRED`면 `details`에 MetaMask로 보낼 금고 함수와 인자가 있다.

