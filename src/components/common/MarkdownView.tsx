import { memo, useMemo, type ReactNode } from 'react'
import { View } from 'react-native'
import Text from '@/components/common/Text'
import { useTheme } from '@/store/theme/hook'
import { BorderWidths } from '@/theme'
import { createStyle, openUrl } from '@/utils/tools'

type Align = 'left' | 'center' | 'right'

type Block =
  | { type: 'heading', level: number, text: string }
  | { type: 'bullet', indent: number, text: string }
  | { type: 'ordered', indent: number, index: string, text: string }
  | { type: 'quote', text: string }
  | { type: 'code', text: string }
  | { type: 'table', headers: string[], aligns: Align[], rows: string[][] }
  | { type: 'hr' }
  | { type: 'paragraph', text: string }

const TABLE_SEP_REGEX = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

const splitTableRow = (line: string): string[] => {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1)
  return trimmed.split('|').map(cell => cell.trim())
}

const isTableStart = (lines: string[], idx: number): boolean => {
  if (idx + 1 >= lines.length) return false
  const headerLine = lines[idx].trim()
  const sepLine = lines[idx + 1].trim()
  if (!headerLine.includes('|') || !sepLine.includes('|') && !sepLine.includes('-')) return false
  if (!TABLE_SEP_REGEX.test(sepLine)) return false
  const headerCells = splitTableRow(headerLine)
  const sepCells = splitTableRow(sepLine)
  return headerCells.length > 0 && headerCells.length === sepCells.length
}

const parseBlocks = (markdown: string): Block[] => {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const raw = lines[i]
    const trimmed = raw.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push({ type: 'code', text: codeLines.join('\n') })
      continue
    }

    // GFM Table
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i])
      const sepCells = splitTableRow(lines[i + 1])
      const aligns: Align[] = sepCells.map(cell => {
        const left = cell.startsWith(':')
        const right = cell.endsWith(':')
        if (left && right) return 'center'
        if (right) return 'right'
        return 'left'
      })
      i += 2
      const rows: string[][] = []
      while (i < lines.length) {
        const rowLine = lines[i].trim()
        if (!rowLine || !rowLine.includes('|')) break
        const cells = splitTableRow(rowLine)
        while (cells.length < headers.length) cells.push('')
        rows.push(cells.slice(0, headers.length))
        i++
      }
      blocks.push({ type: 'table', headers, aligns, rows })
      continue
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // Heading
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2].trim() })
      i++
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({ type: 'quote', text: quoteLines.join('\n') })
      continue
    }

    // Unordered list item
    const bulletMatch = /^(\s*)[-*+]\s+(.*)$/.exec(raw)
    if (bulletMatch) {
      blocks.push({
        type: 'bullet',
        indent: Math.min(2, Math.floor(bulletMatch[1].length / 2)),
        text: bulletMatch[2].trim(),
      })
      i++
      continue
    }

    // Ordered list item
    const orderedMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(raw)
    if (orderedMatch) {
      blocks.push({
        type: 'ordered',
        indent: Math.min(2, Math.floor(orderedMatch[1].length / 2)),
        index: orderedMatch[2],
        text: orderedMatch[3].trim(),
      })
      i++
      continue
    }

    // Paragraph (merge consecutive plain lines)
    const paraLines: string[] = [trimmed]
    i++
    while (i < lines.length) {
      const nextRaw = lines[i]
      const nextTrim = nextRaw.trim()
      if (
        !nextTrim ||
        nextTrim.startsWith('```') ||
        nextTrim.startsWith('>') ||
        isTableStart(lines, i) ||
        /^#{1,6}\s+/.test(nextTrim) ||
        /^([-*_])\1{2,}$/.test(nextTrim) ||
        /^\s*[-*+]\s+/.test(nextRaw) ||
        /^\s*\d+\.\s+/.test(nextRaw)
      ) break
      paraLines.push(nextTrim)
      i++
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') })
  }

  return blocks
}

const INLINE_REGEX = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*[^*\n]+\*|https?:\/\/[^\s)<>]+)/g

