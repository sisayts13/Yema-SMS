/**
 * Prints a document (receipt, voucher, payslip, report card) in a clean
 * page without the app around it. The body is plain HTML built by the
 * caller; every dynamic value must go through `esc`.
 */
export const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] as string,
  )

const STYLE = `
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0b1f3d; margin: 0; padding: 32px; }
  h1 { margin: 0; font-size: 22px; letter-spacing: -0.5px; }
  h2 { margin: 0 0 4px; font-size: 16px; }
  .brand { border-bottom: 3px solid #d4a017; padding-bottom: 10px; margin-bottom: 18px; }
  .brand small { color: #b8860b; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; }
  .muted { color: #62748e; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
  th, td { padding: 7px 8px; text-align: left; border-bottom: 1px solid #e2e8f0; }
  th { background: #eef3fb; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; }
  td.n, th.n { text-align: right; }
  .row { display: flex; justify-content: space-between; gap: 24px; margin: 4px 0; font-size: 13px; }
  .total { font-size: 16px; font-weight: 800; border-top: 2px solid #0b1f3d; padding-top: 8px; margin-top: 8px; }
  .sign { display: flex; gap: 40px; margin-top: 48px; font-size: 12px; }
  .sign div { flex: 1; border-top: 1px solid #0b1f3d; padding-top: 4px; }
  .box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin: 10px 0; }
  @media print { body { padding: 0; } }
`

export function printDocument(title: string, bodyHtml: string) {
  const frame = document.createElement('iframe')

  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  document.body.appendChild(frame)

  const doc = frame.contentDocument

  if (!doc) {
    frame.remove()
    return
  }

  doc.open()
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${bodyHtml}</body></html>`,
  )
  doc.close()

  const cleanup = () => window.setTimeout(() => frame.remove(), 1000)

  frame.onload = () => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    cleanup()
  }

  // Some browsers have already loaded the content by now.
  if (doc.readyState === 'complete') {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    cleanup()
  }
}

export const letterhead = (school: string, subtitle: string) =>
  `<div class="brand"><small>${esc(subtitle)}</small><h1>${esc(school)}</h1></div>`
