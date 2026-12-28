import { useEffect, useRef, useState } from 'react'
import NiiVue from '@niivue/niivue/webgl2'

const SLICE_TYPE_MULTIPLANAR = 3
const SHOW_RENDER_NEVER = 0

interface SliceViewerProps {
  file: File
}

/** 업로드한 NIfTI를 브라우저 안에서만 읽어 축상·관상·시상 단면으로 보여 준다. 서버로 다시 보내지 않는다. */
export default function SliceViewer({ file }: SliceViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    const viewer = new NiiVue({
      backgroundColor: [0.02, 0.03, 0.06, 1],
      sliceType: SLICE_TYPE_MULTIPLANAR,
      showRender: SHOW_RENDER_NEVER, // 빈 칸에 영상 자체의 3D가 나오면 합성 데모 3D 모델과 헷갈리고, 얼굴 윤곽도 드러난다
      isRadiological: true, // 병원 판독 화면과 같은 방향: 환자의 오른쪽이 화면 왼쪽
      isDragDropEnabled: false, // 끌어다 놓은 파일이 Case와 무관하게 화면만 바꾸지 않게 한다
    })
    setStatus('loading')
    const load = async () => {
      await viewer.attachToCanvas(canvas)
      if (cancelled) return
      await viewer.loadVolumes([{ url: file, name: file.name }])
    }
    load()
      .then(() => { if (!cancelled) setStatus('ready') })
      .catch(() => { if (!cancelled) setStatus('error') })
    return () => {
      cancelled = true
      viewer.destroy()
    }
  }, [file])

  return (
    <div className="slice-viewer" data-status={status}>
      <canvas ref={canvasRef} aria-label={`${file.name} 단면 영상. 누르거나 끌어서 위치를 옮깁니다.`} />
      {status === 'loading' && <p className="slice-viewer-message" role="status">단면을 읽는 중…</p>}
      {status === 'error' && (
        <p className="slice-viewer-message" role="alert">이 파일의 단면을 표시할 수 없습니다. 파일이 손상됐거나 브라우저가 WebGL2를 지원하지 않습니다.</p>
      )}
    </div>
  )
}
