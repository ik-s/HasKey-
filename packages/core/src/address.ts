/** EVM 주소는 대소문자 무시, 그 밖은 그대로 비교 */
export function sameAddress(a: string, b: string): boolean {
  if (a.startsWith("0x") && b.startsWith("0x")) return a.toLowerCase() === b.toLowerCase();
  return a === b;
}
