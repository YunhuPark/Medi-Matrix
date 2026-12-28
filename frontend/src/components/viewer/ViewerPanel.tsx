import { lazy, Suspense, useState } from 'react'
import { ThreeViewer } from './ThreeViewer'

// 단면 보기는 파일을 올린 사람만 쓰므로 그때 내려받는다.
const SliceViewer = lazy(() => import('./SliceViewer'))

interface ViewerPanelProps {
  sliceFile: File | null
  isDemoMode: boolean
  onLoadFailure?: () => void
}

export function ViewerPanel({ sliceFile, isDemoMode, onLoadFailure }: ViewerPanelProps) {
  const [view, setView] = useState<'model' | 'slices'>('model')
  const showSlices = view === 'slices' && sliceFile !== null

  return (
    <div className="viewer-panel">
      {/* 숨기기만 한다: 없애면 돌아올 때 서명 링크로 3D 모델을 다시 받아야 한다. */}
      <div className="viewer-panel-view" hidden={showSlices}><ThreeViewer onLoadFailure={onLoadFailure} /></div>
      {showSlices && (
        <div className="viewer-panel-view viewer-panel-slices">
          <Suspense fallback={<p className="slice-viewer-message" role="status">단면 뷰어를 불러오는 중…</p>}>
            <SliceViewer file={sliceFile} />
          </Suspense>
          <p className="slice-viewer-note">
            업로드한 파일의 단면(화면 왼쪽이 환자의 오른쪽) · 비임상 연구용{isDemoMode && ' · 3D 모델은 합성 데모라 이 영상의 분석 결과가 아닙니다'}
          </p>
        </div>
      )}
      {sliceFile && (
        <div className="viewer-switch" role="group" aria-label="영상 보기 방식">
          <button type="button" aria-pressed={!showSlices} onClick={() => setView('model')}>3D 모델</button>
          <button type="button" aria-pressed={showSlices} onClick={() => setView('slices')}>단면</button>
        </div>
      )}
    </div>
  )
}
