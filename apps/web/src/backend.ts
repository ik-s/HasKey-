import type { SecurityApi, SecurityView } from './securityApi'

export class ApiError extends Error {
  constructor(message:string,readonly code:string,readonly details?:import('./adminWallet').WalletAction){super(message)}
}
export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch('/api/' + path, { cache: 'no-store', ...options }).catch(() => {
    throw new ApiError('결제 보안 API에 연결할 수 없습니다. 다시 시도하세요.','NETWORK')
  })
  const data = await res.json().catch(() => {
    throw new ApiError('결제 보안 API의 응답을 읽지 못했습니다. 다시 시도하세요.','INVALID_RESPONSE')
  })
  if (!res.ok) {
    if (data?.error?.code === 'SIGN_IN_REQUIRED') window.dispatchEvent(new Event('haskey:session-expired'))
    throw new ApiError(data?.error?.message ?? 'API 오류 ' + res.status,data?.error?.code,data?.error?.details)
  }
  return data as T
}
export async function post(path: string, body: unknown = {}) {
  await request(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
}
export async function adminCommand(path:string, body: object = {}) {
  let txHash:string|undefined
  const handled=new Set<string>()
  for (;;) {
    try { await post(path, { ...body, ...(txHash ? { txHash } : {}) }); return }
    catch(e){
      if(!(e instanceof ApiError) || e.code!=='WALLET_REQUIRED' || !e.details || handled.has(e.details.function)) throw e
      handled.add(e.details.function)
      const {sendAdminAction}=await import('./adminWallet')
      txHash=await sendAdminAction(e.details)
    }
  }
}
export const backend: SecurityApi = {
  mode:'api',network:'연결 확인 중', read: scope => request<SecurityView>('view?scope='+scope),
  run: s=>s==='start' || s==='replace' ? adminCommand('demo/'+s) : post('demo/'+s),setWorkspace:company=>post('workspace',{company}),
  setRevocationFailure:enabled=>post('settings/revocation-failure',{enabled}),connect:input=>post('agents',input),
  report:id=>post('agents/'+encodeURIComponent(id)+'/report'),revoke:id=>adminCommand('agents/'+encodeURIComponent(id)+'/revoke'),
  review:id=>post('incidents/'+encodeURIComponent(id)+'/review'),
  subscribe(change) {
    const stream = new EventSource('/api/events')
    stream.addEventListener('change',change)
    stream.onopen = change
    stream.onerror = change
    return () => stream.close()
  }
}
export async function uploadPdf(file: File) {
  if(file.size > 2*1024*1024) throw new Error('2 MiB 이하의 PDF를 선택하세요.')
  await request('documents?name='+encodeURIComponent(file.name),{method:'POST',headers:{'content-type':'application/pdf'},body:file})
}
