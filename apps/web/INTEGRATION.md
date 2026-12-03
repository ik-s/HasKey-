# apps/web: 프론트엔드 연동

| 화면 | 경로 | 내용 |
|---|---|---|
| 회사 워크스페이스 | `/` | 구매사 관리자 화면. MetaMask로 로그인하고 권한·사고·결제를 본다 |
| 운영자 | `/operator` | 데모 진행: 계약 → 청구서 → 제안 → 검증 → 사고 처리 → 재개 |

두 화면 모두 같은 API의 `SecurityView`를 읽는다. `src/backend.ts`가 `/api/events`의 `change` 이벤트를 받거나 다시 연결될 때 `/api/view`를 다시 조회한다.

## 실행

```bash
cd apps/web
npm ci
npm run dev      # http://localhost:5173, /api는 127.0.0.1:8790으로 전달
npm run build
```

API는 저장소 루트에서 `pnpm --filter @offchase/api start`로 먼저 켠다.

## API 연결

프론트는 항상 같은 출처의 `/api/...`를 부른다. 로그인 쿠키가 `SameSite=Strict`라서 다른 도메인의 API를 직접 부르면 로그인이 유지되지 않는다.

| 환경 | `/api` 전달 |
|---|---|
| 개발 (`npm run dev`, `preview`) | `vite.config.ts` 프록시 → `http://127.0.0.1:8790` |
| Vercel | `vercel.json` rewrite → 백엔드 `/api/:path*` |

```json
{ "rewrites": [
  { "source": "/api/:path*", "destination": "https://<백엔드 주소>/api/:path*" },
  { "source": "/:path*", "destination": "/index.html" }
] }
```

백엔드의 `CORS_ORIGIN`에는 프론트 주소를 넣는다. 지금 배포는 https://haskey-xi.vercel.app 이다.

## 지갑과 검증

| 기능 | 동작 |
|---|---|
| 로그인 | `/api/auth/challenge` → MetaMask 서명 → `/api/auth/verify`. live에서는 금고 owner 지갑만 들어올 수 있다 |
| 관리자 작업 | 서버가 돌려준 금고·체인·owner를 확인한 뒤 MetaMask에 표시한다. 키는 브라우저에서 서버로 보내지 않는다 |
| 문서 비교 | 거래·결제 상세에서 원본 PDF와 승인된 계약을 나란히 본다 |
| 증거 검증 | 내려받은 JSON과 원본 PDF를 `/api/verify`로 보내 서명과 규칙을 다시 확인한다. 서버와 별개인 CLI도 있다 ([OFFCHAIN.md](../../OFFCHAIN.md)) |
| 표시 원칙 | 정산 증빙과 동결 결과는 API가 확인한 값만 보여 준다 |

기본값은 로컬 AgentVault와 Mock HSP다. `src/securityMock.ts`는 실행 진입점에서 참조하지 않는다.
