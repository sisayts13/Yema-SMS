const stats = [
  {
    title: 'Total Students',
    value: '1,250',
    detail: 'Registered students',
    icon: '?????',
  },
  {
    title: 'Total Teachers',
    value: '68',
    detail: 'Teaching staff',
    icon: '?????',
  },
  {
    title: 'Fee Collection',
    value: 'ETB 850,000',
    detail: 'Illustrative monthly total',
    icon: '??',
  },
  {
    title: 'Attendance Rate',
    value: '94.5%',
    detail: 'Illustrative daily rate',
    icon: '??',
  },
]

const activities = [
  { title: 'Student registration', detail: 'New student registration', time: 'Today' },
  { title: 'Fee payment', detail: 'School fee payment recorded', time: 'Today' },
  { title: 'Attendance', detail: 'Daily attendance updated', time: 'Today' },
  { title: 'Academic records', detail: 'Academic records updated', time: 'Yesterday' },
]

const attendance = [
  { day: 'Mon', value: 95 },
  { day: 'Tue', value: 90 },
  { day: 'Wed', value: 97 },
  { day: 'Thu', value: 88 },
  { day: 'Fri', value: 94 },
]

export default function Dashboard() {
  return (
    <div className="space-y-6">

      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Dashboard Overview
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Welcome to Yema School Management System.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.title}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                {stat.title}
              </p>
              <span className="text-2xl">{stat.icon}</span>
            </div>
            <h2 className="mt-4 text-2xl font-bold text-slate-900">
              {stat.value}
            </h2>
            <p className="mt-2 text-xs text-slate-500">
              {stat.detail}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">

        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">
            Weekly Attendance
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Illustrative student attendance percentages
          </p>

          <div className="mt-8 flex h-48 items-end justify-around gap-4">
            {attendance.map((item) => (
              <div key={item.day} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  {item.value}%
                </span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-lg bg-indigo-500"
                    style={{ height: `${item.value}%` }}
                  />
                </div>
                <span className="text-xs text-slate-500">{item.day}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">
            Recent Activities
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Latest school activities (sample entries)
          </p>

          <div className="mt-5 divide-y divide-slate-100">
            {activities.map((activity, index) => (
              <div key={index} className="flex items-center justify-between py-4">
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {activity.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {activity.detail}
                  </p>
                </div>
                <span className="text-xs text-slate-400">
                  {activity.time}
                </span>
              </div>
            ))}
          </div>
        </div>

      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          School Management Modules
        </h2>

        <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            'Student Management',
            'Teacher Management',
            'Academic Management',
            'Attendance Management',
            'Fee Management',
            'Examinations',
            'Reports',
            'System Settings',
          ].map((module) => (
            <div
              key={module}
              className="rounded-xl bg-slate-50 p-4 text-sm font-medium text-slate-700"
            >
              {module}
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-400">
        Dashboard figures and activities are illustrative sample data.
        Live information will be connected to the database later.
      </p>

    </div>
  )
}
