import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ViewerPanel } from '../components/viewer/ViewerPanel'

vi.mock('../components/viewer/ThreeViewer', () => ({ ThreeViewer: () => <div data-testid="three-viewer" /> }))
vi.mock('../components/viewer/SliceViewer', () => ({
  default: ({ file }: { file: File }) => <div data-testid="slice-viewer">{file.name}</div>,
}))

const nifti = new File(['x'], 'brain.nii.gz')

describe('ViewerPanel', () => {
  it('NIfTI 파일이 없으면 3D 모델만 보인다', () => {
    render(<ViewerPanel sliceFile={null} isDemoMode />)
    expect(screen.getByTestId('three-viewer')).toBeVisible()
    expect(screen.queryByRole('button', { name: '단면' })).toBeNull()
  })

  it('단면으로 바꿔도 3D 모델을 없애지 않고, 데모 3D가 분석 결과가 아님을 알린다', async () => {
    render(<ViewerPanel sliceFile={nifti} isDemoMode />)
    fireEvent.click(screen.getByRole('button', { name: '단면' }))
    expect(await screen.findByTestId('slice-viewer')).toHaveTextContent('brain.nii.gz')
    expect(screen.getByTestId('three-viewer')).not.toBeVisible()
    expect(screen.getByText(/분석 결과가 아닙니다/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '3D 모델' }))
    expect(screen.getByTestId('three-viewer')).toBeVisible()
    expect(screen.queryByTestId('slice-viewer')).toBeNull()
  })

  it('새 Case로 파일이 비워지면 3D 모델로 돌아온다', () => {
    const { rerender } = render(<ViewerPanel sliceFile={nifti} isDemoMode={false} />)
    fireEvent.click(screen.getByRole('button', { name: '단면' }))
    rerender(<ViewerPanel sliceFile={null} isDemoMode={false} />)
    expect(screen.getByTestId('three-viewer')).toBeVisible()
  })
})
