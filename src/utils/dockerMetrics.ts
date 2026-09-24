import type { DockerStat } from '@/types'

const units = {
  cpu_percent: 'percent', memory_usage: 'bytes',
  network_rx_speed: 'bytes_per_second', network_tx_speed: 'bytes_per_second',
  disk_read_speed: 'bytes_per_second', disk_write_speed: 'bytes_per_second',
} as const
type Metric = keyof typeof units

function finiteValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** Versioned values are authoritative; never fall back from stale/unknown data. */
export function dockerMetric(stat: DockerStat | undefined, name: Metric): number | null {
  if (!stat || stat.state !== 'running') return null
  if (stat.metricsSchemaVersion !== undefined) {
    if (stat.metricsSchemaVersion !== 1) return null
    const point = stat.metrics?.[name]
    if (!point || point.state !== 'ok' || point.unit !== units[name]) return null
    return finiteValue(point.value)
  }
  if (name === 'cpu_percent') {
    if (typeof stat.cpuPercent !== 'string') return null
    const match = stat.cpuPercent?.match(/^\s*(\d+(?:\.\d+)?)\s*%?\s*$/)
    return match ? finiteValue(Number(match[1])) : null
  }
  if (name === 'memory_usage') {
    if (typeof stat.memoryUsage !== 'string') return null
    const match = stat.memoryUsage?.split('/')[0]?.match(/^\s*(\d+(?:\.\d+)?)\s*([KMGT]?)(?:i?B)?\s*$/i)
    if (!match) return null
    const multiplier = 1024 ** Math.max(0, 'KMGT'.indexOf(match[2].toUpperCase()) + 1)
    return finiteValue(Number(match[1]) * (match[2] ? multiplier : 1))
  }
  const fields = { network_rx_speed: 'networkRxSpeed', network_tx_speed: 'networkTxSpeed', disk_read_speed: 'diskReadSpeed', disk_write_speed: 'diskWriteSpeed' } as const
  const value = finiteValue(stat[fields[name]])
  // Legacy LightPanel returned zero for both missing and real-zero samples.
  // Only the versioned contract can distinguish those cases.
  return value === 0 ? null : value
}

export function formatDockerMemory(value: number | null): string {
  if (value === null) return 'N/A'
  const power = value > 0 ? Math.max(0, Math.min(4, Math.floor(Math.log(value) / Math.log(1024)))) : 0
  return `${(value / 1024 ** power).toFixed(power ? 1 : 0)} ${['B', 'KB', 'MB', 'GB', 'TB'][power]}`
}
