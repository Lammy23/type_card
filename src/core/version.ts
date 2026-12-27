/** The version a release's tag stands for, such as `0.1.2` for `v0.1.2`. Null for a tag that is not three numbers. */
export function versionOf(tag: string): string | null {
  return /^v?(\d+\.\d+\.\d+)$/.exec(tag)?.[1] ?? null
}

/** Whether one version of three numbers comes after another. */
export function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((each) => each.split('.').map(Number))
  const differs = a.findIndex((part, index) => part !== b[index])
  return differs !== -1 && a[differs] > b[differs]
}
