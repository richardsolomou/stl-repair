import { usePostHog } from '@posthog/react'
import { useDropzone } from 'react-dropzone'
import { useMeshRepair } from '../hooks/use-mesh-repair'
import { getFileSizeBucket } from '../lib/analytics'
import { Layout } from './layout'
import { ResultsView } from './results-view'
import { UploadZone } from './upload-zone'

/** The whole page is the drop target, so a new file can be dropped at any point, including over a result. */
export function StlRepairer() {
  const posthog = usePostHog()
  const { processing, progress, status, error, result, repairFile, download } = useMeshRepair()

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop: ([file]) => {
      if (!file) return
      posthog?.capture('mesh_uploaded', {
        file_size_bytes: file.size,
        file_size_bucket: getFileSizeBucket(file.size),
        upload_method: isDragActive ? 'drag_drop' : 'file_picker',
        replaced_result: Boolean(result),
      })
      void repairFile(file)
    },
    onDropRejected: ([rejection]) => {
      if (!rejection) return
      posthog?.capture('upload_rejected', {
        error_code: rejection.errors[0]?.code,
        file_size_bytes: rejection.file.size,
        file_size_bucket: getFileSizeBucket(rejection.file.size),
      })
    },
    // Browsers give mesh files no consistent MIME type, so match on the extension alone.
    accept: { 'application/octet-stream': ['.stl', '.obj', '.ply', '.off'] },
    disabled: processing,
    multiple: false,
    noClick: true,
    noKeyboard: true,
  })

  return (
    <div {...getRootProps({ className: 'relative min-h-dvh' })}>
      <input {...getInputProps()} />
      <Layout>
        {result ? (
          <ResultsView onBrowse={open} onDownload={download} processing={processing} result={result} />
        ) : (
          <UploadZone
            error={error}
            isDragActive={isDragActive}
            onBrowse={open}
            processing={processing}
            progress={progress}
            status={status}
          />
        )}
      </Layout>
      {isDragActive && result && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-sm">
          <p className="rounded-lg border-2 border-zinc-100 border-dashed px-10 py-8 font-bold text-2xl text-zinc-100">
            Drop to repair this file instead
          </p>
        </div>
      )}
    </div>
  )
}
