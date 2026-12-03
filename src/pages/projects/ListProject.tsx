import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search,
  Filter,
  Plus,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Building2,
  Home,
  Image as ImageIcon,
  X,
  SlidersHorizontal,
  Loader2,
  RefreshCw,
  ArrowUpDown
} from 'lucide-react'
import api from '../../lib/axios'
import { getApiErrorMessage } from '../../lib/errors'

// ── Types ──────────────────────────────────────────────────────────────
import type { PaginationMeta } from '../../types/common'
import type { ProjectRead, Project } from '../../types/project/list'
import { usePropertyTypes } from '../../hooks/usePropertyTypes'

// ── Constants ──────────────────────────────────────────────────────────

const ITEMS_PER_PAGE = 20
const SEARCH_DEBOUNCE_MS = 400

// ── Helpers ────────────────────────────────────────────────────────────

function mapApiToProject(item: ProjectRead): Project {
  const d = item.data || {}
  return {
    id: item._id || item.keyId || '',
    code: item.keyId || d.info?.code || '-',
    name: d.info?.title_th || d.info?.title_en || '-',
    type:
      Array.isArray(d.property_type) && d.property_type.length
        ? d.property_type
            .map((p) => p?.title_th)
            .filter(Boolean)
            .join(', ')
        : '-',
    saleStatus: d.general?.status || '-',
    image: d.images?.main?.thumbnail || d.images?.main?.url || '',
    province: d.address?.province_th || '-',
    published:
      typeof d.published === 'number' ? d.published : d.published ? 1 : 0
  }
}

// ── Sub-components ─────────────────────────────────────────────────────

