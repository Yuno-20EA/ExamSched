import { useEffect } from 'react'
import { ArrowRight, BookOpen, GraduationCap, ShieldCheck, X } from 'lucide-react'

export type GuideTabKey = 'allocate' | 'conflicts' | 'rooms' | 'settings'

interface Props {
  open: boolean
  onClose: () => void
  isTeacher: boolean
  onOpenTeacherAuth: () => void
  onNavigateTab: (tab: GuideTabKey) => void
}

const TEACHER_STEPS: Array<{
  step: string
  tab: GuideTabKey
  title: string
  description: string
  actionLabel: string
}> = [
  {
    step: '1. Tự phân phòng',
    tab: 'allocate',
    title: 'Tải file lịch thi & sĩ số — tự chia phòng ngay',
    description:
      'Chỉ cần chọn file Excel hoặc CSV có cột Mã môn và Số sinh viên (có sẵn file mẫu tải về). Nhập số phòng và sức chứa mặc định nếu file chưa có danh sách phòng, sau đó bấm "Tự động xếp lịch & chia phòng". Kết quả đi kèm ngay Sơ đồ luồng phòng thi & Sức chứa.',
    actionLabel: 'Mở Tự phân phòng',
  },
  {
    step: '2. Lịch & Xung đột',
    tab: 'conflicts',
    title: 'Kiểm tra lịch thi, cặp trùng & giám thị',
    description:
      'Xem ma trận lịch thi theo ngày/ca, lọc cặp môn có chung sinh viên, kiểm tra ca trùng của giám thị ngay tại dòng, hoặc dời ca khẩn cấp khi có phòng gặp sự cố.',
    actionLabel: 'Mở Lịch & Xung đột',
  },
  {
    step: '3. Phòng 3D & Xuất',
    tab: 'rooms',
    title: 'Tùy chỉnh bàn ghế 3D & xuất Excel / PDF',
    description:
      'Mở mô phỏng phòng thi 3D để đánh dấu ghế ưu tiên hoặc khóa ghế, xuất toàn bộ lịch thi Excel/PDF và kiểm tra nhanh phiếu báo dự thi của sinh viên.',
    actionLabel: 'Mở Phòng 3D & Xuất',
  },
  {
    step: '4. Cài đặt',
    tab: 'settings',
    title: 'Xem tệp minh chứng & duyệt hồ sơ Giáo viên',
    description:
      'Mọi ảnh thẻ giảng viên hoặc giấy tờ minh chứng gửi từ Cổng Giáo viên đều hiển thị tại đây để bạn xem trực tiếp, duyệt cấp quyền hoặc thu hồi.',
    actionLabel: 'Mở Cài đặt',
  },
]

export function GuideDrawer({ open, onClose, isTeacher, onOpenTeacherAuth, onNavigateTab }: Props) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-drawer-title"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />
      <aside className="studio-glass relative z-10 flex h-full w-full max-w-md flex-col border-l border-hairline bg-canvas-soft/90 shadow-2xl">
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div className="flex items-start gap-2.5">
            <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <h2 id="guide-drawer-title" className="text-base font-semibold text-ink-primary">
                Hướng dẫn sử dụng ExamSched
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">Mô hình gọn nhẹ: Sinh viên &amp; Giáo viên</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="inline-flex items-center gap-1 rounded-md border border-hairline px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-canvas-elevated hover:text-ink-primary whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Esc</span>
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm leading-relaxed">
          {/* Student section */}
          <div className="space-y-2.5 rounded-xl border border-hairline bg-canvas/75 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <GraduationCap className="h-4 w-4 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
              <span>Dành cho Sinh viên</span>
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Chỉ cần nhập <strong>mã sinh viên</strong> ở màn hình chính để xem riêng ngày thi,
              giờ thi, số báo danh, thêm vào lịch điện thoại (`.ics`), tải phiếu báo (`.pdf`), hoặc
              mở sơ đồ 3D xem đúng ghế của mình. Mọi dữ liệu của thí sinh khác đều được ẩn hoàn
              toàn.
            </p>
          </div>

          {/* Teacher section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                <ShieldCheck className="h-4 w-4 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
                <span>Dành cho Giáo viên</span>
              </h3>
              {!isTeacher && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenTeacherAuth()
                  }}
                  className="text-xs font-semibold text-accent-primary hover:underline whitespace-nowrap"
                >
                  Xác thực ngay →
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Ở bản demo hiện tại, bạn có thể bấm <strong>Vào trải nghiệm ngay</strong> trong Cổng
              Giáo viên để ra vào tự do. Ngoài ra vẫn có đủ 3 lựa chọn xác minh:{' '}
              <strong>Đăng nhập Google</strong>, <strong>Ảnh / PDF thẻ giảng viên</strong> và{' '}
              <strong>Minh chứng khác</strong>.
            </p>

            <div className="space-y-3">
              {TEACHER_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="space-y-1.5 rounded-xl border border-hairline bg-canvas/75 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-accent-primary">
                      {item.step}
                    </span>
                    {isTeacher && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateTab(item.tab)
                          onClose()
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>{item.actionLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <h4 className="text-sm font-semibold text-ink-primary">{item.title}</h4>
                  <p className="text-xs leading-relaxed text-ink-secondary">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  )
}
