# HasKey?

기업의 기존 Agent와 결제 서명 경로에 연결되는 결제 보안 Mock 프론트엔드입니다.

## 로컬 실행

```sh
cd apps/web
npm ci
npm run dev
```

같은 브라우저의 별도 탭에서 [발표 화면](http://localhost:5173/)과 [조작 화면](http://localhost:5173/operator)을 엽니다.

## 테스트

1. `/operator`에서 **초기화 → 외부 Agent 연동 및 정상 거래 시작 → 키 탈취 정황 발생**으로 진행합니다.
2. 대시보드의 **사고 상세 → 긴급 권한 폐기**에서 G1 폐기를 확인합니다. `/operator`에서 **기존 결제 요청 실행 시도**를 누릅니다.
3. 사고 상세에서 PAY-001의 요청액 1,000 USDC와 실제 지급액 0 USDC를 확인한 뒤 **지급 여부 확인 완료**를 누릅니다.
4. `/operator`에서 **신규 Agent 연결 → 정상 결제 진행**을 누릅니다. 공급기업으로 전환하면 PAY-002의 Mock 정산 증빙을 볼 수 있습니다.

타입과 빌드는 `npm run build`로 확인합니다. [구현 및 연동 범위](apps/web/INTEGRATION.md)