export default memo(({ content, fontSize = 13 }: { content: string, fontSize?: number }) => {
  const theme = useTheme()
  const blocks = useMemo(() => parseBlocks(content || ''), [content])

  const renderInline = (text: string, baseColor: string, keyPrefix: string, sizeOverride?: number): ReactNode[] => {
    const fz = sizeOverride ?? fontSize
    const nodes: ReactNode[] = []
    let lastIndex = 0
    let match: RegExpExecArray | null
    let partIdx = 0
    INLINE_REGEX.lastIndex = 0

    while ((match = INLINE_REGEX.exec(text)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(text.slice(lastIndex, match.index))
      }
      const token = match[0]
      const key = `${keyPrefix}_${partIdx++}`

      if (token.startsWith('`') && token.endsWith('`')) {
        nodes.push(
          <Text
            key={key}
            size={Math.max(11, fz - 1)}
            color={theme['c-primary-font-active']}
            style={{
              ...styles.inlineCode,
              backgroundColor: theme['c-primary-alpha-900'],
            }}
          >
            {` ${token.slice(1, -1)} `}
          </Text>,
        )
      } else if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
        nodes.push(
          <Text key={key} size={fz} color={baseColor} style={styles.bold}>
            {token.slice(2, -2)}
          </Text>,
        )
      } else if (token.startsWith('~~') && token.endsWith('~~')) {
        nodes.push(
          <Text key={key} size={fz} color={theme['c-font-label']} style={styles.strike}>
            {token.slice(2, -2)}
          </Text>,
        )
      } else if (token.startsWith('[')) {
        const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token)
        if (linkMatch) {
          const [, label, url] = linkMatch
          nodes.push(
            <Text
              key={key}
              size={fz}
              color={theme['c-primary-font-active']}
              style={styles.link}
              onPress={() => { void openUrl(url) }}
            >
              {label}
            </Text>,
          )
        } else {
          nodes.push(token)
        }
      } else if (token.startsWith('http://') || token.startsWith('https://')) {
        nodes.push(
          <Text
            key={key}
            size={fz}
            color={theme['c-primary-font-active']}
            style={styles.link}
            onPress={() => { void openUrl(token) }}
          >
            {token}
          </Text>,
        )
      } else if (token.startsWith('*') && token.endsWith('*')) {
        nodes.push(
          <Text key={key} size={fz} color={baseColor} style={styles.italic}>
            {token.slice(1, -1)}
          </Text>,
        )
      } else {
        nodes.push(token)
      }

      lastIndex = match.index + token.length
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex))
    }
    return nodes
  }

  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'heading': {
            const size = block.level === 1 ? fontSize + 3 : block.level === 2 ? fontSize + 2 : fontSize + 1
            return (
              <View key={index} style={[styles.headingWrap, index === 0 && styles.firstHeading]}>
                <View style={{ ...styles.headingBar, backgroundColor: theme['c-primary'] }} />
                <Text selectable size={size} color={theme['c-font']} style={styles.headingText}>
                  {renderInline(block.text, theme['c-font'], `h_${index}`, size)}
                </Text>
              </View>
            )
          }
          case 'bullet':
            return (
              <View key={index} style={[styles.listRow, { paddingLeft: block.indent * 14 }]}>
                <View style={{ ...styles.bulletDot, backgroundColor: theme['c-primary'] }} />
                <Text selectable size={fontSize} color={theme['c-font']} style={styles.listText}>
                  {renderInline(block.text, theme['c-font'], `b_${index}`)}
                </Text>
              </View>
            )
          case 'ordered':
            return (
              <View key={index} style={[styles.listRow, { paddingLeft: block.indent * 14 }]}>
                <Text size={fontSize} color={theme['c-primary-font-active']} style={styles.orderedNum}>
                  {block.index}.
                </Text>
                <Text selectable size={fontSize} color={theme['c-font']} style={styles.listText}>
                  {renderInline(block.text, theme['c-font'], `o_${index}`)}
                </Text>
              </View>
            )
          case 'table': {
            const colCount = block.headers.length
            const cellFontSize = Math.max(11, fontSize - 1)
            const getColFlex = (colIdx: number) => (colCount === 2 ? (colIdx === 0 ? 1 : 1.7) : 1)
            return (
              <View
                key={index}
                style={{
                  ...styles.table,
                  backgroundColor: theme['c-content-background'],
                  borderColor: theme['c-border-background'],
                }}
              >
                <View style={{ ...styles.tableRow, backgroundColor: theme['c-primary-alpha-900'] }}>
                  {block.headers.map((header, colIdx) => (
                    <View
                      key={colIdx}
                      style={[
                        styles.tableCell,
                        { flex: getColFlex(colIdx) },
                        colIdx < colCount - 1 && { borderRightWidth: BorderWidths.normal, borderRightColor: theme['c-border-background'] },
                      ]}
                    >
                      <Text
                        selectable
                        size={cellFontSize}
                        color={theme['c-primary-font-active']}
                        style={[styles.tableHeaderText, { textAlign: block.aligns[colIdx] }]}
                      >
                        {renderInline(header, theme['c-primary-font-active'], `th_${index}_${colIdx}`, cellFontSize)}
                      </Text>
                    </View>
                  ))}
                </View>
                {block.rows.map((row, rowIdx) => (
                  <View
                    key={rowIdx}
                    style={{
                      ...styles.tableRow,
                      borderTopWidth: BorderWidths.normal,
                      borderTopColor: theme['c-border-background'],
                    }}
                  >
                    {row.map((cell, colIdx) => (
                      <View
                        key={colIdx}
                        style={[
                          styles.tableCell,
                          { flex: getColFlex(colIdx) },
                          colIdx < colCount - 1 && { borderRightWidth: BorderWidths.normal, borderRightColor: theme['c-border-background'] },
                        ]}
                      >
                        <Text
                          selectable
                          size={cellFontSize}
                          color={theme['c-font']}
                          style={[styles.tableCellText, { textAlign: block.aligns[colIdx] }]}
                        >
                          {renderInline(cell, theme['c-font'], `td_${index}_${rowIdx}_${colIdx}`, cellFontSize)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            )
          }
          case 'quote':
            return (
              <View
                key={index}
                style={{
                  ...styles.quoteBox,
                  borderLeftColor: theme['c-primary-alpha-600'],
                  backgroundColor: theme['c-primary-alpha-900'],
                }}
              >
                <Text selectable size={fontSize} color={theme['c-font-label']} style={styles.bodyText}>
                  {renderInline(block.text, theme['c-font-label'], `q_${index}`)}
                </Text>
              </View>
            )
          case 'code':
            return (
              <View
                key={index}
                style={{
                  ...styles.codeBlock,
                  backgroundColor: theme['c-content-background'],
                  borderColor: theme['c-border-background'],
                }}
              >
                <Text selectable size={Math.max(11, fontSize - 1)} color={theme['c-font']} style={styles.codeBlockText}>
                  {block.text}
                </Text>
              </View>
            )
          case 'hr':
            return <View key={index} style={{ ...styles.hr, backgroundColor: theme['c-border-background'] }} />
          case 'paragraph':
          default:
            return (
              <Text key={index} selectable size={fontSize} color={theme['c-font']} style={styles.paragraph}>
                {renderInline(block.text, theme['c-font'], `p_${index}`)}
              </Text>
            )
        }
      })}
    </View>
  )
})

