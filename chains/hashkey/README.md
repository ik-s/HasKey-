# chains/hashkey — Agent 키 탈취 방어 금고 (HashKey Chain)

| 폴더 | 내용 |
|---|---|
| `contracts/` | `AgentVault.sol`: 회사 자금 금고. 관리자(MetaMask)가 구매 Agent 키에 권한(허용 거래처·건당/일/총 한도·만료)을 주고, 금고가 결제마다 직접 확인한다. 범위 밖 요청은 0원 이동 + 같은 tx에서 자동 동결 + `Blocked` 증거 이벤트. `TestUSDC.sol`: 테스트넷용 6자리 토큰 |
| `vault/` | viem 클라이언트(`ViemVault`), 테스트 체인(ganache), 배포·키 스크립트 |
| `deployments/` | 배포 기록 (주소·tx, 비밀 아님) |

## 테스트넷 배포 (현재)

- AgentVault `0x53d90bb68d40e8eb3af797cbc99ada708fc2e60a` (HashKey Chain Testnet 133) · [탐색기](https://testnet-explorer.hskchain.net/address/0x53d90bb68d40e8eb3af797cbc99ada708fc2e60a)
- 관리자: MetaMask `0x20F07Bef0126045643Ee1FF9a4b810450C17B971`

## 실행

```bash
pnpm install
pnpm test                                        # 금고 규칙 테스트 (ganache, 1분쯤)
pnpm --filter @offchase/hashkey-vault build:abi  # 컨트랙트를 고쳤을 때 ABI 다시 생성
```

키는 맥 키체인에 `HASHKEY_` 이름으로만 둔다 (`keys:new`). 저장소·채팅·`.env`에 쓰지 않는다.

## 금고 함수 한눈에

| 누가 | 함수 | 하는 일 |
|---|---|---|
| 관리자 | `setPayee(payee, allowed, label)` | 허용 거래처 등록 |
| 관리자 | `grant(agent, maxPerPayment, dailyCap, totalCap, expiresAt)` | Agent 키에 권한. 이전 권한은 자동 폐기(키 교체) |
| 관리자·가디언 | `freeze(reason)` / 관리자 `unfreeze()` | 동결·해제 |
| 관리자 | `revoke()` | 영구 폐기 |
| Agent | `check(payee, amount, ref)` (읽기) | 보내기 전 확인. 정상 Agent는 항상 먼저 부른다 |
| Agent | `pay(payee, amount, ref)` | 금고에서 거래처로 바로 지급 |
| Agent | `authorizeExternal(payee, amount, ref, chainId)` | 다른 체인(HSP, Sepolia) 결제 한 건 승인·기록. 토큰은 안 움직임 |
| Agent | `confirmHsp(ref, hspPaymentId, txHash)` | HSP 확정 뒤 결제 ID 기록 |
