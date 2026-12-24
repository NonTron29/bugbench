import type { JsonValue, SourceRange, TestDefinition } from '../../types/api'
import { CopyText } from '../ui/CopyText'
import { formatValue } from './ValueComparison'

function Preparation({ definition }: { definition: TestDefinition }) {
  const { act } = definition
  const data: JsonValue = act.kind === 'http' ? {
    method: act.method, path: act.path, ...(act.params && { query: act.params }),
    ...('body' in act && { body: act.body ?? null }), ...(act.headers && { headers: act.headers }),
  } : { function: act.function, arguments: act.args, output_type: act.output_type }
  const preview = formatValue(data)
  return <>
    {definition.fixtures?.map((fixture) => <div className="fixture-preview" key={fixture.title}>
      <p>Illustrative fixture · IDs and generated values may vary.</p>
      <div className="fixture-scroll" tabIndex={0} role="region" aria-label={fixture.title}>
        <table>
          <caption>{fixture.title}</caption>
          <thead><tr>{fixture.columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
          <tbody>{fixture.rows.map((row, rowIndex) => <tr key={rowIndex}>
            {row.map((value, index) => <td key={fixture.columns[index]}>{typeof value === 'string' ? value : <code>{String(value)}</code>}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </div>)}
    <details className="test-input">
      <summary>{act.kind === 'http' ? <>Request preview · <code>{act.method} {act.path}</code></> : <>Input preview · <code>{act.function}</code></>}</summary>
      <pre tabIndex={0}>{preview}</pre>
      <CopyText text={preview} label={act.kind === 'http' ? 'Copy request' : 'Copy input'} />
      {act.kind === 'http' && 'body' in act && <CopyText text={formatValue(act.body ?? null)} label="Copy request body" />}
    </details>
  </>
}

export function TestDetails({ definition, full = false, onJump }: {
  definition: TestDefinition; full?: boolean; onJump?: (range: SourceRange) => void
}) {
  return <div className="test-lesson">
    <p>{definition.purpose}</p>
    <dl>
      <dt>Arrange</dt><dd>{definition.arrange}</dd>
      <dt>Act</dt><dd>{definition.act.description}</dd>
      <dt>Assert</dt><dd><ul>{definition.assertions.map((item, index) => <li key={item.key ?? index}>{item.description}</li>)}</ul></dd>
    </dl>
    {full && <>
      <Preparation definition={definition} />
      <p><strong>What it catches</strong> {definition.catches}</p>
      <ul className="test-concepts" aria-label="Testing concepts">{definition.concepts.map((concept) => <li className="metadata-tag" key={concept}>{concept}</li>)}</ul>
    </>}
    {onJump && <div className="test-source-links">
      <button className="button" onClick={() => onJump(definition.source)}>View Test Source</button>
      {full && definition.related.map((ref) =>
        <button className="frame-link" key={`${ref.file}:${ref.line}`} onClick={() => onJump(ref)}>{ref.label}</button>)}
    </div>}
  </div>
}
