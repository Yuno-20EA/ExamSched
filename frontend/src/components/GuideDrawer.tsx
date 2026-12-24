import { useEffect } from 'react'
import { ArrowRight, BookOpen, Info, Lightbulb, X } from 'lucide-react'

export type GuideTabKey = 'dashboard' | 'schedule' | 'rooms' | 'lookup'

interface Props {
  open: boolean
  onClose: () => void
  onNavigateTab: (tab: GuideTabKey) => void
}

const STEPS: Array<{
  step: string
  tab: GuideTabKey
  title: string
  description: string
  actionLabel: string
}> = [
  {
    step: 'Bước 1',
    tab: 'dashboard',
    title: 'Chọn dữ liệu mẫu hoặc tải tệp danh sách thi',
    description:
      'Nếu bạn mới dùng lần đầu, hãy bấm "Dùng thử bộ nhỏ (24 môn)" ở đầu trang để xem hệ thống chạy ngay. Hoặc chọn tệp Excel (.xlsx), CSV từ máy tính của bạn. Tùy chọn "Tự động che tên & mã cá nhân" được bật sẵn để bảo vệ thông tin sinh viên.',
    actionLabel: 'Mở Bước 1: Dữ liệu',
  },
  {
    step: 'Bước 2',
    tab: 'schedule',
    title: 'Xếp lịch thi & Chỉnh sửa linh hoạt',
    description:
      'Chọn cách xếp lịch (mặc định là "Tối ưu nhất — giảm thi sát giờ") rồi bấm "Bắt đầu xếp lịch thi". Bạn có thể bấm vào tên môn để khóa cố định vào ca đó, kéo thả sang ca khác, hoặc xử lý nhanh khi có ca thi bị hủy đột xuất.',
    actionLabel: 'Mở Bước 2: Lịch thi',
  },
  {
    step: 'Bước 3',
    tab: 'rooms',
    title: 'Chia phòng thi & Phân công giám thị',
    description:
      'Hệ thống tự động ghép từng môn vào phòng còn trống phù hợp sức chứa (ưu tiên phòng thuận tiện cho thí sinh cần hỗ trợ đặc biệt) và chia đều ca coi thi cho giảng viên sao cho công bằng, không trùng lịch.',
    actionLabel: 'Mở Bước 3: Phòng & Coi thi',
  },
  {
    step: 'Bước 4',
    tab: 'lookup',
    title: 'Tra cứu cá nhân & Tải bảng Excel / PDF',
    description:
      'Nhập mã sinh viên hoặc mã giảng viên để kiểm tra giờ thi, phòng thi cụ thể. Bạn có thể tải toàn bộ lịch thi dưới dạng Excel (.xlsx), báo cáo tổng hợp (.pdf) hoặc thẻ dự thi riêng cho từng sinh viên.',
    actionLabel: 'Mở Bước 4: Tra cứu & Xuất',
  },
]

export function GuideDrawer({ open, onClose, onNavigateTab }: Props) {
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
      <aside className="studio-glass relative z-10 flex h-full w-full max-w-md flex-col border-l border-hairline bg-canvas-soft/85 shadow-2xl">
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div className="flex items-start gap-2.5">
            <BookOpen
              className="mt-0.5 h-5 w-5 shrink-0 text-accent-primary"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <h2 id="guide-drawer-title" className="text-base font-semibold text-ink-primary">
                Hướng dẫn sử dụng nhanh
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Dành cho cán bộ đào tạo, giảng viên và sinh viên
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="inline-flex items-center gap-1 rounded-md border border-hairline px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-canvas-elevated hover:text-ink-primary whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Esc</span>
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm leading-relaxed">
          <div className="flex items-start gap-2.5 rounded-lg border border-hairline bg-canvas p-4 text-xs text-ink-secondary">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-accent-primary"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              Quy trình gồm <strong>4 bước từ trái sang phải</strong>. Khi bấm{' '}
              <strong>Dùng thử bộ nhỏ</strong> hoặc <strong>Dùng thử bộ lớn</strong>, hệ thống sẽ
              chạy mẫu cả 4 bước để bạn xem ngay kết quả mà không cần chuẩn bị tệp.
            </div>
          </div>

          <div className="space-y-4">
            {STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-lg border border-hairline bg-canvas-soft p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-accent-primary">
                    {item.step}
                  </span>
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
                </div>
                <h3 className="text-sm font-semibold text-ink-primary">{item.title}</h3>
                <p className="text-xs leading-relaxed text-ink-secondary">{item.description}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-hairline pt-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Lightbulb
                className="h-4 w-4 shrink-0 text-accent-warn"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Mẹo thao tác thường dùng</span>
            </h3>
            <ul className="space-y-2.5 text-xs text-ink-secondary">
              <li>
                <strong className="text-ink-primary">Khóa cố định ca thi:</strong> Ở Bước 2, bấm
                vào thẻ môn thi bất kỳ để giữ cố định môn đó trong ca hiện tại khi xếp lại lịch.
              </li>
              <li>
                <strong className="text-ink-primary">Đổi ca bằng kéo thả:</strong> Kéo tên môn thi
                từ cột ca này thả sang cột ca khác để chuyển lịch ngay lập tức.
              </li>
              <li>
                <strong className="text-ink-primary">Xử lý sự cố đột xuất:</strong> Nếu có phòng
                bị hỏng hoặc mất điện ở Ca 2, nhập số <code className="font-mono">2</code> vào ô
                sự cố để hệ thống tự chuyển môn sang ca trống sao cho ít sinh viên bị ảnh hưởng nhất.
              </li>
              <li>
                <strong className="text-ink-primary">Kiểm tra thông số chuyên sâu:</strong> Các
                chỉ số toán học và đồ thị kiểm định nằm gọn trong nút{' '}
                <em>"Xem chi tiết kỹ thuật"</em> ở cuối từng màn hình.
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  )
}
