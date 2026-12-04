'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ChatCircleText, Plus } from '@phosphor-icons/react'

import { AddArtistModal } from '@/components/admin/AddArtistModal/AddArtistModal'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { StageChip } from '@/components/admin/ui/StageChip'
import { Button } from '@/components/ui/Button'
import type { GalleristExhibitionRow, GalleristOverview } from '@/lib/gallerists/overview'
import { isSentBack } from '@/lib/gallerists/stageLine'
import { STAGE_CHIPS, type DisplayStage } from '@/lib/gallerists/stages'

import { ArtistCards } from './ArtistCards'
import { ExhibitionList } from './ExhibitionList'
import { NewExhibitionModal } from './NewExhibitionModal'
import { GALLERIST_EXHIBITIONS, GALLERIST_PERMISSIONS } from './shell/galleristNav'

import homeStyles from '@/components/dashboard/Home.module.scss'
import styles from './Gallerist.module.scss'

const SCOPE_NOTE =
  'Only you and the artists The Art Room assigned to you or you added. Other artists aren’t visible to you.'

type PageProps = {
  overview: GalleristOverview
  /** Her first name, for the greeting. */
  firstName: string
}

/** The dialogs and the error bar every gallerist page shares. */
function useGalleristActions(overview: GalleristOverview) {
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const dialogs = (
    <>
      {adding && (
        <AddArtistModal
          variant="gallerist"
          onClose={() => setAdding(false)}
          // The server page reads the list: load it again.
          onSuccess={() => window.location.reload()}
        />
      )}
      {creating && (
        <NewExhibitionModal artists={overview.artists} onClose={() => setCreating(false)} />
      )}
    </>
  )
  const errorBar = error && (
    <FeedbackBar tone="error" onDismiss={() => setError('')}>
      {error}
    </FeedbackBar>
  )
  return {
    dialogs,
    errorBar,
    setError,
    addArtist: () => setAdding(true),
    newExhibition: overview.artists.length > 0 ? () => setCreating(true) : undefined,
  }
}

/** "Salt and Silence was sent back with a note from Eduardo…" (gallerist-home.dc.html). */
function SentBackCallouts({ exhibitions }: { exhibitions: GalleristExhibitionRow[] }) {
  return (
    <>
      {exhibitions.filter(isSentBack).map((row) => (
        <Callout
          key={row.id}
          tone="amber"
          icon={ChatCircleText}
          action={
            <Link href={`${GALLERIST_EXHIBITIONS}/${row.id}`} className={homeStyles.edit3d}>
              Open exhibition
            </Link>
          }
        >
          <strong>{row.mainTitle}</strong> was sent back with a note from{' '}
          {row.lastEvent?.byName.split(' ')[0] ?? 'The Art Room'}. Make the changes, then submit it
          again.
        </Callout>
      ))}
    </>
  )
}

function AddArtistButton({
  onClick,
  label = 'Add artist',
}: {
  onClick: () => void
  label?: string
}) {
  return (
    <Button variant="bare" font="dashboard" className={homeStyles.add} onClick={onClick}>
      <Plus size={16} weight="light" aria-hidden />
      {label}
    </Button>
  )
}

function ArtistsSection({
  overview,
  addArtist,
  setError,
}: {
  overview: GalleristOverview
  addArtist: () => void
  setError: (message: string) => void
}) {
  const managed = overview.artists.filter((a) => !a.isSelf).length
  const hasSelf = overview.artists.some((a) => a.isSelf)
  const count = managed === 1 ? '1 artist you manage' : `${managed} artists you manage`
  return (
    <section aria-labelledby="gallerist-artists" className={styles.section}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionTitles}>
          <h2 id="gallerist-artists" className={styles.sectionTitle}>
            My artists
          </h2>
          <span className={homeStyles.count}>{hasSelf ? `You + ${count}` : count}</span>
        </div>
        <AddArtistButton onClick={addArtist} />
      </div>
      <ArtistCards artists={overview.artists} onError={setError} />
      <p className={styles.scopeNote}>{SCOPE_NOTE}</p>
    </section>
  )
}

