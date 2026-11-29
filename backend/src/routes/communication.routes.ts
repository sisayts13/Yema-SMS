import { Router } from 'express'
import { crudRouter, f } from '../lib/crud'

const router = Router()

router.use(
  '/announcements',
  crudRouter({
    table: 'announcements',
    entity: 'announcement',
    orderBy: 't.created_at DESC',
    searchColumns: ['title', 'body'],
    writeRoles: ['school_admin', 'registrar'],
    hasCreatedBy: true,
    fields: [
      f.text('title', 'title', 200),
      f.longText('body', 'body'),
      f.choice('audience', 'audience', ['Everyone', 'Staff', 'Parents', 'Students'], 'Everyone'),
    ],
    extraSelect: [
      `TO_CHAR(t.created_at, 'YYYY-MM-DD') AS "postedOn"`,
      `(SELECT full_name FROM users WHERE id = t.created_by) AS "postedBy"`,
    ],
  }),
)

router.use(
  '/events',
  crudRouter({
    table: 'school_events',
    entity: 'event',
    orderBy: 't.start_date',
    searchColumns: ['title', 'event_type', 'description'],
    writeRoles: ['school_admin', 'registrar'],
    fields: [
      f.text('title', 'title', 200),
      f.choice('eventType', 'event_type', ['Exam', 'Holiday', 'Meeting', 'Event', 'Deadline'], 'Event'),
      f.date('startDate', 'start_date'),
      f.date('endDate', 'end_date'),
      f.text('description', 'description', 500, true),
    ],
  }),
)

export default router
