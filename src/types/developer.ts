export interface IDeveloper {
  image: {
    thumbnail: string
    alt: string
    title: string
    url: string
  }
  capital: number
  website: string
  address: string
  reg_num: string
  director: string
  keyId: string
  business_segment: string
  contact_info: string
  display_name: string
  branch: string
  title_th: string
  bank_id: string
  location: {
    bottom: string
    lon: string
    right: string
    top: string
    left: string
    lat: string
  }
  title_en: string
  id: string
  department: string
  email: string
  // ฟิลด์ดิบจากเอกสาร developer (ใช้ map เป็น title_th/title_en)
  title?: string
  alt?: string
}

// เอกสารผู้พัฒนาจาก API (GET /developers)
export interface DeveloperDoc {
  _id: string
  keyId?: string
  data: Partial<IDeveloper> & { title?: string; [key: string]: unknown }
}
