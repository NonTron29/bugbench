import { Link } from 'react-router-dom'
import { useState } from 'react'
import { BookOpen, ChevronDown, Search } from 'lucide-react'
import { AppHeader } from '../components/layout/AppShell'
import { ChallengeTable } from '../components/challenges/ChallengeTable'
import { challengeStatus } from '../components/challenges/Badges'
import { Feedback } from '../components/ui/Feedback'
import { useCatalog } from '../hooks/queries'

interface FilterProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}

function Filter({ label, value, onChange, options }: FilterProps) {
  return (
    <div className="filter-select">
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{label}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </div>
  )
}

export function ChallengeLibrary() {
  const query = useCatalog()
  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [status, setStatus] = useState('')
  const [tag, setTag] = useState('')
  const [category, setCategory] = useState('')
  const entries = query.data?.challenges ?? []
  const options = (values: string[]) => [...new Set(values)].sort().map((value) => ({ value, label: value }))
  const categories = [...new Set(entries.flatMap((entry) => entry.category ?? []))]
  const tags = options(entries.flatMap((entry) => entry.tags ?? []))
  const difficulties = options(entries.map((entry) => entry.difficulty).filter(Boolean))
  const filtered = entries.filter((entry) =>
    entry.title.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!difficulty || entry.difficulty === difficulty) &&
    (!status || entry.status === status) &&
    (!tag || entry.tags?.includes(tag)) && (!category || entry.category === category),
  )

  function clearFilters() {
    setSearch('')
    setDifficulty('')
    setStatus('')
    setTag('')
    setCategory('')
  }

  return (
    <>
      <AppHeader />
      <main id="main" className="library">
        <div className="library-heading">
          <div className="section-kicker"><BookOpen size={15} aria-hidden="true" /> Practice library</div>
          <h1>Challenges</h1>
          <p>Investigate real Django bugs, one repository at a time.</p>
        </div>
        {query.isPending ? <Feedback kind="loading" title="Loading challenges" /> :
          query.isError && !query.data ? <Feedback kind="error" title="Could not load challenges" detail="Check that the Django API is running." retry={() => void query.refetch()} /> :
            entries.length === 0 ? <Feedback title="No challenges available" /> : (
              <section aria-label="Challenge catalog">
                {query.data?.continue_slug && <p><Link className="button" to={`/challenges/${query.data.continue_slug}`}>Continue Learning</Link></p>}
                <div className="catalog-controls">
                  <label className="search-control">
                    <Search size={17} aria-hidden="true" />
                    <input type="search" aria-label="Search challenges" placeholder="Search challenges…" value={search} onChange={(event) => setSearch(event.target.value)} />
                  </label>
                  {difficulties.length > 0 && <Filter label="All difficulties" value={difficulty} onChange={setDifficulty} options={difficulties} />}
                  <Filter label="All statuses" value={status} onChange={setStatus} options={Object.entries(challengeStatus).map(([value, { label }]) => ({ value, label }))} />
                  {tags.length > 0 && <Filter label="All tags" value={tag} onChange={setTag} options={tags} />}
                  {categories.length > 0 && <Filter label="All categories" value={category} onChange={setCategory} options={categories.map((value) => ({ value, label: value }))} />}
                  {(search || difficulty || status || tag || category) && <button className="button button--quiet" onClick={clearFilters}>Clear filters</button>}
                </div>
                {filtered.length ? (categories.length ? [...categories, 'Other'].map((group) => {
                  const visible = filtered.filter((entry) => (entry.category ?? 'Other') === group)
                  if (!visible.length) return null
                  const groupEntries = entries.filter((entry) => (entry.category ?? 'Other') === group)
                  return <section className="curriculum-section" key={group}>
                    <header><h2>{group}</h2><p>{groupEntries.filter((entry) => entry.status === 'solved').length} of {groupEntries.length} solved in this category</p></header>
                    <ChallengeTable entries={visible} />
                  </section>
                }) : <ChallengeTable entries={filtered} />) : <Feedback title="No matching challenges" detail="Try a different title or clear your filters." />}
                <p className="catalog-count" aria-live="polite">Showing {filtered.length} of {entries.length} {entries.length === 1 ? 'challenge' : 'challenges'}</p>
              </section>
            )}
      </main>
    </>
  )
}
