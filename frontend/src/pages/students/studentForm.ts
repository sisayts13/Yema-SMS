import { api, todayString } from '../../api'
import { esc, letterhead, printDocument } from '../../print'
import { loadSchool } from '../../documents'

/** Every field on the Yema bilingual student registration form. */
export interface StudentDetail {
  studentId: string
  schoolYear: string
  formDate: string
  firstName: string
  fatherName: string
  grandfatherName: string
  gender: 'Male' | 'Female'
  dateOfBirth: string
  placeOfBirth: string
  admissionDate: string
  photo: string
  grade: string
  section: string
  enrollmentType: '' | 'New' | 'Transfer'
  previousSchool: string
  guardianName: string
  guardianRelationship: string
  guardianPhone: string
  guardianAltPhone: string
  guardianEmail: string
  guardianOccupation: string
  guardianFaydaNo: string
  region: string
  city: string
  subCity: string
  woreda: string
  houseNo: string
  fullAddress: string
  emergencyName: string
  emergencyRelationship: string
  emergencyPhone: string
  emergencyAltPhone: string
  medicalNotes: string
  specialNeeds: string
  transportRequired: boolean
  otherNotes: string
  receivedBy: string
  verifiedBy: string
  remarks: string
  status: 'Active' | 'Transferred' | 'Withdrawn'
}

export const emptyStudent = (): StudentDetail => ({
  studentId: '', schoolYear: '', formDate: todayString(), firstName: '', fatherName: '',
  grandfatherName: '', gender: 'Male', dateOfBirth: '', placeOfBirth: '', admissionDate: todayString(),
  photo: '', grade: '', section: '', enrollmentType: 'New', previousSchool: '', guardianName: '',
  guardianRelationship: '', guardianPhone: '', guardianAltPhone: '', guardianEmail: '',
  guardianOccupation: '', guardianFaydaNo: '', region: '', city: '', subCity: '', woreda: '',
  houseNo: '', fullAddress: '', emergencyName: '', emergencyRelationship: '', emergencyPhone: '',
  emergencyAltPhone: '', medicalNotes: '', specialNeeds: '', transportRequired: false, otherNotes: '',
  receivedBy: '', verifiedBy: '', remarks: '', status: 'Active',
})

/** Turns server nulls into empty strings so inputs stay controlled. */
export function fromServer(row: Record<string, unknown>): StudentDetail {
  const base = emptyStudent() as unknown as Record<string, unknown>

  for (const key of Object.keys(base)) {
    const value = row[key]

    if (typeof base[key] === 'boolean') base[key] = Boolean(value)
    else if (value !== null && value !== undefined) base[key] = String(value)
    else base[key] = key === 'enrollmentType' ? '' : base[key] === '' ? '' : base[key]
  }

  base.studentId = String(row.studentId ?? row.id ?? '')

  // Students registered before the split-name form only have one full name. Split it so the
  // required name fields are filled and the record can be edited and saved.
  if (!base.firstName && typeof row.name === 'string' && row.name.trim()) {
    const [first = '', father = '', ...rest] = row.name.trim().split(/\s+/)

    base.firstName = first
    base.fatherName = base.fatherName || father
    base.grandfatherName = base.grandfatherName || rest.join(' ')
  }

  return base as unknown as StudentDetail
}

/** Body for POST/PUT: empty optional fields are sent as empty strings (stored as NULL). */
export const toPayload = (form: StudentDetail) => {
  const { enrollmentType, ...rest } = form

  return { ...rest, ...(enrollmentType ? { enrollmentType } : {}) }
}

/** Shrinks a chosen photo to a small JPEG data URL so it is cheap to store. */
export function resizePhoto(file: File, max = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')

      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That file is not a readable image.'))
    }

    img.src = url
  })
}

const PRINT_STYLE = `<style>
  .f h2 { background:#0b1f3d; color:#fff; padding:5px 10px; font-size:12px; margin:14px 0 0; letter-spacing:.3px; }
  .f table.g { margin:0; } .f table.g td { border:1px solid #cbd5e1; vertical-align:top; width:50%; padding:6px 8px; height:38px; }
  .f .l { display:block; font-size:9.5px; color:#62748e; text-transform:none; }
  .f .v { font-size:13px; font-weight:600; min-height:16px; }
  .f .photo { width:96px; height:116px; border:1px dashed #94a3b8; object-fit:cover; display:block; }
  .f .t { text-align:center; margin:2px 0 8px; font-size:15px; font-weight:800; }
</style>`

const cell = (en: string, am: string, value: unknown) =>
  `<td><span class="l">${esc(en)} / ${esc(am)}</span><span class="v">${esc(value)}</span></td>`

const check = (value: boolean) => (value ? '☑' : '☐')

