import { usePostHog } from '@posthog/react'
import type { ExportFormat } from 'meshfix-wasm'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getFileSizeBucket } from '../lib/analytics'
import { brokenLayerCount, MeshRepairSession, openEdgeCount, type RepairedMesh } from '../lib/mesh-repair'

export function useMeshRepair() {
  const posthog = usePostHog()
  const session = useRef<MeshRepairSession | undefined>(undefined)
  const [processing, setProcessing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string>()
  const [result, setResult] = useState<RepairedMesh>()

  const closeSession = useCallback(() => {
    session.current?.dispose()
    session.current = undefined
  }, [])

  useEffect(() => closeSession, [closeSession])

  const repairFile = useCallback(
    async (file: File) => {
      closeSession()
      setResult(undefined)
      setProcessing(true)
      setError(undefined)
      setProgress(0)
      setStatus('Loading repair engine…')
      const fileProperties = { file_extension: file.name.split('.').pop()?.toLowerCase(), file_size_bucket: getFileSizeBucket(file.size) }
      try {
        session.current = await MeshRepairSession.start()
        const repaired = await session.current.repair(file, (percent, message) => {
          setProgress(percent)
          setStatus(message)
        })
        posthog?.capture('mesh_repaired', {
          ...fileProperties,
          processing_time_ms: repaired.durationMs,
          face_count: repaired.before.analysis.faceCount,
          open_edges_before: openEdgeCount(repaired.before),
          open_edges_after: openEdgeCount(repaired.after),
          broken_layers_before: brokenLayerCount(repaired.before),
          broken_layers_after: brokenLayerCount(repaired.after),
        })
        setResult(repaired)
      } catch (cause) {
        closeSession()
        const message = cause instanceof Error ? cause.message : 'Unknown error'
        posthog?.capture('mesh_repair_failed', { ...fileProperties, error_message: message })
        setError(message)
      } finally {
        setProcessing(false)
      }
    },
    [closeSession, posthog],
  )

  const download = useCallback(
    async (format: ExportFormat) => {
      if (!session.current || !result) return
      posthog?.capture('mesh_downloaded', { format })
      const url = URL.createObjectURL(await session.current.export(format))
      const link = document.createElement('a')
      link.download = `${result.filename.replace(/\.[^/.]+$/, '')}-repaired.${format}`
      link.href = url
      link.click()
      // Safari starts the download after `click()` returns, so the URL has to outlive it.
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
    [posthog, result],
  )

  return { processing, progress, status, error, result, repairFile, download }
}
