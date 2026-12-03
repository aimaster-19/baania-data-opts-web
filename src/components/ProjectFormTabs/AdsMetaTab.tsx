import React from 'react'
import { Sparkles } from 'lucide-react'
import { type ProjectTabProps } from '../../types/project/form'
import { ProjectInput } from './FormHelpers'

const textareaClass =
  'w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all placeholder:text-slate-400 text-sm resize-y'

export const AdsMetaTab: React.FC<ProjectTabProps> = ({
  formData,
  handleInputChange,
  setFormData
}) => {
  // ── สร้าง SEO อัตโนมัติจากข้อมูลในฟอร์ม ──
  const buildMetaKeywords = () => {
    const typeNames = Array.isArray(formData.property_type)
      ? formData.property_type.map((t) => t.title_th)
      : []
    const parts = [
      formData.title_th,
      formData.title_en,
      ...typeNames,
      formData.developer?.display_name || formData.developer?.title_th,
      formData.province_th,
      formData.district_th,
      formData.subdistrict_th
    ]
    return Array.from(
      new Set(parts.map((x) => (x || '').toString().trim()).filter(Boolean))
    ).join(', ')
  }

  const buildMetaDescription = () => {
    const typeNames = Array.isArray(formData.property_type)
      ? formData.property_type
          .map((t) => t.title_th)
          .filter(Boolean)
          .join('/')
      : ''
    const name = formData.title_th || formData.title_en || 'โครงการ'
    const type = typeNames ? `${typeNames} ` : ''
    const locParts = [
      formData.subdistrict_th ? `ต.${formData.subdistrict_th}` : '',
      formData.district_th ? `อ.${formData.district_th}` : '',
      formData.province_th ? `จ.${formData.province_th}` : ''
    ].filter(Boolean)
    const loc = locParts.length ? ` ${locParts.join(' ')}` : ''
    const price =
      Number(formData.price_start) > 0
        ? ` เริ่มต้น ${Number(formData.price_start).toLocaleString()} บาท`
        : ''
    const dev =
      formData.developer?.display_name || formData.developer?.title_th
        ? ` โดย${formData.developer.display_name || formData.developer.title_th}`
        : ''
    const text = `${type}${name}${loc}${price}${dev}`
      .replace(/\s+/g, ' ')
      .trim()
    return text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text
  }

  const generateKeywords = () =>
    setFormData((prev) => ({ ...prev, meta_keywords: buildMetaKeywords() }))
  const generateDescription = () =>
    setFormData((prev) => ({
      ...prev,
      meta_description: buildMetaDescription()
    }))

  return (
    <div className='space-y-6 animate-in fade-in'>
      <div className='flex items-center justify-between border-b pb-2'>
        <h2 className='text-lg font-bold text-slate-800'>การทำ SEO บนเว็บ</h2>
        <button
          type='button'
          onClick={() => {
            generateKeywords()
            generateDescription()
          }}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-medium hover:bg-violet-700 transition-colors'
        >
          <Sparkles className='w-3.5 h-3.5' />
          สร้างทั้งคู่อัตโนมัติ
        </button>
      </div>

      <div>
        <div className='flex items-center justify-between mb-1.5'>
          <label className='block text-sm font-semibold text-slate-700'>
            Keywords (Meta Keywords)
          </label>
          <button
            type='button'
            onClick={generateKeywords}
            className='inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-700'
          >
            <Sparkles className='w-3.5 h-3.5' />
            สร้างอัตโนมัติ
          </button>
        </div>
        <textarea
          name='meta_keywords'
          value={formData.meta_keywords}
          onChange={handleInputChange}
          placeholder='บ้านจัดสรร, ทาวน์โฮม, ปทุมธานี'
          rows={2}
          className={textareaClass}
        />
      </div>

      <div>
        <div className='flex items-center justify-between mb-1.5'>
          <label className='block text-sm font-semibold text-slate-700'>
            Description (Meta Description)
          </label>
          <button
            type='button'
            onClick={generateDescription}
            className='inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-700'
          >
            <Sparkles className='w-3.5 h-3.5' />
            สร้างอัตโนมัติ
          </button>
        </div>
        <textarea
          name='meta_description'
          value={formData.meta_description}
          onChange={handleInputChange}
          placeholder='คำอธิบายโครงการแบบย่อสำหรับ Google Search'
          rows={2}
          className={textareaClass}
        />
      </div>

      <h2 className='text-lg font-bold text-slate-800 border-b pb-2 mt-6'>
        การยิงโฆษณา (Ads Retargeting)
      </h2>
      <div className='grid grid-cols-1 md:grid-cols-2 gap-5'>
        <ProjectInput
          label='Google Content Type'
          name='retarget_google'
          formData={formData}
          handleInputChange={handleInputChange}
        />
        <ProjectInput
          label='Facebook Content Type'
          name='retarget_facebook'
          formData={formData}
          handleInputChange={handleInputChange}
        />
        <ProjectInput
          label='Retarget Price Start'
          name='retarget_price'
          formData={formData}
          handleInputChange={handleInputChange}
        />
      </div>
    </div>
  )
}
