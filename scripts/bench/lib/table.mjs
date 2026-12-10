// Plain-text and Markdown tables, and the number formats the report uses.
// Pure functions only; scripts/bench/table.test.mjs covers them.

/** Pads every column to its widest cell. Numbers-looking cells align right. */
export function formatTable(headers, rows) {
  const cells = [headers, ...rows].map((row) =>
    row.map((cell) => String(cell ?? '')),
  )
  const widths = headers.map((_, column) =>
    Math.max(...cells.map((row) => (row[column] ?? '').length)),
  )
  const numeric = headers.map(
    (_, column) =>
      rows.length > 0 &&
      rows.every((row) =>
        /^[-+]?[\d.,]+\s*\S*$|^$|^-$/.test(String(row[column] ?? '')),
      ),
  )
  const line = (row) =>
    row
      .map((cell, column) =>
        numeric[column]
          ? cell.padStart(widths[column])
          : cell.padEnd(widths[column]),
      )
      .join('  ')
      .trimEnd()
  const separator = widths.map((width) => '-'.repeat(width)).join('  ')
  return [line(cells[0]), separator, ...cells.slice(1).map(line)].join('\n')
}

function escapeMarkdown(cell) {
  return String(cell ?? '')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
}

export function markdownTable(headers, rows) {
  const head = `| ${headers.map(escapeMarkdown).join(' | ')} |`
  const rule = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${row.map(escapeMarkdown).join(' | ')} |`)
  return [head, rule, ...body].join('\n')
}

/** Formats a value in a metric's unit, with sensible precision. */
export function formatValue(value, unit) {
  if (value === undefined || value === null || Number.isNaN(value)) return '-'
  switch (unit) {
    case 'ms':
      return Math.abs(value) >= 100
        ? `${value.toFixed(0)} ms`
        : `${value.toFixed(1)} ms`
    case 'bytes': {
      const abs = Math.abs(value)
      if (abs >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MiB`
      if (abs >= 1024) return `${(value / 1024).toFixed(1)} KiB`
      return `${value.toFixed(0)} B`
    }
    case 'points/s':
      if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(3)} G/s`
      return `${(value / 1e6).toFixed(1)} M/s`
    case 'Hz':
      return `${value.toFixed(1)} Hz`
    case 'count':
      return Number.isInteger(value) ? String(value) : value.toFixed(1)
    case '%':
      return `${(value * 100).toFixed(1)}%`
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(2)
  }
}

/** +3.4% / -0.2% / 0.0%. */
export function formatDelta(delta) {
  if (delta === undefined || Number.isNaN(delta)) return '-'
  const percent = delta * 100
  const digits = Math.abs(percent) < 10 ? 1 : 0
  const text = percent.toFixed(digits)
  return `${percent > 0 ? '+' : ''}${text === '-0.0' ? '0.0' : text}%`
}

/** Median with its spread across runs: `12.3 ms (11.9-13.0)`. */
export function formatSpread(summary, unit) {
  if (!summary || summary.n === 0) return '-'
  if (summary.n === 1 || summary.min === summary.max)
    return formatValue(summary.median, unit)
  return `${formatValue(summary.median, unit)} (${formatValue(summary.min, unit)}-${formatValue(summary.max, unit)})`
}

export function formatP(p) {
  if (p === undefined) return '-'
  if (p < 0.001) return '<0.001'
  return p.toFixed(3)
}
