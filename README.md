# HasKey?

AI Agent는 속을 수 있어도, 기업의 자금까지 속아서는 안 됩니다.

커피의 신 구매 Agent가 PDF 청구서에서 만든 결제 제안을 양측 서명 계약 및 기업 승인 정책과 대조합니다. 차단·Guardian 동결·HSP 제출·실제 정산은 각각 확인합니다.

## 로컬 데모

1. 저장소 루트에서 `pnpm install --frozen-lockfile`, `pnpm --filter @offchase/api start`를 실행합니다.
2. 별도 터미널에서 `cd apps/web`, `npm ci`, `npm run dev`를 실행합니다.
3. [운영자 화면](http://localhost:5173/operator)에서 계약 체결 → 수취인 불일치 PDF → 제안 생성 → 검증을 진행합니다. [발표 화면](http://localhost:5173/)에 같은 백엔드 결과가 표시됩니다.
4. 사고의 판단 증거를 검토하고 문서를 격리합니다. 정상 PDF 준비 → Agent 교체 → 새 제안 생성 및 검증 → HSP 지급 순으로 재개합니다.

기본 실행은 로컬 금고 및 Mock HSP입니다. 문서 기반 Agent는 명시적인 시뮬레이션이며 Evidence Registry는 ABI 연결 전까지 UNANCHORED입니다.

[독립 검증 CLI, 검증 범위, Off-Chase 참고 코드와 라이선스 확인](./OFFCHAIN.md) · [기존 금고 및 HSP 백엔드](./BACKEND.md)
