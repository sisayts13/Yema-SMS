import { api, todayString } from '../../api'
import { esc, letterhead, printDocument } from '../../print'
import { loadSchool } from '../../documents'

/** Every field on the Yema bilingual teacher registration form. */
export interface TeacherDetail {
  teacherId: string
  fullName: string
  gender: string
  dateOfBirth: string
  phone: string
  email: string
  address: string
  faydaNo: string
  emergencyName: string
  emergencyPhone: string
  photo: string
  qualification: string
  fieldOfStudy: string
  institution: string
  graduationYear: string
  licenseNo: string
  position: string
  employmentType: string
  employmentDate: string
  department: string
  salary: string
  status: 'Active' | 'On Leave' | 'Resigned'
  specialization: string
  subjects: string
  grades: string
  yearsExperience: string
  previousSchool: string
  previousPosition: string
  docCv: boolean
  docCertificates: boolean
  docTranscript: boolean
  docLicense: boolean
  docExperience: boolean
  docId: boolean
  bankName: string
  bankAccountNo: string
  applicantName: string
  registrationDate: string
  receivedBy: string
  interviewResult: string
  documentVerification: string
  approvalStatus: string
  authorizedBy: string
}

export const emptyTeacher = (): TeacherDetail => ({
  teacherId: '', fullName: '', gender: 'Male', dateOfBirth: '', phone: '', email: '', address: '',
  faydaNo: '', emergencyName: '', emergencyPhone: '', photo: '', qualification: '', fieldOfStudy: '',
  institution: '', graduationYear: '', licenseNo: '', position: 'Teacher', employmentType: 'Permanent',
  employmentDate: todayString(), department: '', salary: '', status: 'Active', specialization: '',
  subjects: '', grades: '', yearsExperience: '', previousSchool: '', previousPosition: '',
  docCv: false, docCertificates: false, docTranscript: false, docLicense: false, docExperience: false,
  docId: false, bankName: '', bankAccountNo: '', applicantName: '', registrationDate: todayString(),
  receivedBy: '', interviewResult: 'Pending', documentVerification: 'Pending', approvalStatus: 'Pending',
  authorizedBy: '',
})

/** Turns server nulls into empty strings so inputs stay controlled. */
export function fromServer(row: Record<string, unknown>): TeacherDetail {
  const base = emptyTeacher() as unknown as Record<string, unknown>

  for (const key of Object.keys(base)) {
    const value = row[key]

    if (typeof base[key] === 'boolean') base[key] = Boolean(value)
    else if (value !== null && value !== undefined) base[key] = String(value)
    else if (['interviewResult', 'documentVerification', 'approvalStatus', 'employmentType'].includes(key)) base[key] = ''
    else base[key] = ''
  }

  return base as unknown as TeacherDetail
}

/** Body for POST/PUT. Administrator-only fields are dropped for other roles. */
export function toPayload(form: TeacherDetail, isAdmin: boolean) {
  const payload: Record<string, unknown> = { ...form }

  if (!isAdmin) {
    delete payload.salary
    delete payload.bankName
    delete payload.bankAccountNo
  }

  return payload
}

const PRINT_STYLE = `<style>
  .f h2 { background:#0b1f3d; color:#fff; padding:5px 10px; font-size:12px; margin:14px 0 0; letter-spacing:.3px; }
  .f table.g { margin:0; } .f table.g td { border:1px solid #cbd5e1; vertical-align:top; width:50%; padding:6px 8px; height:38px; }
  .f .l { display:block; font-size:9.5px; color:#62748e; }
  .f .v { font-size:13px; font-weight:600; min-height:16px; }
  .f .photo { width:96px; height:116px; border:1px dashed #94a3b8; object-fit:cover; display:block; }
  .f .t { text-align:center; margin:2px 0 8px; font-size:15px; font-weight:800; }
  .f table.g.docs td { width:33.3%; height:auto; font-size:12px; }
</style>`

const cell = (n: number, en: string, am: string, value: unknown) =>
  `<td><span class="l">${n}. ${esc(en)}${am ? ` / ${esc(am)}` : ''}</span><span class="v">${esc(value)}</span></td>`

const check = (value: boolean) => (value ? '☑' : '☐')

