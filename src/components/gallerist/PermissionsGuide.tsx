import { Check, Prohibit } from '@phosphor-icons/react/dist/ssr'

import homeStyles from '@/components/dashboard/Home.module.scss'
import styles from './PermissionsGuide.module.scss'

// permissions.dc.html. The rules themselves live in lib/gallerists/permissions (PERMISSIONS);
// this is the plain-words guide to them. Change both together.
const SEE_CUT =
  'See your cut on every print of your artists sold in our shop, once the order is Done, and when you were paid.'
const SEE_OTHERS = 'See buyers, sale prices or artists’ earnings, or any other artist or gallerist.'
const SEE_OTHERS_NO_SALES = 'See any other artist or gallerist.'

const YOU_CAN = [
  'See yourself and the artists you manage: the ones The Art Room assigns to you and the ones you add. Nobody else.',
  'Add artists. They join The Art Room, with you as their gallerist.',
  'Edit their profiles, artworks and exhibitions: choice of works, texts, layout of the 3D room.',
  'View the studio as one of your artists, to help them out.',
  'Bake the 3D room and walk through the baked room, as often as you need, to see the true light.',
  'Mark an exhibition ready to publish when it looks right, or take it back to draft.',
  'Upload high-resolution originals, or send the artist a link to do it.',
  // docs/price-lock P1: once on sale, an open edition's price and type are final for the artist.
  'Change the price of an open edition that is on sale, switch it between open and limited, or unblock it, when your artist asks.',
  // docs/unique-sales UQ4.
  'Fill in an original for your artist (its price, its photos, how to care for it) and send it for approval. Your artist accepts the terms themselves.',
  'Turn off Available for sale on an artist’s original when it sells elsewhere or they don’t want to sell it, and turn it on again.',
  SEE_CUT,
  'Keep your own artist studio, with the switch at the top of the menu.',
]

const ONLY_THE_ART_ROOM = [
  'Publish or unpublish any exhibition, including your own as an artist. Visitors only ever see what The Art Room publishes.',
  'Create or share preview links for visitors.',
  'Optimize 3D scans.',
  'Change or unblock a limited edition once one of its sizes is on sale.',
  'Download originals, and order prints.',
  // docs/unique-sales UQ4 (`original.control`).
  'Approve an original for sale. Once it’s on sale, change its price, mark it sold or take it off sale.',
  SEE_OTHERS,
  // docs/unique-sales UQ3 (canSeePickupAddress).
  'See where an artist’s originals are collected: their pickup address is private to them and The Art Room.',
  'Delete an artist, ever, even one you added yourself. Delete exhibitions or artworks.',
  'Move artists to another gallerist. The Art Room assigns artists and can take them back at any time.',
]

const STAGES = [
  {
    name: 'Draft',
    text: 'You prepare it with your artist, bake it and check the baked room.',
    who: 'You',
  },
  {
    name: 'Ready to publish',
    text: 'Locked. The Art Room publishes it, or sends it back with a note.',
    who: 'You mark it',
  },
  { name: 'Published', text: 'Live on the site.', who: 'The Art Room' },
]

/**
 * /gallerist/permissions: "What gallerists can do", a short guide she can share. With their cut
 * off (docs/gallerist-cut, the cut switch), it says nothing about sales.
 */
export function PermissionsGuide({ seesSales }: { seesSales: boolean }) {
  const youCan = seesSales ? YOU_CAN : YOU_CAN.filter((line) => line !== SEE_CUT)
  const onlyTheArtRoom = seesSales
    ? ONLY_THE_ART_ROOM
    : ONLY_THE_ART_ROOM.map((line) => (line === SEE_OTHERS ? SEE_OTHERS_NO_SALES : line))
  return (
    <div className={homeStyles.page}>
      <header className={homeStyles.header}>
        <h1 className={homeStyles.greeting}>What gallerists can do</h1>
        <p className={homeStyles.sub}>A short guide for new gallerists. You can share this page.</p>
      </header>

      <div className={styles.columns}>
        <section aria-labelledby="perm-can" className={styles.box}>
          <h2 id="perm-can" className={styles.title}>
            You can
          </h2>
          <ul className={styles.list}>
            {youCan.map((line) => (
              <li key={line} className={styles.item}>
                <Check size={16} weight="bold" aria-hidden className={styles.mark} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="perm-cant" className={styles.box}>
          <h2 id="perm-cant" className={styles.title}>
            Only The Art Room can
          </h2>
          <ul className={styles.list}>
            {onlyTheArtRoom.map((line) => (
              <li key={line} className={styles.item}>
                <Prohibit size={16} weight="light" aria-hidden className={styles.mark} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="perm-flow" className={styles.box}>
        <h2 id="perm-flow" className={styles.title}>
          How an exhibition gets published
        </h2>
        <ol className={styles.flow}>
          {STAGES.map((stage) => (
            <li key={stage.name} className={styles.stage}>
              <span className={styles.stageName}>{stage.name}</span>
              <span className={styles.stageText}>{stage.text}</span>
              <span className={styles.stageWho}>{stage.who}</span>
            </li>
          ))}
        </ol>
        <p className={styles.para}>
          The Art Room approves an exhibition for production or sends it back to you with a note.
        </p>
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="perm-originals" className={styles.box}>
          <h2 id="perm-originals" className={styles.title}>
            Originals
          </h2>
          <p className={styles.para}>
            Originals go straight to The Art Room for printing and are never shared. Nobody can
            download them here, not even you: only The Art Room, for printing.
          </p>
          <p className={styles.para}>
            The artist uploads them directly when possible, so the files don’t need to pass through
            you.
          </p>
        </section>
        <section aria-labelledby="perm-together" className={styles.box}>
          <h2 id="perm-together" className={styles.title}>
            Working together
          </h2>
          <p className={styles.para}>
            When someone is editing an artist, artwork or exhibition, everyone else sees who is
            editing and gets read-only mode. The Art Room can take over if needed; your unsaved
            changes stay on your device as a draft.
          </p>
        </section>
        <section aria-labelledby="perm-artists" className={styles.box}>
          <h2 id="perm-artists" className={styles.title}>
            Your artists
          </h2>
          <p className={styles.para}>
            Artists always belong to The Art Room. The Art Room can move an artist to another
            gallerist, or back to itself, at any time.
          </p>
        </section>
      </div>
    </div>
  )
}