// สถานะการขาย — แสดงค่าจาก general.status (เช่น on-sale)
function SaleStatusBadge({ status }: { status: string }) {
  const cfg: Record<
    string,
    { label: string; bg: string; text: string; dot: string }
  > = {
    'on-sale': {
      label: 'เปิดขาย',
      bg: 'bg-emerald-50',
      text: 'text-emerald-700',
      dot: 'bg-emerald-500'
    },
    'sold-out': {
      label: 'ปิดการขาย',
      bg: 'bg-rose-50',
      text: 'text-rose-700',
      dot: 'bg-rose-500'
    },
    presale: {
      label: 'พรีเซล',
      bg: 'bg-amber-50',
      text: 'text-amber-700',
      dot: 'bg-amber-500'
    }
  }
  const key = status?.toLowerCase().trim()
  const c = cfg[key] || {
    label: status || '-',
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    dot: 'bg-slate-400'
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${c.bg} ${c.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  )
}

// สถานะการเผยแพร่ — published: 0 = offline, อื่น ๆ = online
// สถานะการเผยแพร่ — toggle: published 0 = ออฟไลน์, 1 = ออนไลน์
function PublishToggle({
  published,
  pending,
  onToggle
}: {
  published: number
  pending: boolean
  onToggle: () => void
}) {
  const isOnline = published !== 0
  return (
    <button
      type='button'
      disabled={pending}
      onClick={onToggle}
      title={isOnline ? 'คลิกเพื่อปิด (ออฟไลน์)' : 'คลิกเพื่อเปิด (ออนไลน์)'}
      className='inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-wait'
    >
      <span
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
          isOnline ? 'bg-emerald-500' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
            isOnline ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span
        className={`text-xs font-medium ${
          isOnline ? 'text-emerald-700' : 'text-slate-500'
        }`}
      >
        {pending ? 'กำลังบันทึก...' : isOnline ? 'ออนไลน์' : 'ออฟไลน์'}
      </span>
    </button>
  )
}

// ── Main Component ─────────────────────────────────────────────────────

export default function ListProject() {
  const navigate = useNavigate()
  const { propertyTypes, isLoading: isLoadingTypes } = usePropertyTypes()

  // Server-side state
  const [projects, setProjects] = useState<Project[]>([])
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ITEMS_PER_PAGE,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  // Query params — these drive the API call
  const [searchInput, setSearchInput] = useState('') // what user types (instant)
  const [searchQuery, setSearchQuery] = useState('') // debounced value sent to API
  const [selectedType, setSelectedType] = useState('ทั้งหมด')
  const [selectedStatus, setSelectedStatus] = useState('ทั้งหมด') // ทั้งหมด | ออนไลน์ | ออฟไลน์ | ลบ
  const [sortBy, setSortBy] = useState<'created' | 'updated'>('created') // สร้างล่าสุด | อัปเดตล่าสุด
  const [currentPage, setCurrentPage] = useState(1)
  const [showFilters, setShowFilters] = useState(false)

  // ── Debounce search ──────────────────────────────────────────────────
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const handleSearchChange = (value: string) => {
    setSearchInput(value)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const q = value.trim()
      // ค้นหาเมื่อพิมพ์ > 2 ตัวอักษร (น้อยกว่านั้น = ไม่กรอง)
      setSearchQuery(q.length > 2 ? q : '')
      setCurrentPage(1)
    }, SEARCH_DEBOUNCE_MS)
  }

  // ── Fetch from API (server-side pagination + search + filter) ────────
  const fetchProjects = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const params: Record<string, string | number> = {
        page: currentPage,
        limit: ITEMS_PER_PAGE,
        // เรียงล่าสุดก่อนเสมอ (created ล่าสุด หรือ updated ล่าสุด)
        sortBy,
        order: 'desc'
      }
      if (searchQuery.trim()) params.search = searchQuery.trim()
      if (selectedType !== 'ทั้งหมด') params.propertyType = selectedType
      if (selectedStatus === 'ออนไลน์') params.publishStatus = 'online'
      else if (selectedStatus === 'ออฟไลน์') params.publishStatus = 'offline'
      else if (selectedStatus === 'ลบ') params.deleted = 'true'

      const { data: res } = await api.get('/projectread/list', { params })

      const list: ProjectRead[] = res.data || []
      setProjects(list.map(mapApiToProject))
      setPagination(
        res.pagination || {
          page: currentPage,
          limit: ITEMS_PER_PAGE,
          total: list.length,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false
        }
      )
    } catch (err) {
      console.error('Failed to fetch projects:', err)
      setError(getApiErrorMessage(err, 'ไม่สามารถโหลดข้อมูลได้'))
    } finally {
      setIsLoading(false)
    }
  }, [currentPage, searchQuery, selectedType, selectedStatus, sortBy])

  // Re-fetch whenever query params change
  useEffect(() => {
    fetchProjects()
  }, [fetchProjects])

  // ── Derived ──────────────────────────────────────────────────────────
  const activeFilterCount =
    (selectedType !== 'ทั้งหมด' ? 1 : 0) +
    (selectedStatus !== 'ทั้งหมด' ? 1 : 0)

  const clearFilters = () => {
    setSelectedType('ทั้งหมด')
    setSelectedStatus('ทั้งหมด')
    setSearchInput('')
    setSearchQuery('')
    setCurrentPage(1)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('คุณต้องการลบโครงการนี้ใช่หรือไม่?')) return
    try {
      await api.delete(`/projectread/delete/${id}`)
      fetchProjects() // re-fetch to stay in sync with server
    } catch (err) {
      alert(getApiErrorMessage(err, 'ลบไม่สำเร็จ'))
    }
  }

  // เปลี่ยนสถานะเผยแพร่ (toggle) — ยืนยันก่อนส่ง PATCH /projectread/status/:id
  const handleToggleStatus = async (project: Project) => {
    const next: 0 | 1 = project.published === 0 ? 1 : 0
    const label = next === 1 ? 'ออนไลน์' : 'ออฟไลน์'
    if (
      !confirm(
        `ต้องการเปลี่ยนสถานะโครงการ "${project.name}" เป็น ${label} ใช่หรือไม่?`
      )
    )
      return

    setTogglingId(project.id)
    try {
      await api.patch(`/projectread/status/${project.id}`, { published: next })
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, published: next } : p))
      )
    } catch (err) {
      alert(getApiErrorMessage(err, 'เปลี่ยนสถานะไม่สำเร็จ'))
    } finally {
      setTogglingId(null)
    }
  }

  // ── Pagination helpers ───────────────────────────────────────────────
  const { page, totalPages, total, hasNextPage, hasPrevPage } = pagination
  const startItem = total === 0 ? 0 : (page - 1) * ITEMS_PER_PAGE + 1
  const endItem = Math.min(page * ITEMS_PER_PAGE, total)

  const maxButtons = 5
  const pageNumbers: number[] = []
  if (totalPages <= maxButtons) {
    for (let i = 1; i <= totalPages; i++) pageNumbers.push(i)
  } else {
    let start = Math.max(1, page - Math.floor(maxButtons / 2))
    const end = Math.min(totalPages, start + maxButtons - 1)
    if (end - start < maxButtons - 1) start = Math.max(1, end - maxButtons + 1)
    for (let i = start; i <= end; i++) pageNumbers.push(i)
  }

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading && projects.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-32 gap-4'>
        <Loader2 className='w-10 h-10 text-blue-600 animate-spin' />
        <p className='text-slate-500 text-sm'>กำลังโหลดข้อมูลโครงการ...</p>
      </div>
    )
  }

  // ── Error state ──────────────────────────────────────────────────────
  if (error && projects.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-32 gap-4'>
        <div className='w-16 h-16 rounded-2xl bg-red-50 flex items-center justify-center'>
          <X className='w-8 h-8 text-red-400' />
        </div>
        <p className='text-slate-700 font-medium'>เกิดข้อผิดพลาด</p>
        <p className='text-slate-500 text-sm'>{error}</p>
        <button
          onClick={fetchProjects}
          className='mt-2 inline-flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer'
        >
          <RefreshCw className='w-4 h-4' /> ลองใหม่
        </button>
      </div>
    )
  }

  // ── Render ───────────────────────────────────────────────────────────
  return (
    <div className='space-y-6'>
      {/* Header */}
      <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4'>
        <div>
          <h1 className='text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight'>
            รายการโครงการ
          </h1>
          <p className='text-slate-500 mt-1 text-sm'>
            จัดการข้อมูลโครงการทั้งหมด ({total.toLocaleString()} โครงการ)
          </p>
        </div>
        <div className='flex gap-2'>
          <button
            onClick={fetchProjects}
            disabled={isLoading}
            className='inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-all cursor-pointer disabled:opacity-50'
          >
            <RefreshCw
              className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`}
            />{' '}
            รีเฟรช
          </button>
          <button
            onClick={() => navigate('/create-project')}
            className='inline-flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-5 py-2.5 rounded-xl font-semibold text-sm hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all active:scale-[0.97] cursor-pointer'
          >
            <Plus className='w-4 h-4' /> สร้างโครงการใหม่
          </button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className='bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4'>
        <div className='flex flex-col sm:flex-row gap-3'>
          <div className='relative flex-1'>
            <Search className='absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400' />
            <input
              type='text'
              placeholder='ค้นหา KeyID, ชื่อโครงการ, รหัส, ผู้พัฒนา...'
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              className='w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all text-sm placeholder:text-slate-400'
            />
            {searchInput && (
              <button
                onClick={() => {
                  setSearchInput('')
                  setSearchQuery('')
                  setCurrentPage(1)
                }}
                className='absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors'
              >
                <X className='w-3.5 h-3.5' />
              </button>
            )}
          </div>
          <div className='relative'>
            <ArrowUpDown className='absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none' />
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'created' | 'updated')
                setCurrentPage(1)
              }}
              title='เรียงลำดับ'
              className="h-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-600 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20fill%3D%22none%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20stroke%3D%22%236b7280%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%221.5%22%20d%3D%22m6%208%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem_1.25rem] bg-[right_0.5rem_center] bg-no-repeat"
            >
              <option value='created'>สร้างล่าสุด</option>
              <option value='updated'>อัปเดตล่าสุด</option>
            </select>
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all cursor-pointer ${showFilters || activeFilterCount > 0 ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            <SlidersHorizontal className='w-4 h-4' /> ตัวกรอง
            {activeFilterCount > 0 && (
              <span className='bg-blue-600 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold'>
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Expandable Filters */}
        <div
          className={`overflow-hidden transition-all duration-300 ease-in-out ${showFilters ? 'max-h-40 opacity-100 mt-4' : 'max-h-0 opacity-0'}`}
        >
          <div className='flex flex-col sm:flex-row gap-4 pt-4 border-t border-slate-100'>
            <div className='flex-1'>
              <label className='block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5'>
                <Filter className='w-3 h-3 inline mr-1' />
                ประเภทโครงการ
              </label>
              <select
                value={selectedType}
                onChange={(e) => {
                  setSelectedType(e.target.value)
                  setCurrentPage(1)
                }}
                disabled={isLoadingTypes}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all bg-white appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20fill%3D%22none%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20stroke%3D%22%236b7280%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%221.5%22%20d%3D%22m6%208%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem_1.25rem] bg-[right_0.5rem_center] bg-no-repeat disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value='ทั้งหมด'>ทั้งหมด</option>
                {propertyTypes.map((type) => (
                  <option key={type.id} value={type.name_th}>
                    {type.name_th}
                  </option>
                ))}
              </select>
            </div>
            <div className='flex-1'>
              <label className='block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5'>
                <Filter className='w-3 h-3 inline mr-1' />
                สถานะ
              </label>
              <select
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value)
                  setCurrentPage(1)
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all bg-white appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20fill%3D%22none%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20stroke%3D%22%236b7280%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%221.5%22%20d%3D%22m6%208%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem_1.25rem] bg-[right_0.5rem_center] bg-no-repeat"
              >
                <option value='ทั้งหมด'>ทั้งหมด</option>
                <option value='ออนไลน์'>ออนไลน์</option>
                <option value='ออฟไลน์'>ออฟไลน์</option>
                <option value='ลบ'>ลบ</option>
              </select>
            </div>
            {activeFilterCount > 0 && (
              <div className='flex items-end'>
                <button
                  onClick={clearFilters}
                  className='inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 transition-colors font-medium cursor-pointer'
                >
                  <X className='w-3.5 h-3.5' /> ล้างตัวกรอง
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className='bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden relative'>
        {/* Inline loading overlay */}
        {isLoading && projects.length > 0 && (
          <div className='absolute inset-0 bg-white/60 backdrop-blur-[1px] z-10 flex items-center justify-center'>
            <Loader2 className='w-8 h-8 text-blue-600 animate-spin' />
          </div>
        )}

        <div className='overflow-x-auto'>
          <table className='w-full'>
            <thead>
              <tr className='border-b border-slate-100'>
                <th className='text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  รูปภาพ
                </th>
                <th className='text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  รหัส
                </th>
                <th className='text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  ชื่อโครงการ
                </th>
                <th className='text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  ประเภท
                </th>
                <th className='text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  สถานะการขาย
                </th>
                <th className='text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  สถานะ
                </th>
                <th className='text-center text-xs font-semibold text-slate-500 uppercase tracking-wider px-6 py-4'>
                  จัดการ
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-slate-50'>
              {projects.length === 0 ? (
                <tr>
                  <td colSpan={7} className='text-center py-16'>
                    <div className='flex flex-col items-center gap-3'>
                      <div className='w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center'>
                        <Building2 className='w-8 h-8 text-slate-300' />
                      </div>
                      <p className='text-slate-500 font-medium'>ไม่พบโครงการ</p>
                      <p className='text-slate-400 text-sm mt-1'>
                        ลองเปลี่ยนคำค้นหาหรือตัวกรอง
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                projects.map((project) => (
                  <tr
                    key={project.id}
                    className='group hover:bg-blue-50/30 transition-colors duration-150'
                  >
                    <td className='px-6 py-3'>
                      <div className='w-16 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200/60 shadow-sm group-hover:shadow-md transition-shadow'>
                        {project.image ? (
                          <img
                            src={project.image}
                            alt={project.name}
                            className='w-full h-full object-cover'
                            loading='lazy'
                          />
                        ) : (
                          <div className='w-full h-full flex items-center justify-center'>
                            <ImageIcon className='w-5 h-5 text-slate-300' />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className='px-6 py-3'>
                      <span className='inline-flex items-center px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg text-xs font-mono font-semibold tracking-wide'>
                        {project.code}
                      </span>
                    </td>
                    <td className='px-6 py-3'>
                      <p className='text-sm font-semibold text-slate-800 group-hover:text-blue-700 transition-colors'>
                        {project.name}
                      </p>
                      <p className='text-xs text-slate-400 mt-0.5'>
                        {project.province}
                      </p>
                    </td>
                    <td className='px-6 py-3'>
                      <span className='inline-flex items-center gap-1.5 text-sm text-slate-600'>
                        <Building2 className='w-3.5 h-3.5 text-slate-400' />
                        {project.type}
                      </span>
                    </td>
                    <td className='px-6 py-3'>
                      <SaleStatusBadge status={project.saleStatus} />
                    </td>
                    <td className='px-6 py-3'>
                      <PublishToggle
                        published={project.published}
                        pending={togglingId === project.id}
                        onToggle={() => handleToggleStatus(project)}
                      />
                    </td>
                    <td className='px-6 py-3'>
                      <div className='flex items-center justify-center gap-1'>
                        <button
                          title='สร้างแบบบ้าน (Unit Type)'
                          onClick={() =>
                            navigate(`/create-unittype/${project.id}`)
                          }
                          className='p-2 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition-all cursor-pointer'
                        >
                          <Home className='w-4 h-4' />
                        </button>
                        <button
                          title='แก้ไข'
                          onClick={() =>
                            navigate(`/edit-project/${project.id}`)
                          }
                          className='p-2 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-all cursor-pointer'
                        >
                          <Pencil className='w-4 h-4' />
                        </button>
                        <button
                          title='ลบ'
                          onClick={() => handleDelete(project.id)}
                          className='p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all cursor-pointer'
                        >
                          <Trash2 className='w-4 h-4' />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className='flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/50'>
            <p className='text-xs text-slate-500'>
              แสดง{' '}
              <span className='font-semibold text-slate-700'>
                {startItem.toLocaleString()}
              </span>{' '}
              –{' '}
              <span className='font-semibold text-slate-700'>
                {endItem.toLocaleString()}
              </span>{' '}
              จาก{' '}
              <span className='font-semibold text-slate-700'>
                {total.toLocaleString()}
              </span>{' '}
              โครงการ
            </p>
            <div className='flex items-center gap-1'>
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={!hasPrevPage}
                className='p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer'
              >
                <ChevronLeft className='w-4 h-4' />
              </button>
              {pageNumbers[0] > 1 && (
                <>
                  <button
                    onClick={() => setCurrentPage(1)}
                    className='w-9 h-9 rounded-lg text-sm font-medium text-slate-600 hover:bg-white hover:shadow-sm border border-transparent hover:border-slate-200 transition-all cursor-pointer'
                  >
                    1
                  </button>
                  {pageNumbers[0] > 2 && (
                    <span className='text-slate-400 text-sm px-1'>…</span>
                  )}
                </>
              )}
              {pageNumbers.map((p) => (
                <button
                  key={p}
                  onClick={() => setCurrentPage(p)}
                  className={`w-9 h-9 rounded-lg text-sm font-medium transition-all cursor-pointer ${p === page ? 'bg-blue-600 text-white shadow-md shadow-blue-200' : 'text-slate-600 hover:bg-white hover:shadow-sm border border-transparent hover:border-slate-200'}`}
                >
                  {p}
                </button>
              ))}
              {pageNumbers[pageNumbers.length - 1] < totalPages && (
                <>
                  {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
                    <span className='text-slate-400 text-sm px-1'>…</span>
                  )}
                  <button
                    onClick={() => setCurrentPage(totalPages)}
                    className='w-9 h-9 rounded-lg text-sm font-medium text-slate-600 hover:bg-white hover:shadow-sm border border-transparent hover:border-slate-200 transition-all cursor-pointer'
                  >
                    {totalPages}
                  </button>
                </>
              )}
              <button
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={!hasNextPage}
                className='p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer'
              >
                <ChevronRight className='w-4 h-4' />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