/** Prints the filled bilingual teacher registration form. */
export async function printTeacherForm(id: string, showMoney: boolean) {
  const result = await api<{ teacher: Record<string, unknown> }>(`/api/teachers/${encodeURIComponent(id)}`)

  if (!result.ok) return result.message || 'Unable to load the teacher.'

  const t = fromServer(result.data.teacher)
  const school = await loadSchool()

  const photo = t.photo ? `<img class="photo" src="${esc(t.photo)}" alt="">` : '<div class="photo"></div>'

  const section = (title: string, rows: string[]) =>
    `<h2>${title}</h2><table class="g">${rows.map((r) => `<tr>${r}</tr>`).join('')}</table>`

  const doc = (n: number, en: string, v: boolean) => `<td>${check(v)} ${n}. ${esc(en)}</td>`

  const html = `${PRINT_STYLE}<div class="f">
    ${letterhead(school.name, 'Yema School Management System')}
    <div class="t">TEACHER REGISTRATION FORM | የመምህራን ምዝገባ ቅጽ</div>
    ${section('1. PERSONAL INFORMATION | የግል መረጃ', [
      cell(1, 'Full Name', 'ሙሉ ስም', t.fullName) + cell(2, 'Gender', 'ፆታ', t.gender),
      cell(3, 'Date of Birth', 'የትውልድ ቀን', t.dateOfBirth) + cell(4, 'Phone Number', 'ስልክ ቁጥር', t.phone),
      cell(5, 'Email Address', 'ኢሜይል', t.email) + `<td rowspan="3"><span class="l">Passport-size Photograph / ፎቶ</span>${photo}</td>`,
      cell(6, 'Residential Address', 'የመኖሪያ አድራሻ', t.address),
      cell(7, 'Fayda Number', 'የፋይዳ ቁጥር', t.faydaNo),
    ])}
    ${section('2. EDUCATIONAL BACKGROUND | የትምህርት ዝግጅት', [
      cell(8, 'Highest Educational Qualification', 'ከፍተኛ የትምህርት ደረጃ', t.qualification) + cell(9, 'Field of Study', 'የትምህርት ዘርፍ', t.fieldOfStudy),
      cell(10, 'Institution Name', 'የተማሩበት ተቋም', t.institution) + cell(11, 'Graduation Year', 'የተመረቁበት ዓመት', t.graduationYear),
      cell(12, 'Teaching License Number', 'የመምህርነት ፈቃድ ቁጥር', t.licenseNo) + '<td></td>',
    ])}
    ${section('3. EMPLOYMENT INFORMATION | የሥራ መረጃ', [
      cell(13, 'Employee ID', 'የሠራተኛ መለያ ቁጥር', t.teacherId) + cell(14, 'Position', 'የሥራ መደብ', t.position),
      cell(15, 'Employment Type', 'የቅጥር ዓይነት', t.employmentType) + cell(16, 'Date of Joining', 'የቅጥር ቀን', t.employmentDate),
      cell(17, 'Department', 'የሥራ ክፍል', t.department) + cell(18, 'Salary', 'ደመወዝ', showMoney ? t.salary : ''),
    ])}
    ${section('4. TEACHING INFORMATION | የማስተማር መረጃ', [
      cell(19, 'Subject Specialization', 'የማስተማር ዘርፍ', t.specialization) + cell(20, 'Assigned Subject(s)', 'የተመደቡት ትምህርቶች', t.subjects),
      cell(21, 'Assigned Grade(s)', 'የተመደቡት ክፍሎች', t.grades) + cell(22, 'Years of Teaching Experience', 'የማስተማር የሥራ ልምድ', t.yearsExperience),
      cell(23, 'Previous School', 'የቀድሞ ትምህርት ቤት', t.previousSchool) + cell(24, 'Previous Position', 'የቀድሞ የሥራ መደብ', t.previousPosition),
    ])}
    <h2>5. DOCUMENTS REQUIRED | አስፈላጊ ሰነዶች</h2>
    <table class="g docs"><tr>${doc(25, 'Updated CV', t.docCv)}${doc(26, 'Educational Certificates', t.docCertificates)}${doc(27, 'Academic Transcript', t.docTranscript)}</tr>
      <tr>${doc(28, 'Teaching License', t.docLicense)}${doc(29, 'Work Experience Certificate', t.docExperience)}${doc(30, 'Identification Document', t.docId)}</tr>
      <tr>${doc(31, 'Passport-size Photograph', Boolean(t.photo))}<td></td><td></td></tr></table>
    ${section('6. EMERGENCY AND BANK INFORMATION | የአደጋ ጊዜና የባንክ መረጃ', [
      cell(32, 'Emergency Contact Person', 'የአደጋ ጊዜ ተጠሪ', t.emergencyName) + cell(33, 'Emergency Contact Phone', 'ስልክ ቁጥር', t.emergencyPhone),
      cell(34, 'Bank Name', 'የባንክ ስም', showMoney ? t.bankName : '') + cell(35, 'Bank Account Number', 'የባንክ ሒሳብ ቁጥር', showMoney ? t.bankAccountNo : ''),
    ])}
    <h2>7. DECLARATION | የእውነትነት ማረጋገጫ</h2>
    <table class="g"><tr>${cell(36, 'Applicant Name', 'የአመልካች ስም', t.applicantName || t.fullName)}${cell(37, 'Applicant Signature', 'ፊርማ', '')}</tr>
      <tr>${cell(38, 'Registration Date', 'የምዝገባ ቀን', t.registrationDate)}<td></td></tr></table>
    ${section('8. FOR SCHOOL ADMINISTRATION ONLY | ለትምህርት ቤቱ አስተዳደር ብቻ', [
      cell(39, 'Application Received By', '', t.receivedBy) + cell(40, 'Interview Result', '', t.interviewResult),
      cell(41, 'Document Verification', '', t.documentVerification) + cell(42, 'Employment Approval Status', '', t.approvalStatus),
      cell(43, "Authorized Person's Name and Signature", '', t.authorizedBy) + '<td></td>',
    ])}
  </div>`

  printDocument(`Teacher registration ${t.teacherId}`, html)

  return ''
}
