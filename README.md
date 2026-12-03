# Off-Chase 2.0

Agent 거래 권한 폐기와 결제 차단을 시연하는 Mock 프론트엔드입니다.

## 로컬 실행

```sh
cd apps/web
npm ci
npm run dev
```

같은 브라우저의 별도 탭에서 [발표 화면](http://localhost:5173/)과 [조작 화면](http://localhost:5173/operator)을 엽니다.

API 서버 설정은 레포 루트에서 `cp .env.example .env` 후 `.env`의 `MODE`(mock|live)를 바꿉니다. 서버는 `.env`만 읽고, 없으면 기본 mock으로 켜집니다. `.env`는 커밋되지 않습니다.

## 테스트

1. `/operator`에서 **초기화 → Agent 권한 부여 및 협상 시작 → 키 탈취 정황 발생**으로 진행합니다.
2. 발표 화면에서 **빈랩 → Agent 권한 관리 → 구매 Agent → 긴급 권한 폐기**를 실행합니다. `/operator`에서 **이전 결제 요청 실행 시도**를 누릅니다.
3. **보안 사고 관리**에서 요청 1,000 USDC, 실제 지급 0 USDC를 확인하고 **피해 범위 확인 완료**를 누릅니다.
4. `/operator`에서 **새로운 Agent 등록 및 권한 부여 → 정상 결제 실행**을 누릅니다. `PAY-001`은 차단, `PAY-002`는 Mock 정산 완료여야 합니다.

타입 및 빌드 확인은 `npm run build`로 실행합니다.
