import type { TestCase, TestDefinition } from '../../types/api'
import { ValueComparison, formatValue } from './ValueComparison'

const explanations: Record<string, string> = {
  AssertionError: 'The operation completed, but its result did not match an assertion.',
  SyntaxError: 'Python could not parse the submitted code. The test method may not have started.',
  IndentationError: 'Python could not parse the indentation in the submitted code.',
  TabError: 'Python found inconsistent tabs and spaces in the indentation.',
  TypeError: 'An operation received an incompatible value or argument.',
  KeyError: 'The code attempted to access a missing dictionary key.',
  AttributeError: 'The code attempted to access an unavailable attribute.',
  ObjectDoesNotExist: 'A requested database record could not be found.',
  DoesNotExist: 'A requested database record could not be found.',
  Timeout: 'Execution exceeded the configured time limit. Results may be unavailable.',
}

export function FailureExplanation({ kind, message }: { kind?: string; message?: string | null }) {
  const errorType = kind ?? message?.match(/^([\w.]+):/)?.[1]
  const explanation = errorType && explanations[errorType.split('.').at(-1) ?? '']
  return typeof explanation === 'string' ? <p className="failure-explanation">{explanation}</p> : null
}

export function AssertionResults({ test, definition }: { test: TestCase; definition?: TestDefinition }) {
  const evidence = test.assertions ?? []
  if (!evidence.length) return <p className="test-explorer-note">Structured assertion details are unavailable for this test.</p>
  const last = evidence.at(-1)
  const stop = last && last.status !== 'passed' && test.status === 'failed' &&
    definition?.assertions.some((item) => item.key === last.key && item.line === last.line && item.sequential)
    ? last.line : undefined
  const missing = definition?.assertions.filter((item) => item.key && !evidence.some(({ key }) => key === item.key)) ?? []
  return <section className="assertion-results" aria-label="Assertion results">
    <h3>Assertions</h3>
    <ol>
      {evidence.map((entry, index) => {
        const description = definition?.assertions.find((item) => item.key === entry.key)?.description
        const status = entry.status === 'passed' ? 'Passed' : entry.status === 'failed' ? 'Failed' : 'Error'
        return <li key={`${entry.key}-${index}`}>
          <div className="assertion-heading"><strong className={`test-outcome--${entry.status}`}>{status}</strong>
            <code>{entry.type}</code><code>{entry.file}:{entry.line}</code></div>
          {description && <p>{description}</p>}
          {entry.status !== 'passed' && entry.expected !== undefined && entry.actual !== undefined
            ? <ValueComparison expected={entry.expected} actual={entry.actual} equality={entry.type === 'assertEqual'} />
            : <dl className="assertion-values">
              {entry.expected !== undefined && <><dt>Expected</dt><dd><code>{formatValue(entry.expected)}</code></dd></>}
              {entry.actual !== undefined && <><dt>Actual</dt><dd><code>{formatValue(entry.actual)}</code></dd></>}
            </dl>}
          {entry.message && <pre tabIndex={0}>{entry.message}</pre>}
        </li>
      })}
      {missing.map((item) => <li key={item.key}>
        <div className="assertion-heading"><strong>{stop !== undefined && item.sequential && item.line !== undefined && item.line > stop ? 'Not reached' : 'Unavailable'}</strong>
          <code>{item.type}</code></div>
        <p>{item.description}</p>
      </li>)}
    </ol>
  </section>
}
