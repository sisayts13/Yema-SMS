import { useState } from 'react'
import { useCurrentUser } from '../auth'
import ResourceTable, { type FieldDef } from '../components/ResourceTable'
import { Notice, PageHeader, Tabs } from '../components/ui'

const announcementFields: FieldDef[] = [
  { key: 'title', label: 'Title', required: true },
  { key: 'audience', label: 'For', type: 'select', required: true, options: ['Everyone', 'Staff', 'Parents', 'Students'] },
  { key: 'body', label: 'Message', type: 'textarea', required: true, inTable: false },
  { key: 'postedOn', label: 'Posted', inForm: false },
  { key: 'postedBy', label: 'By', inForm: false },
]

const eventFields: FieldDef[] = [
  { key: 'title', label: 'Event', required: true },
  { key: 'eventType', label: 'Type', type: 'select', required: true, options: ['Exam', 'Holiday', 'Meeting', 'Event', 'Deadline'] },
  { key: 'startDate', label: 'From', type: 'date', required: true },
  { key: 'endDate', label: 'To', type: 'date', required: true },
  { key: 'description', label: 'Details' },
]

export default function Communication() {
  const user = useCurrentUser()
  const canWrite = user?.role === 'school_admin' || user?.role === 'registrar'
  const [tab, setTab] = useState<'news' | 'calendar'>('news')

  return (
    <>
      <PageHeader title="Announcements & Calendar" subtitle="Notices for staff, parents and students, and the school calendar of exams, holidays and meetings." />
      {!canWrite && <Notice tone="info">You can read announcements and the calendar. The administrator and registrar post them.</Notice>}
      <Tabs tabs={[{ id: 'news', label: 'Announcements' }, { id: 'calendar', label: 'Calendar' }] as const} value={tab} onChange={setTab} />
      {tab === 'news' ? (
        <ResourceTable endpoint="/api/communication/announcements" title="Announcements" singular="Announcement" fields={announcementFields} canWrite={canWrite}
        />
      ) : (
        <ResourceTable endpoint="/api/communication/events" title="School calendar" singular="Event" fields={eventFields} canWrite={canWrite} />
      )}
    </>
  )
}
