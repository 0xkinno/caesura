const params = new URLSearchParams(location.search)
if (params.get('probe') === '1') {
  const { runProbe } = await import('./probe')
  await runProbe()
}
export {}
