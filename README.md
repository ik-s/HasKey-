# HasKey?

AI Agent는 속을 수 있어도, 기업의 자금까지 속아서는 안 됩니다.

커피의 신 구매 Agent가 PDF 청구서에서 만든 결제 제안을 양측 서명 계약 및 기업 승인 정책과 대조합니다. 차단·Guardian 동결·HSP 제출·실제 정산은 각각 확인합니다.

## 로컬 데모

1. 저장소 루트에서 `pnpm install --frozen-lockfile`, `pnpm --filter @offchase/api start`를 실행합니다.
2. 별도 터미널에서 `cd apps/web`, `npm ci`, `npm run dev`를 실행합니다.
3. [운영자 화면](http://localhost:5173/operator)에서 계약 체결 → 수취인 불일치 PDF → 제안 생성 → 검증을 진행합니다. [발표 화면](http://localhost:5173/)에 같은 백엔드 결과가 표시됩니다.
4. 사고의 판단 증거를 검토하고 문서를 격리합니다. 정상 PDF 준비 → Agent 교체 → 새 제안 생성 및 검증 → HSP 지급 순으로 재개합니다.

기본 실행은 로컬 AgentVault·EvidenceRegistry 및 Mock HSP입니다. 문서 기반 Agent는 시뮬레이션으로 동작합니다.

기본값을 바꾸려면 저장소 루트의 [`.env.example`](./.env.example)을 `.env`로 복사하고 `MODE`(`mock` 또는 `live`)를 설정합니다. 서버는 루트 `.env`를 읽고, 실행 환경에 이미 설정된 변수를 우선합니다. `.env`는 Git에서 제외됩니다.

## 테스트

저장소 루트에서 `pnpm test`와 `pnpm typecheck`를, `apps/web`에서 `npm run build`를 실행합니다.

[독립 검증 CLI, 검증 범위, Off-Chase 참고 코드와 라이선스 확인](./OFFCHAIN.md) · [기존 금고 및 HSP 백엔드](./BACKEND.md) · [English README](./README.en.md)
