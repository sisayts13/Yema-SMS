import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { api } from '../../api'
import { Field, Modal, Notice, btnGhost, btnPrimary, inputClass } from '../../components/ui'
import { resizePhoto, toPayload } from './studentForm'
import type { StudentDetail } from './studentForm'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="mt-5 rounded-xl border border-slate-200 p-4">
      <legend className="rounded-full bg-[#0b1f3d] px-3 py-0.5 text-xs font-bold tracking-wide text-white">
        {title}
      </legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  )
}

/** The Yema bilingual student registration form (sections 1-6 and the school-use block). */
export default function StudentFormModal({
  initial,
  isEditing,
  onClose,
  onSaved,
}: {
  initial: StudentDetail
  isEditing: boolean
  onClose: () => void
  onSaved: (studentId: string) => void
}) {
  const [form, setForm] = useState<StudentDetail>(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = <K extends keyof StudentDetail>(key: K, value: StudentDetail[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }))

  const text = (
    key: keyof StudentDetail,
    en: string,
    am: string,
    opts: { required?: boolean; type?: string; max?: number; wide?: boolean; disabled?: boolean; placeholder?: string } = {},
  ) => (
    <div className={opts.wide ? 'sm:col-span-2' : ''}>
      <Field label={`${en} / ${am}`} required={opts.required}>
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

  const area = (key: keyof StudentDetail, en: string, am: string) => (
    <Field label={`${en} / ${am}`}>
      <textarea
        className={inputClass}
        rows={2}
        maxLength={2000}
        value={String(form[key] ?? '')}
        onChange={(event) => set(key, event.target.value as never)}
      />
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

    const result = isEditing
      ? await api(`/api/students/${encodeURIComponent(form.studentId)}`, { method: 'PUT', body: toPayload(form) })
      : await api('/api/students', { method: 'POST', body: toPayload(form) })

    setSaving(false)

    if (!result.ok) {
      const detail = result.errors ? Object.keys(result.errors).join(', ') : ''
      setError(`${result.message || 'Unable to save the student.'}${detail ? ` (check: ${detail})` : ''}`)
      return
    }

    onSaved(form.studentId)
  }

  return (
    <Modal title={isEditing ? 'Edit Student | ተማሪ አስተካክል' : 'Student Registration | የተማሪ ምዝገባ'} onClose={onClose} wide>
      <form onSubmit={submit}>
        {error && <Notice>{error}</Notice>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {text('schoolYear', 'School Year', 'የትምህርት ዘመን', { max: 20, placeholder: 'e.g. 2018 E.C. / 2025-26' })}
          {text('studentId', 'Admission No.', 'የመግቢያ ቁጥር', { required: true, max: 30, disabled: isEditing, placeholder: 'e.g. YEM-2026-001' })}
        </div>

        <Section title="1. STUDENT INFORMATION | የተማሪ መረጃ">
          {text('firstName', "Student's First Name", 'የተማሪ ስም', { required: true, max: 80 })}
          {text('fatherName', "Father's Name", 'የአባት ስም', { required: true, max: 80 })}
          {text('grandfatherName', "Grandfather's Name", 'የአያት ስም', { max: 80 })}
          <Field label="Gender / ጾታ" required>
            <select className={inputClass} value={form.gender} onChange={(e) => set('gender', e.target.value as StudentDetail['gender'])}>
              <option value="Male">Male / ወንድ</option>
              <option value="Female">Female / ሴት</option>
            </select>
          </Field>
          {text('dateOfBirth', 'Date of Birth', 'የትውልድ ቀን', { type: 'date' })}
          {text('placeOfBirth', 'Place of Birth', 'የትውልድ ቦታ', { max: 120 })}
          {text('admissionDate', 'Admission Date', 'የምዝገባ ቀን', { type: 'date', required: true })}
          <div>
            <Field label="Student Photo / የተማሪ ፎቶ">
              <input
                type="file"
                accept="image/*"
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#eef3fb] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-[#173868]"
                onChange={(event) => void choosePhoto(event.target.files?.[0])}
              />
            </Field>
            {form.photo && (
              <div className="mt-2 flex items-center gap-3">
                <img src={form.photo} alt="Student" className="h-20 w-16 rounded-lg border border-slate-200 object-cover" />
                <button type="button" className="text-xs font-semibold text-[#c70036]" onClick={() => set('photo', '')}>
                  Remove photo
                </button>
              </div>
            )}
          </div>
        </Section>

        <Section title="2. ACADEMIC INFORMATION | የትምህርት መረጃ">
          {text('grade', 'Grade', 'ክፍል (ደረጃ)', { required: true, max: 30, placeholder: 'e.g. Grade 1' })}
          {text('section', 'Section', 'የክፍል መለያ', { required: true, max: 30, placeholder: 'e.g. A' })}
          <Field label="Enrollment Type / የምዝገባ አይነት">
            <select className={inputClass} value={form.enrollmentType} onChange={(e) => set('enrollmentType', e.target.value as StudentDetail['enrollmentType'])}>
              <option value="New">New / አዲስ</option>
              <option value="Transfer">Transfer / ዝውውር</option>
            </select>
          </Field>
          {text('previousSchool', 'Previous School', 'ቀደም ሲል የተማረበት ት/ቤት')}
          <Field label="Enrollment Status / የተማሪ ሁኔታ" required>
            <select className={inputClass} value={form.status} onChange={(e) => set('status', e.target.value as StudentDetail['status'])}>
              <option value="Active">Active</option>
              <option value="Transferred">Transferred</option>
              <option value="Withdrawn">Withdrawn</option>
            </select>
          </Field>
        </Section>

        <Section title="3. PARENT / GUARDIAN INFORMATION | የወላጅ / የአሳዳጊ መረጃ">
          {text('guardianName', 'Parent / Guardian Full Name', 'ሙሉ ስም', { required: true })}
          {text('guardianRelationship', 'Relationship to Student', 'ዝምድና', { max: 60 })}
          {text('guardianPhone', 'Phone Number', 'ስልክ ቁጥር', { required: true, max: 30 })}
          {text('guardianAltPhone', 'Alternative Phone', 'ተጨማሪ ስልክ', { max: 30 })}
          {text('guardianEmail', 'Email Address', 'ኢሜይል', { type: 'email' })}
          {text('guardianOccupation', 'Occupation', 'የሥራ ዘርፍ', { max: 100 })}
          {text('guardianFaydaNo', 'Fayda No', 'የፋይዳ ቁጥር', { max: 40 })}
        </Section>

        <Section title="4. ADDRESS INFORMATION | የአድራሻ መረጃ">
          {text('region', 'Region', 'ክልል', { max: 80 })}
          {text('city', 'City', 'ከተማ', { max: 80 })}
          {text('subCity', 'Sub-city', 'ክፍለ ከተማ', { max: 80 })}
          {text('woreda', 'Woreda', 'ወረዳ', { max: 40 })}
          {text('houseNo', 'House No.', 'የቤት ቁጥር', { max: 40 })}
          {text('fullAddress', 'Full Address', 'ሙሉ አድራሻ', { max: 250 })}
        </Section>

        <Section title="5. EMERGENCY CONTACT | የአደጋ ጊዜ ተጠሪ">
          {text('emergencyName', 'Contact Name', 'የተጠሪ ስም')}
          {text('emergencyRelationship', 'Relationship', 'ዝምድና', { max: 60 })}
          {text('emergencyPhone', 'Phone Number', 'ስልክ ቁጥር', { max: 30 })}
          {text('emergencyAltPhone', 'Alternative Phone', 'ተጨማሪ ስልክ', { max: 30 })}
        </Section>

        <Section title="6. ADDITIONAL INFORMATION | ተጨማሪ መረጃ">
          {area('medicalNotes', 'Medical Notes', 'የጤና መረጃ')}
          {area('specialNeeds', 'Special Educational Needs', 'ልዩ የትምህርት ፍላጎት')}
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <input type="checkbox" checked={form.transportRequired} onChange={(e) => set('transportRequired', e.target.checked)} />
            Transportation Required / ትራንስፖርት ያስፈልጋል?
          </label>
          {area('otherNotes', 'Other Notes', 'ሌላ ማስታወሻ')}
        </Section>

        <Section title="FOR SCHOOL USE ONLY | ለትምህርት ቤቱ አገልግሎት ብቻ">
          {text('receivedBy', 'Received By', 'ቅጹን የተቀበለው', { max: 120 })}
          {text('verifiedBy', 'Verified By', 'የረጋገጠው', { max: 120 })}
          {text('formDate', 'Date', 'ቀን', { type: 'date' })}
          {area('remarks', 'Remarks', 'ማስታወሻ')}
        </Section>

        <p className="mt-4 rounded-xl bg-[#eef3fb] p-3 text-xs text-[#173868]">
          Payment status is calculated automatically from invoices and payments in Finance.
          The parent/guardian signs the printed form (Print form button in the student list).
        </p>

        <div className="mt-5 flex justify-end gap-3">
          <button type="button" className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}>
            {saving ? 'Saving...' : isEditing ? 'Update Student' : 'Register Student'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