const styles = createStyle({
  container: {
    gap: 6,
  },
  firstHeading: {
    marginTop: 0,
  },
  headingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 2,
    gap: 7,
  },
  headingBar: {
    width: 3,
    height: 14,
    borderRadius: 1.5,
  },
  headingText: {
    flex: 1,
    fontWeight: '700',
    lineHeight: 20,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 7,
    flexShrink: 0,
  },
  orderedNum: {
    fontWeight: '600',
    lineHeight: 20,
    minWidth: 18,
  },
  listText: {
    flex: 1,
    lineHeight: 20,
  },
  paragraph: {
    lineHeight: 20,
  },
  bodyText: {
    lineHeight: 20,
  },
  bold: {
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  link: {
    textDecorationLine: 'underline',
  },
  inlineCode: {
    fontFamily: 'monospace',
    borderRadius: 4,
  },
  table: {
    borderRadius: 10,
    borderWidth: BorderWidths.normal,
    overflow: 'hidden',
    marginVertical: 4,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tableCell: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  tableHeaderText: {
    fontWeight: '700',
    lineHeight: 18,
  },
  tableCellText: {
    lineHeight: 18,
  },
  quoteBox: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginVertical: 2,
  },
  codeBlock: {
    borderRadius: 8,
    borderWidth: BorderWidths.normal,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginVertical: 2,
  },
  codeBlockText: {
    fontFamily: 'monospace',
    lineHeight: 18,
  },
  hr: {
    height: BorderWidths.normal,
    marginVertical: 6,
  },
})
