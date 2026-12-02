import type { SecurityApi, SecurityView } from './securityApi'

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch('/api/' + path, { cache: 'no-store', ...options })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error?.message ?? 'API 오류 ' + res.status)
  return data as T
}
export async function post(path: string, body: unknown = {}) {
  await request(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
}
export const backend: SecurityApi = {
  mode:'api',network:'연결 확인 중', read: scope => request<SecurityView>('view?scope='+scope),
  run: s=>post('demo/'+s),setWorkspace:company=>post('workspace',{company}),
  setRevocationFailure:enabled=>post('settings/revocation-failure',{enabled}),connect:input=>post('agents',input),
  report:id=>post('agents/'+encodeURIComponent(id)+'/report'),revoke:id=>post('agents/'+encodeURIComponent(id)+'/revoke'),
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