/** Prints the filled bilingual registration form (also works as a blank record). */
export async function printRegistrationForm(id: string) {
  const result = await api<{ student: Record<string, unknown> }>(`/api/students/${encodeURIComponent(id)}`)

  if (!result.ok) return result.message || 'Unable to load the student.'

  const s = fromServer(result.data.student)
  const school = await loadSchool()

  const photo = s.photo
    ? `<img class="photo" src="${esc(s.photo)}" alt="">`
    : '<div class="photo"></div>'

  const section = (title: string, rows: string[]) =>
    `<h2>${title}</h2><table class="g">${rows.map((r) => `<tr>${r}</tr>`).join('')}</table>`

  const html = `${PRINT_STYLE}<div class="f">
    ${letterhead(school.name, 'Yema School Management System')}
    <div class="t">STUDENT REGISTRATION FORM | የተማሪ ምዝገባ ቅጽ</div>
    <table class="g"><tr>${cell('School Year', 'የትምህርት ዘመን', s.schoolYear)}${cell('Admission No.', 'የመግቢያ ቁጥር', s.studentId)}</tr></table>
    ${section('1. STUDENT INFORMATION | የተማሪ መረጃ', [
      cell("Student's First Name", 'የተማሪ ስም', s.firstName) + cell("Father's Name", 'የአባት ስም', s.fatherName),
      cell("Grandfather's Name", 'የአያት ስም', s.grandfatherName) + cell('Gender', 'ጾታ', `${check(s.gender === 'Male')} Male / ወንድ   ${check(s.gender === 'Female')} Female / ሴት`),
      cell('Date of Birth', 'የትውልድ ቀን', s.dateOfBirth) + cell('Place of Birth', 'የትውልድ ቦታ', s.placeOfBirth),
      cell('Admission Date', 'የምዝገባ ቀን', s.admissionDate) + `<td><span class="l">Student Photo / የተማሪ ፎቶ</span>${photo}</td>`,
    ])}
    ${section('2. ACADEMIC INFORMATION | የትምህርት መረጃ', [
      cell('Grade', 'ክፍል (ደረጃ)', s.grade) + cell('Section', 'የክፍል መለያ', s.section),
      cell('Enrollment Type', 'የምዝገባ አይነት', `${check(s.enrollmentType === 'New')} New / አዲስ   ${check(s.enrollmentType === 'Transfer')} Transfer / ዝውውር`) + cell('Previous School', 'ቀደም ሲል የተማረበት ት/ቤት', s.previousSchool),
    ])}
    ${section('3. PARENT / GUARDIAN INFORMATION | የወላጅ / የአሳዳጊ መረጃ', [
      cell('Parent / Guardian Full Name', 'ሙሉ ስም', s.guardianName) + cell('Relationship to Student', 'ዝምድና', s.guardianRelationship),
      cell('Phone Number', 'ስልክ ቁጥር', s.guardianPhone) + cell('Alternative Phone', 'ተጨማሪ ስልክ', s.guardianAltPhone),
      cell('Email Address', 'ኢሜይል', s.guardianEmail) + cell('Occupation / Fayda No', 'የሥራ ዘርፍ / የፋይዳ ቁጥር', [s.guardianOccupation, s.guardianFaydaNo].filter(Boolean).join(' / ')),
    ])}
    ${section('4. ADDRESS INFORMATION | የአድራሻ መረጃ', [
      cell('Region', 'ክልል', s.region) + cell('City', 'ከተማ', s.city),
      cell('Sub-city', 'ክፍለ ከተማ', s.subCity) + cell('Woreda', 'ወረዳ', s.woreda),
      cell('House No.', 'የቤት ቁጥር', s.houseNo) + cell('Full Address', 'ሙሉ አድራሻ', s.fullAddress),
    ])}
    ${section('5. EMERGENCY CONTACT | የአደጋ ጊዜ ተጠሪ', [
      cell('Contact Name', 'የተጠሪ ስም', s.emergencyName) + cell('Relationship', 'ዝምድና', s.emergencyRelationship),
      cell('Phone Number', 'ስልክ ቁጥር', s.emergencyPhone) + cell('Alternative Phone', 'ተጨማሪ ስልክ', s.emergencyAltPhone),
    ])}
    ${section('6. ADDITIONAL INFORMATION | ተጨማሪ መረጃ', [
      cell('Medical Notes', 'የጤና መረጃ', s.medicalNotes) + cell('Special Educational Needs', 'ልዩ የትምህርት ፍላጎት', s.specialNeeds),
      cell('Transportation Required', 'ትራንስፖርት ያስፈልጋል?', `${check(s.transportRequired)} Yes / አዎ   ${check(!s.transportRequired)} No / አይ`) + cell('Other Notes', 'ሌላ ማስታወሻ', s.otherNotes),
    ])}
    <h2>7. DECLARATION | ማረጋገጫ</h2>
    <p style="font-size:12px">I confirm that the information provided in this form is accurate and complete.<br>በዚህ ቅጽ የተሰጠው መረጃ ትክክለኛና ሙሉ መሆኑን አረጋግጣለሁ።</p>
    <table class="g"><tr>${cell('Parent / Guardian Signature', 'ፊርማ', '')}${cell('Date', 'ቀን', s.formDate)}</tr></table>
    ${section('FOR SCHOOL USE ONLY | ለትምህርት ቤቱ አገልግሎት ብቻ', [
      cell('Received By', 'ቅጹን የተቀበለው', s.receivedBy) + cell('Verified By', 'የረጋገጠው', s.verifiedBy),
      cell('Remarks', 'ማስታወሻ', s.remarks) + cell('Date', 'ቀን', s.formDate),
    ])}
  </div>`

  printDocument(`Registration form ${s.studentId}`, html)

  return ''
}