/** /gallerist (gallerist-home.dc.html, gallerist-home-empty.dc.html). */
export function GalleristHome({ overview, firstName }: PageProps) {
  const { dialogs, errorBar, setError, addArtist, newExhibition } = useGalleristActions(overview)
  const managed = overview.artists.filter((a) => !a.isSelf)

  if (managed.length === 0) {
    return (
      <div className={homeStyles.page}>
        <header className={homeStyles.header}>
          <h1 className={homeStyles.greeting}>{firstName ? `Welcome, ${firstName}` : 'Welcome'}</h1>
          <p className={homeStyles.sub}>
            You’re a gallerist at The Art Room now. Here’s how it works.
          </p>
        </header>
        {errorBar}
        <section aria-labelledby="gallerist-none" className={homeStyles.panel}>
          <div className={homeStyles.panelHead}>
            <div className={homeStyles.panelTitles}>
              <h2 id="gallerist-none" className={homeStyles.panelTitle}>
                No artists to manage yet
              </h2>
              <span className={homeStyles.count}>
                Add an artist you work with, or wait for The Art Room to assign one to you. You’ll
                only ever see yourself and the artists you manage.
              </span>
            </div>
            <AddArtistButton onClick={addArtist} label="Add your first artist" />
          </div>
          {overview.artists.length > 0 && (
            <div className={homeStyles.panelBody}>
              <ArtistCards artists={overview.artists} onError={setError} />
            </div>
          )}
        </section>
        <section aria-labelledby="gallerist-how" className={styles.section}>
          <h2 id="gallerist-how" className={styles.sectionTitle}>
            What gallerists can do
          </h2>
          <ol className={styles.steps}>
            <li className={styles.step}>
              <span className={styles.stepTitle}>1. Add your first artist</span>
              <p className={styles.stepText}>
                Their profile, bio and artworks. They belong to The Art Room, with you as their
                gallerist. Once added, only The Art Room can delete an artist.
              </p>
            </li>
            <li className={styles.step}>
              <span className={styles.stepTitle}>2. Prepare an exhibition</span>
              <p className={styles.stepText}>
                Choose the works, write the texts and lay out the 3D room together with your artist.
              </p>
            </li>
            <li className={styles.step}>
              <span className={styles.stepTitle}>3. Submit it for review</span>
              <p className={styles.stepText}>
                The Art Room checks it, finishes the 3D room and publishes it.
              </p>
            </li>
          </ol>
          <p className={styles.scopeNote}>
            <a href={GALLERIST_PERMISSIONS}>Everything gallerists can and can’t do</a>
          </p>
        </section>
        <ExhibitionList
          exhibitions={overview.exhibitions}
          onNew={newExhibition}
          onError={setError}
          emptyText="Your exhibitions will show here, with their status, once you add an artist."
        />
        {dialogs}
      </div>
    )
  }

  return (
    <div className={homeStyles.page}>
      <header className={homeStyles.header}>
        <h1 className={homeStyles.greeting}>{firstName ? `Hello, ${firstName}` : 'Hello'}</h1>
        <p className={homeStyles.sub}>
          Your artists and their exhibitions. The Art Room publishes them when they’re ready.
        </p>
      </header>
      {errorBar}
      <SentBackCallouts exhibitions={overview.exhibitions} />
      <ArtistsSection overview={overview} addArtist={addArtist} setError={setError} />
      <ExhibitionList
        exhibitions={overview.exhibitions}
        onNew={newExhibition}
        onError={setError}
        emptyText="Start one for any of your artists with New exhibition."
      />
      {dialogs}
    </div>
  )
}

/** /gallerist/artists. */
export function GalleristArtists({ overview }: { overview: GalleristOverview }) {
  const { dialogs, errorBar, setError, addArtist } = useGalleristActions(overview)
  return (
    <div className={homeStyles.page}>
      <header className={homeStyles.header}>
        <h1 className={homeStyles.greeting}>Artists</h1>
        <p className={homeStyles.sub}>
          You and the artists you manage. They belong to The Art Room, with you as their gallerist.
        </p>
      </header>
      {errorBar}
      <ArtistsSection overview={overview} addArtist={addArtist} setError={setError} />
      {dialogs}
    </div>
  )
}

type ExhibitionTab = 'all' | 'drafts' | 'review' | 'published'

const TAB_OF: Record<DisplayStage, ExhibitionTab> = {
  draft: 'drafts',
  submitted: 'review',
  in_production: 'review',
  ready: 'review',
  published: 'published',
}

/** /gallerist/exhibitions (exhibitions-gallerist.dc.html), optionally one artist's (?artist=). */
export function GalleristExhibitions({
  overview,
  artistId,
}: {
  overview: GalleristOverview
  artistId: string | null
}) {
  const { dialogs, errorBar, setError, newExhibition } = useGalleristActions(overview)
  const [tab, setTab] = useState<ExhibitionTab>('all')
  const artist = artistId ? overview.artists.find((a) => a.id === artistId) : undefined
  const mine = artist
    ? overview.exhibitions.filter((e) => e.artist.id === artist.id)
    : overview.exhibitions
  const count = (t: ExhibitionTab) => mine.filter((e) => TAB_OF[e.display] === t).length
  const rows = tab === 'all' ? mine : mine.filter((e) => TAB_OF[e.display] === tab)
  return (
    <div className={homeStyles.page}>
      <header className={homeStyles.header}>
        <h1 className={homeStyles.greeting}>Exhibitions</h1>
        <p className={homeStyles.sub}>
          Everything you’re preparing with your artists, and where each one is.
        </p>
      </header>
      {errorBar}
      <SentBackCallouts exhibitions={mine} />
      {artist && (
        <p className={styles.filterBar}>
          {`${artist.name} ${artist.lastName}`.trim()}’s exhibitions ·{' '}
          <a href={GALLERIST_EXHIBITIONS}>Show all</a>
        </p>
      )}
      <ExhibitionList
        exhibitions={rows}
        onNew={newExhibition}
        onError={setError}
        emptyText={
          tab === 'all'
            ? 'Start one for any of your artists with New exhibition.'
            : 'Nothing at this stage.'
        }
        toolbar={
          mine.length > 0 && (
            <SegmentedControl
              label="Stage"
              value={tab}
              onChange={setTab}
              options={[
                { id: 'all', label: 'All' },
                { id: 'drafts', label: `Drafts (${count('drafts')})` },
                { id: 'review', label: `With The Art Room (${count('review')})` },
                { id: 'published', label: 'Published' },
              ]}
            />
          )
        }
      />
      <section aria-labelledby="stages-meaning" className={styles.section}>
        <h2 id="stages-meaning" className={styles.sectionTitle}>
          What the stages mean
        </h2>
        <ul className={styles.legend}>
          {(Object.keys(STAGE_CHIPS) as DisplayStage[]).map((stage) => (
            <li key={stage} className={styles.legendItem}>
              <StageChip stage={stage} />
              <span>{STAGE_CHIPS[stage].meaning}</span>
            </li>
          ))}
        </ul>
        <p className={styles.scopeNote}>
          Publishing and preview links for visitors are The Art Room’s.
        </p>
      </section>
      {dialogs}
    </div>
  )
}
