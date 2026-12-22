import { Progress } from '@ras-sh/ui/progress'
import { cn } from '@ras-sh/ui/utils'
import { Upload } from 'lucide-react'

type UploadZoneProps = {
  onBrowse: () => void
  isDragActive: boolean
  processing: boolean
  progress: number
  status: string
  error?: string | undefined
}

export function UploadZone({ onBrowse, isDragActive, processing, progress, status, error }: UploadZoneProps) {
  return (
    <div className="space-y-6">
      <button
        className={cn(
          'relative mx-auto block w-full cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors sm:p-24',
          isDragActive ? 'border-zinc-100 bg-zinc-900/50' : 'border-zinc-700 hover:border-zinc-600 hover:bg-zinc-900/30',
          processing ? 'pointer-events-none opacity-50' : '',
        )}
        disabled={processing}
        onClick={onBrowse}
        type="button"
      >
        <div className="space-y-6">
          <Upload className="mx-auto h-16 w-16 text-zinc-500" />
          <div>
            <h2 className="mb-2 font-bold text-2xl text-zinc-100">
              {processing ? 'Repairing mesh…' : isDragActive ? 'Drop mesh here' : 'Drop mesh anywhere or click to select'}
            </h2>
            <p className="text-lg text-zinc-400">Supports binary and ASCII STL, plus OBJ, PLY, and OFF files</p>
            {!processing && <p className="mt-3 text-sm text-zinc-500">Your file never leaves this device</p>}
          </div>
        </div>
      </button>

      {error && !processing && (
        <p className="text-center text-red-400" role="alert">
          Couldn't repair that file: {error}
        </p>
      )}

      {processing && (
        <div className="mx-auto w-full max-w-md">
          <div className="mb-2 flex items-center justify-between text-sm text-zinc-300">
            <span>{status || 'Repairing…'}</span>
            <span className="font-mono text-zinc-400">{progress}%</span>
          </div>
          <Progress className="h-2 w-full" value={progress} />
        </div>
      )}
    </div>
  )
}
