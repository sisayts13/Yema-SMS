import { useEffect, useState } from 'react'
import { api } from './api'
import type { Option, Row } from './components/ResourceTable'

/** Loads a list endpoint once and turns it into select options. */
export function useOptions(
  endpoint: string,
  toOption: (row: Row) => Option,
  enabled = true,
): Option[] {
  const [options, setOptions] = useState<Option[]>([])

  useEffect(() => {
    if (!enabled) return

    let active = true

    api<{ items?: Row[]; students?: Row[]; subjects?: Row[]; teachers?: Row[] }>(endpoint).then((result) => {
      if (!active || !result.ok) return

      const list =
        result.data.items ?? result.data.students ?? result.data.subjects ?? result.data.teachers ?? []

      setOptions(list.map(toOption))
    })

    return () => {
      active = false
    }
    // toOption is a stable inline function per call site; only the endpoint matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, enabled])

  return options
}
