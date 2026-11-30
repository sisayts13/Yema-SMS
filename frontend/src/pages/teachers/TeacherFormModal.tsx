import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { api } from '../../api'
import { Field, Modal, Notice, btnGhost, btnPrimary, inputClass } from '../../components/ui'
import { useCurrentUser } from '../../auth'
import { resizePhoto } from '../students/studentForm'
import { toPayload } from './teacherForm'
import type { TeacherDetail } from './teacherForm'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="mt-5 rounded-xl border border-slate-200 p-4">
      <legend className="rounded-full bg-[#0b1f3d] px-3 py-0.5 text-xs font-bold tracking-wide text-white">{title}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  )
}

const DOCS: Array<[keyof TeacherDetail, string]> = [
  ['docCv', '25. Updated CV'],
  ['docCertificates', '26. Educational Certificates'],
  ['docTranscript', '27. Academic Transcript'],
  ['docLicense', '28. Teaching License'],
  ['docExperience', '29. Work Experience Certificate'],
  ['docId', '30. Identification Document'],
]

/** The Yema bilingual teacher registration form (all 8 sections). */
export default function TeacherFormModal({
  initial,
  isEditing,
  onClose,
  onSaved,
}: {
  initial: TeacherDetail
  isEditing: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const user = useCurrentUser()
  const isAdmin = user?.role === 'school_admin'
  const [form, setForm] = useState<TeacherDetail>(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = <K extends keyof TeacherDetail>(key: K, value: TeacherDetail[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }))

  const text = (
    key: keyof TeacherDetail,
    label: string,
    opts: { required?: boolean; type?: string; max?: number; disabled?: boolean; placeholder?: string; wide?: boolean } = {},
  ) => (
    <div className={opts.wide ? 'sm:col-span-2' : ''}>
      <Field label={label} required={opts.required}>
        <input
          className={inputClass}
          type={opts.type ?? 'text'}
          required={opts.required}
          maxLength={opts.max ?? 150}
          disabled={opts.disabled}
          placeholder={opts.placeholder}
          value={String(form[key] ?? '')}
          onChange={(event) => set(key, event.target.value as never)}
        />
      </Field>
    </div>
  )

  const pick = (key: keyof TeacherDetail, label: string, options: string[], opts: { required?: boolean; blank?: boolean } = {}) => (
    <Field label={label} required={opts.required}>
      <select className={inputClass} required={opts.required} value={String(form[key] ?? '')} onChange={(e) => set(key, e.target.value as never)}>
        {opts.blank && <option value="">—</option>}
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </Field>
  )

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return

    try {
      set('photo', await resizePhoto(file))
    } catch (problem) {
      setError((problem as Error).message)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')

    const body = toPayload(form, isAdmin)

    const result = isEditing
      ? await api(`/api/teachers/${encodeURIComponent(form.teacherId)}`, { method: 'PUT', body })
      : await api('/api/teachers', { method: 'POST', body })

    setSaving(false)

    if (!result.ok) {
      const detail = result.errors ? Object.keys(result.errors).join(', ') : ''
      setError(`${result.message || 'Unable to save the teacher.'}${detail ? ` (check: ${detail})` : ''}`)
      return
    }

    onSaved()
  }

  return (
    <Modal title={isEditing ? 'Edit Teacher | መምህር አስተካክል' : 'Teacher Registration | የመምህራን ምዝገባ'} onClose={onClose} wide>
      <form onSubmit={submit}>
        {error && <Notice>{error}</Notice>}

        <Section title="1. PERSONAL INFORMATION | የግል መረጃ">
          {text('fullName', '1. Full Name / ሙሉ ስም', { required: true })}
          {pick('gender', '2. Gender / ፆታ', ['Male', 'Female'], { required: true })}
          {text('dateOfBirth', '3. Date of Birth / የትውልድ ቀን', { type: 'date' })}
          {text('phone', '4. Phone Number / ስልክ ቁጥር', { required: true, max: 30 })}
          {text('email', '5. Email Address / ኢሜይል', { type: 'email', max: 255 })}
          {text('address', '6. Residential Address / የመኖሪያ አድራሻ', { max: 250 })}
          {text('faydaNo', '7. Fayda Number / የፋይዳ ቁጥር', { max: 40 })}
          <div>
            <Field label="Passport-size Photograph / ፎቶ (31)">
              <input
                type="file"
                accept="image/*"
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#eef3fb] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-[#173868]"
                onChange={(event) => void choosePhoto(event.target.files?.[0])}
              />
            </Field>
            {form.photo && (
              <div className="mt-2 flex items-center gap-3">
                <img src={form.photo} alt="Teacher" className="h-20 w-16 rounded-lg border border-slate-200 object-cover" />
                <button type="button" className="text-xs font-semibold text-[#c70036]" onClick={() => set('photo', '')}>Remove photo</button>
              </div>
            )}
          </div>
        </Section>

        <Section title="2. EDUCATIONAL BACKGROUND | የትምህርት ዝግጅት">
          {text('qualification', '8. Highest Educational Qualification / ከፍተኛ የትምህርት ደረጃ', { required: true })}
          {text('fieldOfStudy', '9. Field of Study / የትምህርት ዘርፍ')}
          {text('institution', '10. Institution Name / የተማሩበት ተቋም')}
          {text('graduationYear', '11. Graduation Year / የተመረቁበት ዓመት', { type: 'number', max: 4 })}
          {text('licenseNo', '12. Teaching License Number / የመምህርነት ፈቃድ ቁጥር', { max: 60 })}
        </Section>

        <Section title="3. EMPLOYMENT INFORMATION | የሥራ መረጃ">
          {text('teacherId', '13. Employee ID / የሠራተኛ መለያ ቁጥር', { required: true, max: 30, disabled: isEditing, placeholder: 'e.g. TCH-001' })}
          {text('position', '14. Position / የሥራ መደብ', { max: 100 })}
          {pick('employmentType', '15. Employment Type / የቅጥር ዓይነት', ['Permanent', 'Contract', 'Part-time', 'Probation'], { blank: true })}
          {text('employmentDate', '16. Date of Joining / የቅጥር ቀን', { type: 'date', required: true })}
          {text('department', '17. Department / የሥራ ክፍል', { max: 100 })}
          {isAdmin && text('salary', '18. Salary / ደመወዝ (ETB)', { type: 'number', max: 12 })}
          {pick('status', 'Status', ['Active', 'On Leave', 'Resigned'], { required: true })}
        </Section>

        <Section title="4. TEACHING INFORMATION | የማስተማር መረጃ">
          {text('specialization', '19. Subject Specialization / የማስተማር ዘርፍ', { required: true })}
          {text('subjects', '20. Assigned Subject(s) / የተመደቡት ትምህርቶች', { required: true, max: 2000, placeholder: 'e.g. Mathematics, Physics' })}
          {text('grades', '21. Assigned Grade(s) / የተመደቡት ክፍሎች', { required: true, max: 1000, placeholder: 'e.g. Grade 7, Grade 8' })}
          {text('yearsExperience', '22. Years of Teaching Experience / የማስተማር የሥራ ልምድ', { type: 'number', max: 2 })}
          {text('previousSchool', '23. Previous School / የቀድሞ ትምህርት ቤት')}
          {text('previousPosition', '24. Previous Position / የቀድሞ የሥራ መደብ', { max: 100 })}
        </Section>

        <fieldset className="mt-5 rounded-xl border border-slate-200 p-4">
          <legend className="rounded-full bg-[#0b1f3d] px-3 py-0.5 text-xs font-bold tracking-wide text-white">5. DOCUMENTS RECEIVED | አስፈላጊ ሰነዶች</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {DOCS.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <input type="checkbox" checked={Boolean(form[key])} onChange={(e) => set(key, e.target.checked as never)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <Section title="6. EMERGENCY AND BANK INFORMATION | የአደጋ ጊዜና የባንክ መረጃ">
          {text('emergencyName', '32. Emergency Contact Person / የአደጋ ጊዜ ተጠሪ')}
          {text('emergencyPhone', '33. Emergency Contact Phone / ስልክ ቁጥር', { max: 30 })}
          {isAdmin && text('bankName', '34. Bank Name / የባንክ ስም', { max: 100 })}
          {isAdmin && text('bankAccountNo', '35. Bank Account Number / የባንክ ሒሳብ ቁጥር', { max: 40 })}
        </Section>

        <Section title="7. DECLARATION | የእውነትነት ማረጋገጫ">
          {text('applicantName', '36. Applicant Name / የአመልካች ስም')}
          {text('registrationDate', '38. Registration Date / የምዝገባ ቀን', { type: 'date' })}
        </Section>

        <Section title="8. FOR SCHOOL ADMINISTRATION ONLY | ለትምህርት ቤቱ አስተዳደር ብቻ">
          {text('receivedBy', '39. Application Received By', { max: 120 })}
          {pick('interviewResult', '40. Interview Result', ['Pending', 'Passed', 'Failed', 'Not required'], { blank: true })}
          {pick('documentVerification', '41. Document Verification', ['Pending', 'Verified', 'Incomplete'], { blank: true })}
          {pick('approvalStatus', '42. Employment Approval Status', ['Pending', 'Approved', 'Rejected'], { blank: true })}
          {text('authorizedBy', "43. Authorized Person's Name", { max: 150, wide: true })}
        </Section>

        <p className="mt-4 rounded-xl bg-[#eef3fb] p-3 text-xs text-[#173868]">
          Signatures (37 and 43) are made on the printed form. {isAdmin ? '' : 'Salary and bank details are entered by the school administrator.'}
        </p>

        <div className="mt-5 flex justify-end gap-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            {saving ? 'Saving...' : isEditing ? 'Update Teacher' : 'Register Teacher'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
